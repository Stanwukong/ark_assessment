import Link from "next/link";
import { AlertList, isOpen, RecommendationList } from "@/components/client/risk-lists";
import { TransactionTable } from "@/components/transaction-table";
import { Card, linkClass, Num, PageTitle, Stats, Table } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { naira, number, percent } from "@/lib/format";
import { listAlerts, listRecommendations, listTransactions } from "@/lib/records";

export default async function PortfolioPage() {
  await requireRole("investor");
  const [transactions, alerts, recommendations] = await Promise.all([listTransactions(), listAlerts("live"), listRecommendations()]);
  const sum = (rows: typeof transactions, key: "capital_deployed" | "principal_repaid" | "outstanding_principal") =>
    rows.reduce((total, t) => total + t.performance[key], 0);

  const exposure = sum(transactions, "outstanding_principal");
  const alerted = new Set(alerts.map((alert) => alert.transaction_id));
  const atRisk = sum(transactions.filter((t) => alerted.has(t.id)), "outstanding_principal");
  const share = (amount: number) => (exposure > 0 ? percent(Math.round((amount / exposure) * 1000) / 10) : "—");
  const byCommodity = [...Map.groupBy(transactions, (t) => t.commodity.name)]
    .map(([name, rows]) => ({ name, count: rows.length, amount: sum(rows, "outstanding_principal") }))
    .sort((a, b) => b.amount - a.amount);

  return (
    <>
      <PageTitle title="Portfolio" detail="Figures use verified, published records only." />
      <Stats items={[
        { label: "Outstanding exposure", value: naira(exposure), detail: "Principal not yet repaid" },
        { label: "Capital deployed", value: naira(sum(transactions, "capital_deployed")), detail: `Across ${number(transactions.length)} transaction${transactions.length === 1 ? "" : "s"}` },
        { label: "Principal repaid", value: naira(sum(transactions, "principal_repaid")) },
        { label: "Exposure with live alerts", value: naira(atRisk), detail: `${share(atRisk)} of exposure` },
      ]} />
      <div className="grid gap-x-6 lg:grid-cols-2">
        <Card title="Live alerts" action={<Link href="/investor/risks" className={`text-sm ${linkClass}`}>All risks</Link>}>
          <AlertList role="investor" alerts={alerts.slice(0, 5)} empty="No live alerts." />
        </Card>
        <Card title="Open recommendations">
          <RecommendationList role="investor" items={recommendations.filter(isOpen).slice(0, 5)} empty="No open recommendations." />
        </Card>
      </div>
      <Card title="Transactions"><TransactionTable base="/investor" rows={transactions} /></Card>
      <Card title="Exposure by commodity">
        <Table columns={["Commodity", "#Transactions", "#Outstanding", "#Share"]} empty="No investments yet.">
          {byCommodity.map((row) => (
            <tr key={row.name}><td>{row.name}</td><Num>{row.count}</Num><Num>{naira(row.amount)}</Num><Num>{share(row.amount)}</Num></tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
