import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { MarketPriceCard } from "@/components/market-price";
import { FundingTable, MilestoneTable, PlanSummary, TransactionStats } from "@/components/transaction-parts";
import { Badge, Card, Disclosure, linkClass, Num, PageTitle, Table } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { day, label, moment, naira, number } from "@/lib/format";
import { read } from "@/lib/query";
import { listAgreements, organisationNames } from "@/lib/records";
import { createClient } from "@/lib/supabase/server";
import type {
  Alert, FundingPosition, Milestone, OrgKind, Performance, Recommendation, Repayment, ReportVersion, Transaction,
} from "@/lib/types";
import { AlertList, RecommendationList } from "./risk-lists";

export async function ClientTransaction({ role, id }: { role: OrgKind; id: string }) {
  await requireRole(role);
  if (!z.uuid().safeParse(id).success) notFound();
  const db = await createClient();
  const transaction = await read<Transaction | null>(
    db.from("transactions").select("*, commodity:commodities(name, unit)").eq("id", id).maybeSingle());
  if (!transaction) notFound();

  const [names, agreements, performance, funding, milestones, versions, alerts, recommendations] = await Promise.all([
    organisationNames(),
    listAgreements(),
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

  // The highest version each reader can see. Older ones are listed on the report itself.
  const newest = new Map<string, number>();
  versions.forEach((v) => newest.set(v.report_id, Math.max(v.version_no, newest.get(v.report_id) ?? 0)));
  const reports = versions.filter((v) => v.version_no === newest.get(v.report_id));

  const funded = new Set(funding.map((f) => f.agreement_id));
  const access = agreements.filter((a) => funded.has(a.id));
  const stillActive = access.some((a) => a.status === "active");
  const endedAt = access.map((a) => a.ended_at ?? "").sort().at(-1);
  const investorOf = new Map(funding.map((f) => [f.funding_id, names.get(f.investor_id) ?? ""]));
  const live = alerts.filter((a) => a.status !== "resolved");
  const resolved = alerts.filter((a) => a.status === "resolved");

  return (
    <>
      <PageTitle
        title={transaction.title}
        detail={<>{transaction.reference} · {transaction.commodity.name} · {role === "investor" && `Owned by ${names.get(transaction.investee_id)} · `}{day(transaction.starts_on)} to {day(transaction.ends_on)}</>}
        action={<Badge value={transaction.status} />}
      />
      {role === "investor" && !stillActive && endedAt && (
        <p className="mb-6 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm">
          Your agreement ended on {moment(endedAt)}. You can still see reports and alerts up to then, but nothing newer.
        </p>
      )}
      <TransactionStats transaction={transaction} performance={performance} />

      <Card title="Risk alerts">
        <AlertList role={role} alerts={live} empty="No live alerts." />
        {resolved.length > 0 && (
          <Disclosure summary={`Resolved alerts (${resolved.length})`}><AlertList role={role} alerts={resolved} empty="" /></Disclosure>
        )}
      </Card>
      <Card title="Recommendations from Prudent">
        <RecommendationList role={role} items={recommendations} empty="No recommendations yet." />
      </Card>

      <MarketPriceCard transaction={transaction} />

      <Card title="Milestones">
        <MilestoneTable milestones={milestones} unit={transaction.commodity.unit} />
        <p className="mt-3 text-xs text-slate-600">Status comes from Prudent&apos;s published reports.</p>
      </Card>

      <Card title="Monitoring reports">
        <Table columns={["Report", "Observed", "#Verified volume", "Published"]} empty="Prudent has not published a report yet.">
          {reports.map((version) => (
            <tr key={version.id}>
              <td>
                <Link href={`/${role}/reports/${version.id}`} className={linkClass}>{version.report.title}</Link>
                {version.version_no > 1 && <div className="text-slate-600">Amended, version {version.version_no}</div>}
              </td>
              <td className="whitespace-nowrap">{day(version.observed_on)}</td>
              <Num>{version.actual_volume === null ? "Not measured" : number(version.actual_volume)}</Num>
              <td className="whitespace-nowrap">{moment(version.published_at)}</td>
            </tr>
          ))}
        </Table>
      </Card>

      <Card title={role === "investor" ? "Your investment" : "Obligations to investors"}>
        <FundingTable funding={funding} names={names} />
        <h3 className="mb-2 mt-5 text-sm font-semibold">Repayment history</h3>
        <Table columns={["Date", "Investor", "Type", "#Amount", "Details"]} empty="No repayments yet.">
          {repayments.map((row) => (
            <tr key={row.id}>
              <td className="whitespace-nowrap">{day(row.paid_on)}</td>
              <td>{investorOf.get(row.funding_id)}</td>
              <td>{row.reverses_id ? "Reversal" : label(row.kind)}</td>
              <Num>{naira(row.amount)}</Num>
              <td>{[row.reference, row.note].filter(Boolean).join(" · ") || "—"}</td>
            </tr>
          ))}
        </Table>
      </Card>

      <Card title="Transaction details"><PlanSummary transaction={transaction} /></Card>
    </>
  );
}
