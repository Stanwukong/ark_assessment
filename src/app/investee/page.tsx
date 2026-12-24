import Link from "next/link";
import { AlertList, isOpen, RecommendationList } from "@/components/client/risk-lists";
import { TransactionTable } from "@/components/transaction-table";
import { Badge, Card, linkClass, Num, PageTitle, Stats, Table } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { day, naira, today } from "@/lib/format";
import { read } from "@/lib/query";
import { listAlerts, listRecommendations, listTransactions, organisationNames } from "@/lib/records";
import { createClient } from "@/lib/supabase/server";
import type { FundingPosition } from "@/lib/types";

export default async function InvesteePage() {
  await requireRole("investee");
  const db = await createClient();
  const [transactions, alerts, recommendations, names, funding] = await Promise.all([
    listTransactions(), listAlerts("live"), listRecommendations(), organisationNames(),
    read<(FundingPosition & { transaction_id: string })[]>(db.from("funding_positions").select("*").order("due_on")),
  ]);
  const owed = funding.filter((row) => row.outstanding_obligation > 0);
  const total = (key: "outstanding_principal" | "outstanding_return" | "outstanding_obligation") =>
    funding.reduce((sum, row) => sum + row[key], 0);
  const titles = new Map(transactions.map((t) => [t.id, t.title]));

  return (
    <>
      <PageTitle title="Overview" detail="These records belong to your business. Prudent collects and verifies them independently." />
      <Stats items={[
        { label: "Total owed", value: naira(total("outstanding_obligation")), detail: owed[0] ? `Next due ${day(owed[0].due_on)}` : "Nothing outstanding" },
        { label: "Principal owed", value: naira(total("outstanding_principal")) },
        { label: "Agreed return owed", value: naira(total("outstanding_return")) },
        { label: "Live alerts", value: alerts.length },
      ]} />
      <div className="grid gap-x-6 lg:grid-cols-2">
        <Card title="Live alerts" action={<Link href="/investee/risks" className={`text-sm ${linkClass}`}>All risks</Link>}>
          <AlertList role="investee" alerts={alerts.slice(0, 5)} empty="No live alerts." />
        </Card>
        <Card title="Open recommendations">
          <RecommendationList role="investee" items={recommendations.filter(isOpen).slice(0, 5)} empty="No open recommendations." />
        </Card>
      </div>
      <Card title="Outstanding obligations">
        <Table columns={["Investor", "Transaction", "#Principal", "#Return", "#Total owed", "Due"]} empty="Nothing outstanding.">
          {owed.map((row) => (
            <tr key={row.funding_id}>
              <td>{names.get(row.investor_id)}</td>
              <td><Link href={`/investee/transactions/${row.transaction_id}`} className={linkClass}>{titles.get(row.transaction_id)}</Link></td>
              <Num>{naira(row.outstanding_principal)}</Num>
              <Num>{naira(row.outstanding_return)}</Num>
              <Num>{naira(row.outstanding_obligation)}</Num>
              <td className="whitespace-nowrap">{day(row.due_on)} {row.due_on < today() && <Badge value="overdue" />}</td>
            </tr>
          ))}
        </Table>
      </Card>
      <Card title="Transactions"><TransactionTable base="/investee" rows={transactions} /></Card>
    </>
  );
}
