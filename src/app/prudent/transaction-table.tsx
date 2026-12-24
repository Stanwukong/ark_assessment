import Link from "next/link";
import { Badge, linkClass, Num, Table } from "@/components/ui";
import { naira, number, percent } from "@/lib/format";
import type { listTransactions } from "./data";

export function TransactionTable({ rows }: { rows: Awaited<ReturnType<typeof listTransactions>> }) {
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
              <Link href={`/prudent/transactions/${t.id}`} className={linkClass}>{t.title}</Link>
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
