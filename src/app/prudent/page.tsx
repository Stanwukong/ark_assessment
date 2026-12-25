import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { Badge, Card, Disclosure, linkClass, PageTitle, primaryButton, Stats } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { demoPassword } from "@/lib/demo";
import { day, naira } from "@/lib/format";
import { read } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";
import type { VersionState } from "@/lib/types";
import { listAlerts, listTransactions } from "@/lib/records";
import { TransactionTable } from "@/components/transaction-table";
import { resetDemo } from "./actions";

export default async function OverviewPage() {
  await requireRole("prudent");
  const db = await createClient();
  const [transactions, alerts, pending] = await Promise.all([
    listTransactions(),
    listAlerts("live"),
    read<{ id: string; state: VersionState; observed_on: string; report: { title: string } }[]>(
      db.from("report_versions").select("id, state, observed_on, report:monitoring_reports(title)")
        .in("state", ["draft", "verified"]).order("created_at")),
  ]);
  const total = (key: "capital_deployed" | "principal_repaid" | "outstanding_principal") =>
    transactions.reduce((sum, t) => sum + t.performance[key], 0);

  return (
    <>
      <PageTitle title="Overview" action={<Link href="/prudent/transactions/new" className={primaryButton}>New transaction</Link>} />
      <Stats items={[
        { label: "Outstanding exposure", value: naira(total("outstanding_principal")), detail: "Principal only" },
        { label: "Capital deployed", value: naira(total("capital_deployed")) },
        { label: "Principal repaid", value: naira(total("principal_repaid")) },
        { label: "Live alerts", value: alerts.length },
      ]} />
      <div className="grid gap-x-6 lg:grid-cols-2">
        <Card title="Live alerts">
          {alerts.length === 0 && <p className="text-sm text-slate-600">No live alerts.</p>}
          <ul className="space-y-3 text-sm">
            {alerts.slice(0, 5).map((alert) => (
              <li key={alert.id} className="flex items-start justify-between gap-3">
                <div>
                  <Link href={`/prudent/transactions/${alert.transaction_id}`} className={linkClass}>{alert.title}</Link>
                  <div className="text-slate-600">{alert.transaction.reference} · {alert.transaction.title}</div>
                </div>
                <Badge value={alert.severity} />
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Reports to finish">
          {pending.length === 0 && <p className="text-sm text-slate-600">No drafts, and nothing waiting to be published.</p>}
          <ul className="space-y-3 text-sm">
            {pending.map((version) => (
              <li key={version.id} className="flex items-start justify-between gap-3">
                <div>
                  <Link href={`/prudent/reports/${version.id}`} className={linkClass}>{version.report.title}</Link>
                  <div className="text-slate-600">Observed {day(version.observed_on)}</div>
                </div>
                <Badge value={version.state} />
              </li>
            ))}
          </ul>
        </Card>
      </div>
      <Card title="Transactions"><TransactionTable base="/prudent" rows={transactions} /></Card>
      {demoPassword() && (
        <Card title="Demo environment">
          <p className="text-sm text-slate-600">You can change anything here. Resetting restores the original records for everyone using the demo.</p>
          <Disclosure summary="Reset demo data">
            <p className="mb-3 text-sm">This removes every report, repayment, alert, file and activity entry added since the last reset.</p>
            <ActionForm action={resetDemo} submit="Reset now" compact />
          </Disclosure>
        </Card>
      )}
    </>
  );
}
