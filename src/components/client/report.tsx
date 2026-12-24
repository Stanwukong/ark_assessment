import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { EvidenceTable, Findings, type MilestoneResult } from "@/components/report-parts";
import { Badge, Card, linkClass, PageTitle } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { day, moment } from "@/lib/format";
import { read } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";
import type { Evidence, OrgKind, ReportVersion } from "@/lib/types";

type Version = ReportVersion & { report: { title: string; period_start: string; period_end: string } };

export async function ClientReport({ role, id }: { role: OrgKind; id: string }) {
  await requireRole(role);
  if (!z.uuid().safeParse(id).success) notFound();
  const db = await createClient();
  // RLS hides drafts and verified, unpublished versions, so they are "not found" here.
  const version = await read<Version | null>(
    db.from("report_versions").select("*, report:monitoring_reports(title, period_start, period_end)").eq("id", id).maybeSingle());
  if (!version) notFound();

  const [transaction, milestones, results, evidence, history] = await Promise.all([
    read<{ title: string; expected_volume: number; commodity: { unit: string } }>(
      db.from("transactions").select("title, expected_volume, commodity:commodities(unit)").eq("id", version.transaction_id).single()),
    read<{ id: string; title: string }[]>(db.from("milestones").select("id, title").eq("transaction_id", version.transaction_id).order("due_on")),
    read<MilestoneResult[]>(db.from("report_milestone_results").select("milestone_id, status, note").eq("version_id", id)),
    read<Evidence[]>(db.from("evidence").select("*").eq("version_id", id).order("uploaded_at")),
    read<ReportVersion[]>(db.from("report_versions").select("*").eq("report_id", version.report_id).order("version_no", { ascending: false })),
  ]);
  const latest = history[0];

  return (
    <>
      <PageTitle
        title={version.report.title}
        detail={<>
          <Link href={`/${role}/transactions/${version.transaction_id}`} className={linkClass}>{transaction.title}</Link>
          {" "}· Version {version.version_no} · {day(version.report.period_start)} to {day(version.report.period_end)}
        </>}
        action={<Badge value={version.state} />}
      />
      {latest.id !== version.id && (
        <p className="mb-6 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm">
          This version has been replaced. <Link href={`/${role}/reports/${latest.id}`} className={linkClass}>Open version {latest.version_no}</Link>
        </p>
      )}
      {version.amendment_reason && <p className="mb-4 text-sm"><span className="font-medium">Reason for amendment:</span> {version.amendment_reason}</p>}
      <Card title="Findings">
        <Findings version={version} expected={transaction.expected_volume} unit={transaction.commodity.unit} milestones={milestones} results={results} />
      </Card>
      <Card title="Evidence"><EvidenceTable files={evidence} /></Card>
      <Card title="History">
        <ol className="space-y-4 text-sm">
          {history.map((v) => (
            <li key={v.id}>
              <div className="flex items-center gap-2">
                {v.id === id ? <span className="font-medium">Version {v.version_no}</span> : <Link href={`/${role}/reports/${v.id}`} className={linkClass}>Version {v.version_no}</Link>}
                <Badge value={v.state} />
              </div>
              <ul className="mt-1 text-slate-600">
                <li>Created by Prudent, {moment(v.created_at)}</li>
                <li>Verified by Prudent, {moment(v.verified_at)}</li>
                <li>Published by Prudent, {moment(v.published_at)}</li>
                {v.amendment_reason && <li>Reason: {v.amendment_reason}</li>}
              </ul>
            </li>
          ))}
        </ol>
      </Card>
    </>
  );
}
