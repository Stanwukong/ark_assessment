"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import {
  ActionError, date, id, optionalDate, optionalId, optionalNumber, optionalText, positive,
  staffAction, text, threshold, write, type ActionState,
} from "@/lib/action";
import { demoPassword } from "@/lib/demo";
import { today } from "@/lib/format";
import { refreshPrices } from "@/lib/prices";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  evidenceKinds, milestoneStatuses, parties, recommendationStatuses, severities, transactionStatuses,
} from "@/lib/types";

const gone = "That record no longer exists or cannot be changed.";

// Organisations and agreements ---------------------------------------------

const organisation = z.object({
  id: optionalId,
  kind: z.enum(["investor", "investee"], "Choose investor or investee.").optional(),
  name: text("a name"),
  sector: optionalText,
  contact_name: optionalText,
  contact_email: z.union([z.literal("").transform(() => null), z.email("Enter a valid contact email.")]),
  contact_phone: optionalText,
  address: optionalText,
});

export async function saveOrganisation(form: FormData): Promise<ActionState> {
  return staffAction(organisation, form, async ({ id, kind, ...fields }, db) => {
    if (id) {
      // The kind is fixed once created: agreements and logins depend on it.
      await write(db.from("organisations").update(fields).eq("id", id).select("id"), gone);
      return "Saved.";
    }
    if (!kind) throw new ActionError("Choose investor or investee.");
    await write(db.from("organisations").insert({ ...fields, kind }));
    return `${fields.name} added.`;
  });
}

export async function createAgreement(form: FormData): Promise<ActionState> {
  const schema = z.object({
    reference: text("a reference"), investor_id: id("an investor"), investee_id: id("an investee"),
    effective_from: date("the effective date"), contract_end_on: optionalDate,
  });
  return staffAction(schema, form, async (input, db) => {
    await write(db.from("investment_agreements").insert(input));
    return "Draft agreement added. Activate it to give the investor access.";
  });
}

export async function activateAgreement(form: FormData): Promise<ActionState> {
  return staffAction(z.object({ id: id("an agreement") }), form, async (input, db) => {
    await write(db.rpc("activate_agreement", { p_agreement_id: input.id }));
    return "Activated.";
  });
}

export async function endAgreement(form: FormData): Promise<ActionState> {
  return staffAction(z.object({ id: id("an agreement"), reason: text("a reason") }), form, async (input, db) => {
    await write(db.rpc("end_agreement", { p_agreement_id: input.id, p_reason: input.reason }));
    return "Agreement ended.";
  });
}

export async function addCommodity(form: FormData): Promise<ActionState> {
  return staffAction(z.object({ name: text("a commodity name"), unit: text("a unit") }), form, async (input, db) => {
    await write(db.from("commodities").insert(input));
    return `${input.name} added.`;
  });
}

// Prices ---------------------------------------------------------------------

export async function refreshMarketPrices(form: FormData): Promise<ActionState> {
  return staffAction(z.object({}), form, async () => {
    const { sources, failed } = await refreshPrices();
    if (failed.length) throw new ActionError(`Not updated: ${failed.join(", ")}. The last prices are still shown.`);
    return `${sources} sources updated.`;
  });
}

export async function addManualPrice(form: FormData): Promise<ActionState> {
  const schema = z.object({
    commodity_id: id("a commodity"), source: text("the source name"), price: positive("the price"),
    currency: z.enum(["NGN", "USD"], "Choose a currency."), observed_on: date("the date observed"),
    source_url: z.url({ protocol: /^https?$/, error: "Enter the full link to the source, starting with https://." }),
  }).refine((input) => input.observed_on <= today(), "The date observed cannot be in the future.");
  return staffAction(schema, form, async (input, db) => {
    const [commodity] = await write<{ unit: string }[]>(
      db.from("commodities").select("unit").eq("id", input.commodity_id), "Choose a commodity.");
    // One feed per source, so each keeps its own history.
    const [feed] = await write<{ id: string }[]>(db.from("price_feeds").upsert({
      commodity_id: input.commodity_id, kind: "manual", provider: "Entered by Prudent", symbol: input.source,
      label: input.source, currency: input.currency, max_age_hours: 336, priority: 2,
      raw_unit: `${input.currency === "NGN" ? "naira" : "US dollars"} per ${commodity.unit}`,
    }, { onConflict: "commodity_id,provider,symbol" }).select("id"));
    const { data } = await db.auth.getClaims();
    const now = new Date().toISOString();
    const noon = new Date(`${input.observed_on}T12:00:00+01:00`).toISOString();
    await write(db.from("price_observations").insert({
      feed_id: feed.id, raw_price: input.price, price: input.price, currency: input.currency, unit: commodity.unit,
      source_url: input.source_url, observed_at: noon < now ? noon : now, entered_by: data?.claims.sub,
    }));
    return "Price added.";
  });
}

