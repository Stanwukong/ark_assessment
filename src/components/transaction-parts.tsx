import { Badge, Num, Stats, Table } from "@/components/ui";
import { day, naira, number, percent, today } from "@/lib/format";
import type { FundingPosition, Milestone, Performance, Transaction } from "@/lib/types";

export function TransactionStats({ transaction, performance }: { transaction: Transaction; performance: Performance }) {
  return (
    <Stats items={[
      { label: "Outstanding principal", value: naira(performance.outstanding_principal), detail: `${naira(performance.principal_repaid)} of ${naira(performance.capital_deployed)} repaid` },
      { label: "Total owed", value: naira(performance.outstanding_obligation), detail: "Principal and agreed return" },
      {
        label: "Verified volume",
        value: performance.actual_volume === null ? "Not reported" : `${number(performance.actual_volume)} of ${number(transaction.expected_volume)} ${transaction.commodity.unit}s`,
        detail: performance.observed_on ? `Observed ${day(performance.observed_on)}` : "Set by the first published report",
      },
      {
        label: "Shortfall",
        value: performance.shortfall_pct === null ? "—" : percent(performance.shortfall_pct),
        detail: `Alert threshold ${percent(transaction.shortfall_threshold_pct)}`,
      },
    ]} />
  );
}

export function MilestoneTable({ milestones, unit }: { milestones: Milestone[]; unit: string }) {
  return (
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
  );
}

export function FundingTable({ funding, names }: { funding: FundingPosition[]; names: Map<string, string> }) {
  return (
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
  );
}

export function PlanSummary({ transaction }: { transaction: Transaction }) {
  const price = (value: number | null) => (value === null ? "—" : `${naira(value)} per ${transaction.commodity.unit}`);
  return (
    <dl className="grid gap-3 text-sm sm:grid-cols-3">
      <div className="sm:col-span-3"><dt className="text-slate-600">Commercial activity</dt><dd>{transaction.activity}</dd></div>
      <div><dt className="text-slate-600">Procurement price</dt><dd>{price(transaction.procurement_price)}</dd></div>
      <div><dt className="text-slate-600">Projected selling price</dt><dd>{price(transaction.projected_selling_price)}</dd></div>
    </dl>
  );
}
