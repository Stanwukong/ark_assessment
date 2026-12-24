import Link from "next/link";
import { Badge, linkClass, Num, Table } from "@/components/ui";
import { naira, number, percent } from "@/lib/format";
import type { listTransactions } from "@/lib/records";

export type TransactionRow = Awaited<ReturnType<typeof listTransactions>>[number];

/** `base` is the portal the links stay inside, for example "/investor". */
export function TransactionTable({ base, rows }: { base: string; rows: TransactionRow[] }) {
  return (
    <Table
      columns={["Transaction", "Investee", "#Deployed", "#Outstanding", "#Verified volume", "#Shortfall", "#Milestones", "Status"]}
      empty="No transactions yet."
    >
      {rows.map((t) => {
        const p = t.performance;
        const breached = p.shortfall_pct !== null && p.shortfall_pct >= t.shortfall_threshold_pct;
        return (
          <tr key={t.id}>
            <td>
              <Link href={`${base}/transactions/${t.id}`} className={linkClass}>{t.title}</Link>
              <div className="text-slate-600">{t.reference} · {t.commodity.name}</div>
            </td>
            <td>{t.investee}</td>
            <Num>{naira(p.capital_deployed)}</Num>
            <Num>{naira(p.outstanding_principal)}</Num>
            <Num>{p.actual_volume === null ? "Not reported" : `${number(p.actual_volume)} of ${number(t.expected_volume)}`}</Num>
            <Num>
              {p.shortfall_pct === null ? "—" : <span className={breached ? "font-semibold text-red-700" : ""}>{percent(p.shortfall_pct)}</span>}
            </Num>
            <Num>{p.milestones_achieved} of {p.milestones_total}</Num>
            <td><Badge value={t.status} /></td>
          </tr>
        );
      })}
    </Table>
  );
}