// Demo -----------------------------------------------------------------------

export async function resetDemo(form: FormData): Promise<ActionState> {
  return staffAction(z.object({}), form, async () => {
    if (!demoPassword()) throw new ActionError("This is not a demo environment.");
    const admin = createAdminClient();
    const uploads = await write<{ storage_path: string }[]>(
      admin.from("evidence").select("storage_path").not("storage_path", "like", "demo/%"));
    await write(admin.rpc("reset_demo_data"));
    if (uploads.length) await admin.storage.from("evidence").remove(uploads.map((file) => file.storage_path));
    return "Demo data restored.";
  });
}

// Transactions ---------------------------------------------------------------

const plan = {
  title: text("a title"),
  activity: text("the commercial activity"),
  expected_volume: positive("the expected volume"),
  procurement_price: optionalNumber("The procurement price"),
  projected_selling_price: optionalNumber("The selling price"),
  starts_on: date("the start date"),
  ends_on: date("the end date"),
  shortfall_threshold_pct: threshold,
  price_drop_threshold_pct: threshold,
};
const datesInOrder = (input: { starts_on: string; ends_on: string }) => input.ends_on >= input.starts_on;
const orderMessage = "The end date must be on or after the start date.";

const jsonList = <T extends z.ZodType>(item: T, min: number, message: string) =>
  z.string().transform((value, context) => {
    try {
      return JSON.parse(value) as unknown;
    } catch {
      context.addIssue({ code: "custom", message: "The form is incomplete. Reload and try again." });
      return z.NEVER;
    }
  }).pipe(z.array(item).min(min, message));

const newTransaction = z.object({
  reference: text("a reference"),
  investee_id: id("an investee"),
  commodity_id: id("a commodity"),
  ...plan,
  funding: jsonList(z.object({
    agreement_id: id("an investor for every funding row"),
    principal: positive("the principal"),
    agreed_return: optionalNumber("The agreed return"),
    deployed_on: date("the deployment date"),
    due_on: date("the repayment due date"),
  }).refine((row) => row.due_on >= row.deployed_on, "Repayment must be due on or after deployment."), 1, "Assign at least one investor."),
  milestones: jsonList(z.object({
    title: text("a title for every milestone"),
    due_on: date("a due date for every milestone"),
    target_volume: optionalNumber("The target volume").transform((v) => v || null),
  }), 1, "Add at least one milestone."),
}).refine(datesInOrder, orderMessage);

export async function createTransaction(form: FormData): Promise<ActionState> {
  let created = "";
  const result = await staffAction(newTransaction, form, async ({ funding, milestones, ...transaction }, db) => {
    created = await write<string>(db.rpc("create_transaction", {
      p_transaction: {
        ...transaction,
        procurement_price: transaction.procurement_price || null,
        projected_selling_price: transaction.projected_selling_price || null,
      },
      p_funding: funding,
      p_milestones: milestones,
    }));
    return "Created.";
  });
  if (result.ok) redirect(`/prudent/transactions/${created}`);
  return result;
}

export async function updateTransaction(form: FormData): Promise<ActionState> {
  const schema = z.object({
    id: id("a transaction"), status: z.enum(transactionStatuses), ...plan,
  }).refine(datesInOrder, orderMessage);
  return staffAction(schema, form, async ({ id, ...fields }, db) => {
    await write(db.from("transactions").update({
      ...fields,
      procurement_price: fields.procurement_price || null,
      projected_selling_price: fields.projected_selling_price || null,
    }).eq("id", id).select("id"), gone);
    return "Saved.";
  });
}

