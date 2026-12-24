import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ActionForm } from "@/components/action-form";
import {
  Badge, Card, Disclosure, Field, FormGrid, linkClass, Num, options, PageTitle, Select, Stats, Table, TextArea,
} from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { day, label, moment, naira, number, percent, today } from "@/lib/format";
import { read } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";
import {
  parties, recommendationStatuses, severities, transactionStatuses,
  type Alert, type FundingPosition, type Milestone, type Performance, type Recommendation,
  type Repayment, type ReportVersion, type Transaction,
} from "@/lib/types";
import {
  addMilestone, addRecommendation, createReport, raiseAlert, recordRepayment, reverseRepayment,
  setAlertStatus, setRecommendationStatus, updateTransaction,
} from "../../actions";
import { organisationNames } from "../../data";
import { PlanFields } from "../plan-fields";

export default async function TransactionPage({ params }: PageProps<"/prudent/transactions/[id]">) {
  await requireRole("prudent");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const db = await createClient();
  const transaction = await read<Transaction | null>(
    db.from("transactions").select("*, commodity:commodities(name, unit)").eq("id", id).maybeSingle());
  if (!transaction) notFound();

  const [names, performance, funding, milestones, versions, alerts, recommendations] = await Promise.all([
    organisationNames(),
    read<Performance>(db.from("transaction_performance").select("*").eq("transaction_id", id).single()),
    read<FundingPosition[]>(db.from("funding_positions").select("*").eq("transaction_id", id).order("deployed_on")),
    read<Milestone[]>(db.from("milestone_progress").select("*").eq("transaction_id", id).order("due_on")),
    read<(ReportVersion & { report: { title: string } })[]>(
      db.from("report_versions").select("*, report:monitoring_reports(title)").eq("transaction_id", id)
        .order("observed_on", { ascending: false }).order("version_no", { ascending: false })),
    read<Alert[]>(db.from("risk_alerts").select("*").eq("transaction_id", id).order("created_at", { ascending: false })),
    read<Recommendation[]>(db.from("recommendations").select("*").eq("transaction_id", id).order("created_at", { ascending: false })),
  ]);
  const repayments = funding.length
    ? await read<Repayment[]>(db.from("repayments").select("*").in("funding_id", funding.map((f) => f.funding_id)).order("created_at", { ascending: false }))
    : [];

  const investorOf = new Map(funding.map((f) => [f.funding_id, names.get(f.investor_id) ?? ""]));
  const reversed = new Set(repayments.map((r) => r.reverses_id));
  const live = alerts.filter((alert) => alert.status !== "resolved");
  const resolved = alerts.filter((alert) => alert.status === "resolved");
  const { unit } = transaction.commodity;
  const hidden = <input type="hidden" name="transaction_id" value={id} />;

  return (
    <>
      <PageTitle
        title={transaction.title}
        detail={<>{transaction.reference} · {transaction.commodity.name} · Owned by {names.get(transaction.investee_id)} · {day(transaction.starts_on)} to {day(transaction.ends_on)}</>}
        action={<Badge value={transaction.status} />}
      />
      <Stats items={[
        { label: "Outstanding principal", value: naira(performance.outstanding_principal), detail: `${naira(performance.principal_repaid)} of ${naira(performance.capital_deployed)} repaid` },
        { label: "Total owed", value: naira(performance.outstanding_obligation), detail: "Principal and agreed return" },
        {
          label: "Verified volume",
          value: performance.actual_volume === null ? "Not reported" : `${number(performance.actual_volume)} of ${number(transaction.expected_volume)} ${unit}s`,
          detail: performance.observed_on ? `Observed ${day(performance.observed_on)}` : "Publish a report to set this",
        },
        {
          label: "Shortfall",
          value: performance.shortfall_pct === null ? "—" : percent(performance.shortfall_pct),
          detail: `Alert threshold ${percent(transaction.shortfall_threshold_pct)}`,
        },
      ]} />

      <Card title="Risk alerts">
        {live.length === 0 && <p className="text-sm text-slate-600">No live alerts.</p>}
        <ul className="space-y-4">
          {live.map((alert) => (
            <li key={alert.id} className="text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Badge value={alert.severity} />
                <span className="font-medium">{alert.title}</span>
                {alert.status === "acknowledged" && <Badge value="acknowledged" />}
              </div>
              <p className="mt-1">{alert.message}</p>
              <p className="mt-1 text-slate-600">{alert.created_by ? "Raised by Prudent" : "Raised automatically"} · {moment(alert.created_at)}</p>
              {alert.status === "open" && (
                <div className="mt-2">
                  <ActionForm action={setAlertStatus} submit="Acknowledge" compact>
                    <input type="hidden" name="id" value={alert.id} />
                    <input type="hidden" name="status" value="acknowledged" />
                  </ActionForm>
                </div>
              )}
              <Disclosure summary="Resolve this alert">
                <ActionForm action={setAlertStatus} submit="Resolve">
                  <input type="hidden" name="id" value={alert.id} />
                  <input type="hidden" name="status" value="resolved" />
                  <Field label="How was it resolved?" name="note" required />
                </ActionForm>
              </Disclosure>
            </li>
          ))}
        </ul>
        {resolved.length > 0 && (
          <Disclosure summary={`Resolved alerts (${resolved.length})`}>
            <ul className="space-y-2 text-sm">
              {resolved.map((alert) => (
                <li key={alert.id}>
                  <span className="font-medium">{alert.title}</span> · {moment(alert.resolved_at)}
                  <div className="text-slate-600">{alert.resolution_note}</div>
                </li>
              ))}
            </ul>
          </Disclosure>
        )}
        <Disclosure summary="Raise an alert">
          <ActionForm action={raiseAlert} submit="Raise alert">
            {hidden}
            <FormGrid>
              <Field label="Title" name="title" required />
              <Select label="Severity" name="severity" choices={options(severities)} defaultValue="medium" />
              <TextArea label="What did you find?" name="message" required />
            </FormGrid>
          </ActionForm>
        </Disclosure>
      </Card>

      <Card title="Recommendations">
        <Table columns={["Recommendation", "Responsible", "Due", "Status"]} empty="No recommendations yet.">
          {recommendations.map((item) => (
            <tr key={item.id}>
              <td><span className="font-medium">{item.title}</span><div className="text-slate-600">{item.action}</div></td>
              <td>{item.responsible_party === "prudent" ? "Prudent" : label(item.responsible_party)}</td>
              <td className="whitespace-nowrap">{day(item.due_on)}</td>
              <td>
                <ActionForm action={setRecommendationStatus} submit="Update" compact keepValues>
                  <input type="hidden" name="id" value={item.id} />
                  <select name="status" aria-label={`Status of ${item.title}`} defaultValue={item.status} className="mb-1 mr-2 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm">
                    {options(recommendationStatuses).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                </ActionForm>
              </td>
            </tr>
          ))}
        </Table>
        <Disclosure summary="Add a recommendation">
          <ActionForm action={addRecommendation} submit="Add recommendation">
            {hidden}
            <FormGrid>
              <Field label="Title" name="title" required wide />
              <TextArea label="Recommended action" name="action" required />
              <Select label="Who should act?" name="responsible_party" choices={options(parties)} />
              <Field label="Due" name="due_on" type="date" />
              <Select label="Related alert" name="alert_id" wide placeholder="None" choices={live.map((a) => ({ value: a.id, label: a.title }))} />
            </FormGrid>
          </ActionForm>
        </Disclosure>
      </Card>

      <Card title="Monitoring reports">
        <Table columns={["Report", "Observed", "#Volume", "State", "Published"]} empty="No reports yet.">
          {versions.map((version) => (
            <tr key={version.id}>
              <td>
                <Link href={`/prudent/reports/${version.id}`} className={linkClass}>{version.report.title}</Link>
                <div className="text-slate-600">Version {version.version_no}</div>
              </td>
              <td className="whitespace-nowrap">{day(version.observed_on)}</td>
              <Num>{version.actual_volume === null ? "—" : number(version.actual_volume)}</Num>
              <td><Badge value={version.state} /></td>
              <td className="whitespace-nowrap">{moment(version.published_at)}</td>
            </tr>
          ))}
        </Table>
        <Disclosure summary="Start a report">
          <ActionForm action={createReport} submit="Create draft">
            {hidden}
            <FormGrid>
              <Field label="Title" name="title" required wide />
              <Field label="Period from" name="period_start" type="date" required />
              <Field label="Period to" name="period_end" type="date" required defaultValue={today()} />
              <Field label="Observed on" name="observed_on" type="date" required max={today()} defaultValue={today()} hint="The date the volume was checked." />
            </FormGrid>
          </ActionForm>
        </Disclosure>
      </Card>

      <Card title="Investors and repayments">
        <Table columns={["Investor", "#Principal", "#Repaid", "#Outstanding", "#Return owed", "Due"]} empty="No investors assigned.">
          {funding.map((row) => (
            <tr key={row.funding_id}>
              <td>{names.get(row.investor_id)}</td>
              <Num>{naira(row.principal)}</Num>
              <Num>{naira(row.principal_repaid)}</Num>
              <Num>{naira(row.outstanding_principal)}</Num>
              <Num>{naira(row.outstanding_return)}</Num>
              <td className="whitespace-nowrap">
                {day(row.due_on)} {row.outstanding_obligation > 0 && row.due_on < today() && <Badge value="overdue" />}
              </td>
            </tr>
          ))}
        </Table>
        {funding.some((row) => row.outstanding_obligation > 0) && (
          <Disclosure summary="Record a repayment">
            <ActionForm action={recordRepayment} submit="Record repayment">
              <FormGrid>
                <Select label="Investor" name="funding_id" choices={funding.filter((f) => f.outstanding_obligation > 0).map((f) => ({ value: f.funding_id, label: `${names.get(f.investor_id)} · deployed ${day(f.deployed_on)}` }))} />
                <Select label="Type" name="kind" choices={options(["principal", "return"])} />
                <Field label="Amount (₦)" name="amount" inputMode="decimal" required />
                <Field label="Paid on" name="paid_on" type="date" required max={today()} defaultValue={today()} />
                <Field label="Receipt reference" name="reference" />
                <Field label="Note" name="note" />
              </FormGrid>
            </ActionForm>
          </Disclosure>
        )}
        <h3 className="mb-2 mt-5 text-sm font-semibold">Repayment history</h3>
        <Table columns={["Date", "Investor", "Type", "#Amount", "Details", ""]} empty="No repayments yet.">
          {repayments.map((row) => (
            <tr key={row.id}>
              <td className="whitespace-nowrap">{day(row.paid_on)}</td>
              <td>{investorOf.get(row.funding_id)}</td>
              <td>{row.reverses_id ? "Reversal" : label(row.kind)}</td>
              <Num>{naira(row.amount)}</Num>
              <td>{[row.reference, row.note].filter(Boolean).join(" · ") || "—"}</td>
              <td>
                {reversed.has(row.id) ? "Reversed" : !row.reverses_id && (
                  <details>
                    <summary className="cursor-pointer font-medium text-emerald-800">Reverse</summary>
                    <div className="mt-2 min-w-56">
                      <ActionForm action={reverseRepayment} submit="Confirm reversal">
                        <input type="hidden" name="id" value={row.id} />
                        <Field label="Reason" name="reason" required />
                      </ActionForm>
                    </div>
                  </details>
                )}
              </td>
            </tr>
          ))}
        </Table>
      </Card>

      <Card title="Milestones">
        <Table columns={["Milestone", "Due", "#Target", "Status"]} empty="No milestones yet.">
          {milestones.map((m) => (
            <tr key={m.milestone_id}>
              <td>{m.title}{m.note && <div className="text-slate-600">{m.note}</div>}</td>
              <td className="whitespace-nowrap">{day(m.due_on)}</td>
              <Num>{m.target_volume === null ? "—" : `${number(m.target_volume)} ${unit}s`}</Num>
              <td className="space-x-1"><Badge value={m.status} />{m.is_overdue && <Badge value="overdue" />}</td>
            </tr>
          ))}
        </Table>
        <p className="mt-3 text-xs text-slate-600">Status comes from published reports.</p>
        <Disclosure summary="Add a milestone">
          <ActionForm action={addMilestone} submit="Add milestone">
            {hidden}
            <FormGrid>
              <Field label="Title" name="title" required wide />
              <Field label="Due" name="due_on" type="date" required />
              <Field label={`Target volume (${unit}s)`} name="target_volume" inputMode="decimal" />
            </FormGrid>
          </ActionForm>
        </Disclosure>
      </Card>

      <Card title="Transaction details">
        <dl className="grid gap-3 text-sm sm:grid-cols-3">
          <div className="sm:col-span-3"><dt className="text-slate-600">Commercial activity</dt><dd>{transaction.activity}</dd></div>
          <div><dt className="text-slate-600">Procurement price</dt><dd>{transaction.procurement_price === null ? "—" : `${naira(transaction.procurement_price)} per ${unit}`}</dd></div>
          <div><dt className="text-slate-600">Projected selling price</dt><dd>{transaction.projected_selling_price === null ? "—" : `${naira(transaction.projected_selling_price)} per ${unit}`}</dd></div>
        </dl>
        <Disclosure summary="Edit details">
          <ActionForm action={updateTransaction} submit="Save details" keepValues>
            <input type="hidden" name="id" value={id} />
            <FormGrid>
              <PlanFields value={transaction} unit={unit} />
              <Select label="Status" name="status" choices={options(transactionStatuses)} defaultValue={transaction.status} />
            </FormGrid>
          </ActionForm>
        </Disclosure>
      </Card>
    </>
  );
}
