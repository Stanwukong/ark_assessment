import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ActionForm } from "@/components/action-form";
import { EvidenceTable, Findings, type MilestoneResult } from "@/components/report-parts";
import {
  Badge, Card, Disclosure, Field, FormGrid, inputClass, linkClass, options, PageTitle, TextArea,
} from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { day, moment, number, today } from "@/lib/format";
import { read } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";
import { milestoneStatuses, type Evidence, type ReportVersion } from "@/lib/types";
import { amendReport, publishReport, removeEvidence, returnToDraft, saveDraft, verifyReport } from "../../actions";
import { staffNames } from "@/lib/records";
import { EvidenceUpload } from "./evidence-upload";

type Version = ReportVersion & {
  report: { title: string; period_start: string; period_end: string };
};
type TransactionInfo = { title: string; expected_volume: number; commodity: { unit: string } };

export default async function ReportPage({ params }: PageProps<"/prudent/reports/[id]">) {
  await requireRole("prudent");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const db = await createClient();
  const version = await read<Version | null>(
    db.from("report_versions").select("*, report:monitoring_reports(title, period_start, period_end)").eq("id", id).maybeSingle());
  if (!version) notFound();

  const [transaction, milestones, results, evidence, history, names, canVerify] = await Promise.all([
    read<TransactionInfo>(db.from("transactions").select("title, expected_volume, commodity:commodities(unit)").eq("id", version.transaction_id).single()),
    read<{ id: string; title: string; due_on: string }[]>(db.from("milestones").select("id, title, due_on").eq("transaction_id", version.transaction_id).order("due_on")),
    read<MilestoneResult[]>(db.from("report_milestone_results").select("milestone_id, status, note").eq("version_id", id)),
    read<Evidence[]>(db.from("evidence").select("*").eq("version_id", id).order("uploaded_at")),
    read<ReportVersion[]>(db.from("report_versions").select("*").eq("report_id", version.report_id).order("version_no", { ascending: false })),
    staffNames(),
    read<boolean>(db.rpc("can_verify_report", { p_version_id: id })),
  ]);
  const result = new Map(results.map((row) => [row.milestone_id, row]));
  const isDraft = version.state === "draft";
  const { unit } = transaction.commodity;
  const by = (user: string | null) => (user && names.get(user)) || "Unknown";
  const openVersion = history.find((v) => v.state === "draft" || v.state === "verified");

  return (
    <>
      <PageTitle
        title={version.report.title}
        detail={<>
          <Link href={`/prudent/transactions/${version.transaction_id}`} className={linkClass}>{transaction.title}</Link>
          {" "}· Version {version.version_no} · {day(version.report.period_start)} to {day(version.report.period_end)}
        </>}
        action={<Badge value={version.state} />}
      />
      {version.amendment_reason && <p className="mb-4 text-sm"><span className="font-medium">Reason for amendment:</span> {version.amendment_reason}</p>}

      {isDraft && (
        <Card title="Verification">
          {canVerify ? (
            <>
              <p className="mb-4 text-sm text-slate-600">
                Check the saved findings and evidence below. If you change anything, a colleague will have to verify instead.
              </p>
              <ActionForm action={verifyReport} submit="Verify report"><input type="hidden" name="id" value={id} /></ActionForm>
            </>
          ) : (
            <p className="text-sm">You worked on this report, so a colleague must verify it. Save your draft and let them know it is ready.</p>
          )}
        </Card>
      )}

      {isDraft && (
        <Card title="Findings">
          <p className="mb-4 text-sm text-slate-600">Only Prudent can see this draft. It does not affect any figures.</p>
          <ActionForm action={saveDraft} keepValues submit="Save draft">
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="transaction_id" value={version.transaction_id} />
            <FormGrid>
              <Field label="Observed on" name="observed_on" type="date" required max={today()} defaultValue={version.observed_on} />
              <Field label={`Total verified volume to date (${unit}s)`} name="actual_volume" inputMode="decimal" defaultValue={version.actual_volume ?? ""} hint={`Expected in total: ${number(transaction.expected_volume)}. Leave blank if not measured.`} />
              <TextArea label="Observations and findings" name="findings" rows={6} defaultValue={version.findings} />
            </FormGrid>
            <fieldset>
              <legend className="mb-2 text-sm font-semibold">Milestones</legend>
              <div className="space-y-3">
                {milestones.map((m) => (
                  <div key={m.id} className="grid items-center gap-2 text-sm sm:grid-cols-[1fr_10rem_1fr]">
                    <span>{m.title} <span className="text-slate-600">· due {day(m.due_on)}</span></span>
                    <select name={`status:${m.id}`} aria-label={`Status of ${m.title}`} defaultValue={result.get(m.id)?.status ?? ""} className={inputClass}>
                      <option value="">Not assessed</option>
                      {options(milestoneStatuses).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                    <input name={`note:${m.id}`} aria-label={`Note on ${m.title}`} placeholder="Note" defaultValue={result.get(m.id)?.note ?? ""} className={inputClass} />
                  </div>
                ))}
              </div>
            </fieldset>
          </ActionForm>
        </Card>
      )}

      {version.state === "verified" && (
        <Card title="Ready to publish">
          <p className="mb-4 text-sm text-slate-600">
            Publishing shows this report to the investee and its investors, updates the verified figures and checks for risks. It cannot be edited afterwards, only amended.
          </p>
          <div className="flex flex-wrap gap-3">
            <ActionForm action={publishReport} submit="Publish report"><input type="hidden" name="id" value={id} /></ActionForm>
            <ActionForm action={returnToDraft} submit="Return to draft" compact><input type="hidden" name="id" value={id} /></ActionForm>
          </div>
        </Card>
      )}

      {!isDraft && (
        <Card title="Findings">
          <Findings version={version} expected={transaction.expected_volume} unit={unit} milestones={milestones} results={results} />
        </Card>
      )}

      <Card title="Evidence">
        <EvidenceTable
          files={evidence}
          action={isDraft ? (file) => (
            <ActionForm action={removeEvidence} submit="Remove" compact><input type="hidden" name="id" value={file.id} /></ActionForm>
          ) : undefined}
        />
        {isDraft && <Disclosure summary="Upload evidence"><EvidenceUpload versionId={id} /></Disclosure>}
      </Card>

      <Card title="History">
        <ol className="space-y-4 text-sm">
          {history.map((v) => (
            <li key={v.id}>
              <div className="flex items-center gap-2">
                {v.id === id ? <span className="font-medium">Version {v.version_no}</span> : <Link href={`/prudent/reports/${v.id}`} className={linkClass}>Version {v.version_no}</Link>}
                <Badge value={v.state} />
              </div>
              <ul className="mt-1 text-slate-600">
                <li>Created by {by(v.created_by)}, {moment(v.created_at)}</li>
                {v.verified_at && <li>Verified by {by(v.verified_by)}, {moment(v.verified_at)}</li>}
                {v.published_at && <li>Published by {by(v.published_by)}, {moment(v.published_at)}</li>}
                {v.superseded_at && <li>Superseded, {moment(v.superseded_at)}</li>}
                {v.amendment_reason && <li>Reason: {v.amendment_reason}</li>}
              </ul>
            </li>
          ))}
        </ol>
        {version.state === "published" && (openVersion
          ? <p className="mt-4 text-sm"><Link href={`/prudent/reports/${openVersion.id}`} className={linkClass}>Continue the amendment in progress</Link></p>
          : (
            <Disclosure summary="Amend this report">
              <ActionForm action={amendReport} submit="Start amendment">
                <input type="hidden" name="report_id" value={version.report_id} />
                <Field label="Reason for the amendment" name="reason" required hint="The investor and investee will see this." />
              </ActionForm>
            </Disclosure>
          ))}
      </Card>
    </>
  );
}