export async function addMilestone(form: FormData): Promise<ActionState> {
  const schema = z.object({
    transaction_id: id("a transaction"), title: text("a title"), due_on: date("a due date"),
    target_volume: optionalNumber("The target volume").transform((v) => v || null),
  });
  return staffAction(schema, form, async (input, db) => {
    await write(db.from("milestones").insert(input));
    return "Milestone added.";
  });
}

// Money ----------------------------------------------------------------------

export async function recordRepayment(form: FormData): Promise<ActionState> {
  const schema = z.object({
    funding_id: id("an investor"), kind: z.enum(["principal", "return"], "Choose principal or return."),
    amount: positive("the amount"), paid_on: date("the payment date"), reference: optionalText, note: optionalText,
  });
  return staffAction(schema, form, async (input, db) => {
    await write(db.rpc("record_repayment", {
      p_funding_id: input.funding_id, p_kind: input.kind, p_amount: input.amount,
      p_paid_on: input.paid_on, p_reference: input.reference, p_note: input.note,
    }));
    return "Repayment recorded. The outstanding amounts are updated.";
  });
}

export async function reverseRepayment(form: FormData): Promise<ActionState> {
  return staffAction(z.object({ id: id("a repayment"), reason: text("a reason") }), form, async (input, db) => {
    await write(db.rpc("reverse_repayment", { p_repayment_id: input.id, p_reason: input.reason }));
    return "Reversed.";
  });
}

// Reports --------------------------------------------------------------------

export async function createReport(form: FormData): Promise<ActionState> {
  const schema = z.object({
    transaction_id: id("a transaction"), title: text("a title"), period_start: date("the period start"),
    period_end: date("the period end"), observed_on: date("the observation date"),
  }).refine((input) => input.period_end >= input.period_start, "The period must end on or after its start.");
  let created = "";
  const result = await staffAction(schema, form, async (input, db) => {
    created = await write<string>(db.rpc("create_report", {
      p_transaction_id: input.transaction_id, p_title: input.title, p_period_start: input.period_start,
      p_period_end: input.period_end, p_observed_on: input.observed_on,
    }));
    return "Created.";
  });
  if (result.ok) redirect(`/prudent/reports/${created}`);
  return result;
}

/** Milestone results arrive as `status:<milestone id>` and `note:<milestone id>` fields. */
export async function saveDraft(form: FormData): Promise<ActionState> {
  const schema = z.object({
    id: id("a report"), transaction_id: id("a transaction"), observed_on: date("the observation date"),
    actual_volume: optionalNumber("The verified volume"), findings: z.string().trim(),
  });
  const resultSchema = z.array(z.object({
    milestone_id: z.uuid(), status: z.enum(milestoneStatuses).nullable(), note: z.string().nullable(),
  }));
  return staffAction(schema, form, async (input, db) => {
    const results = resultSchema.safeParse(
      [...form.keys()].filter((key) => key.startsWith("status:")).map((key) => {
        const milestone = key.slice("status:".length);
        return {
          milestone_id: milestone, status: form.get(key) || null,
          note: String(form.get(`note:${milestone}`) ?? "").trim() || null,
        };
      }),
    );
    if (!results.success) throw new ActionError("Check the milestone results.");

    await write(db.from("report_versions").update({
      observed_on: input.observed_on, actual_volume: input.actual_volume, findings: input.findings,
    }).eq("id", input.id).eq("state", "draft").select("id"), "This report is no longer a draft. Reload the page.");

    const assessed = results.data.filter((row) => row.status);
    const cleared = results.data.filter((row) => !row.status).map((row) => row.milestone_id);
    if (assessed.length) {
      await write(db.from("report_milestone_results").upsert(
        assessed.map((row) => ({ ...row, version_id: input.id, transaction_id: input.transaction_id })),
      ));
    }
    if (cleared.length) {
      await write(db.from("report_milestone_results").delete().eq("version_id", input.id).in("milestone_id", cleared));
    }
    return "Draft saved.";
  });
}

export async function verifyReport(form: FormData): Promise<ActionState> {
  return staffAction(z.object({ id: id("a report") }), form, async (input, db) => {
    await write(db.rpc("verify_report", { p_version_id: input.id }));
    return "Verified.";
  });
}

export async function returnToDraft(form: FormData): Promise<ActionState> {
  return staffAction(z.object({ id: id("a report") }), form, async (input, db) => {
    await write(db.rpc("return_report_to_draft", { p_version_id: input.id }));
    return "Returned to draft.";
  });
}

export async function publishReport(form: FormData): Promise<ActionState> {
  return staffAction(z.object({ id: id("a report") }), form, async (input, db) => {
    await write(db.rpc("publish_report", { p_version_id: input.id }));
    return "Published.";
  });
}

export async function amendReport(form: FormData): Promise<ActionState> {
  let created = "";
  const result = await staffAction(z.object({ report_id: id("a report"), reason: text("a reason") }), form, async (input, db) => {
    created = await write<string>(db.rpc("amend_report", { p_report_id: input.report_id, p_reason: input.reason }));
    return "Created.";
  });
  if (result.ok) redirect(`/prudent/reports/${created}`);
  return result;
}

/** Records a file the browser has already sent to Storage. */
export async function attachEvidence(form: FormData): Promise<ActionState> {
  const schema = z.object({
    version_id: id("a report"), kind: z.enum(evidenceKinds, "Choose a type."), file_name: text("a file name"),
    storage_path: text("a file"), mime_type: text("a file type"), size_bytes: z.coerce.number().int().positive(),
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
  }).refine((input) => input.storage_path.startsWith(`${input.version_id}/`), "The file does not belong to this report.");
  return staffAction(schema, form, async (input, db) => {
    await write(db.from("evidence").insert(input));
    return `${input.file_name} attached.`;
  });
}

export async function removeEvidence(form: FormData): Promise<ActionState> {
  return staffAction(z.object({ id: id("a file") }), form, async (input, db) => {
    const [row] = await write<{ storage_path: string }[]>(
      db.from("evidence").delete().eq("id", input.id).select("storage_path"), gone);
    // Storage refuses if another version still uses the file, which is what we want.
    await db.storage.from("evidence").remove([row.storage_path]);
    return "Removed.";
  });
}

// Risk -------------------------------------------------------------------------

export async function raiseAlert(form: FormData): Promise<ActionState> {
  const schema = z.object({
    transaction_id: id("a transaction"), severity: z.enum(severities, "Choose a severity."),
    title: text("a title"), message: text("what you found"),
  });
  return staffAction(schema, form, async (input, db) => {
    const { data } = await db.auth.getClaims();
    await write(db.from("risk_alerts").insert({ ...input, rule: "manual", created_by: data?.claims.sub }));
    return "Alert raised. The investor and investee can see it.";
  });
}

export async function setAlertStatus(form: FormData): Promise<ActionState> {
  const schema = z.object({
    id: id("an alert"), status: z.enum(["acknowledged", "resolved"]), note: optionalText,
  });
  return staffAction(schema, form, async (input, db) => {
    await write(db.rpc("set_alert_status", { p_alert_id: input.id, p_status: input.status, p_note: input.note }));
    return "Updated.";
  });
}

export async function addRecommendation(form: FormData): Promise<ActionState> {
  const schema = z.object({
    transaction_id: id("a transaction"), alert_id: optionalId, title: text("a title"),
    action: text("the recommended action"), responsible_party: z.enum(parties, "Choose who should act."), due_on: optionalDate,
  });
  return staffAction(schema, form, async (input, db) => {
    await write(db.from("recommendations").insert(input));
    return "Recommendation added. The investor and investee can see it.";
  });
}

export async function setRecommendationStatus(form: FormData): Promise<ActionState> {
  const schema = z.object({ id: id("a recommendation"), status: z.enum(recommendationStatuses) });
  return staffAction(schema, form, async (input, db) => {
    await write(db.from("recommendations").update({ status: input.status }).eq("id", input.id).select("id"), gone);
    return "Updated.";
  });
}
