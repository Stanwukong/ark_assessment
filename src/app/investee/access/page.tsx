import Link from "next/link";
import { Badge, Card, linkClass, PageTitle, Table } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { day, moment, today } from "@/lib/format";
import { read } from "@/lib/query";
import { listAgreements, organisationNames } from "@/lib/records";
import { createClient } from "@/lib/supabase/server";
import type { Agreement } from "@/lib/types";

function reach(agreement: Agreement) {
  if (agreement.status === "ended") return `Records up to ${moment(agreement.ended_at)}`;
  if (agreement.effective_from > today()) return `None until ${day(agreement.effective_from)}`;
  return "All published records for these transactions";
}

export default async function AccessPage() {
  await requireRole("investee");
  const db = await createClient();
  const [agreements, names, funding] = await Promise.all([
    listAgreements(), organisationNames(),
    read<{ agreement_id: string; transaction: { id: string; reference: string; title: string } }[]>(
      db.from("transaction_funding").select("agreement_id, transaction:transactions(id, reference, title)")),
  ]);
  return (
    <>
      <PageTitle title="Investor access" detail="Who can see your transaction records, and why." />
      <Card>
        <Table columns={["Investor", "Agreement", "Transactions", "What they can see"]} empty="No investor has access to your records.">
          {agreements.map((agreement) => {
            const linked = new Map(funding.filter((f) => f.agreement_id === agreement.id).map((f) => [f.transaction.id, f.transaction]));
            return (
              <tr key={agreement.id}>
                <td className="font-medium">{names.get(agreement.investor_id)}</td>
                <td>
                  {agreement.reference} <Badge value={agreement.status} />
                  <div className="text-slate-600">From {day(agreement.effective_from)}{agreement.contract_end_on && `, contract to ${day(agreement.contract_end_on)}`}</div>
                </td>
                <td>
                  {linked.size === 0 ? "None yet" : [...linked.values()].map((t) => (
                    <div key={t.id}><Link href={`/investee/transactions/${t.id}`} className={linkClass}>{t.title}</Link></div>
                  ))}
                </td>
                <td>{linked.size === 0 ? "Nothing yet" : reach(agreement)}</td>
              </tr>
            );
          })}
        </Table>
      </Card>
      <Card title="Why you cannot remove access">
        <p className="max-w-2xl text-sm">
          Sharing these records is a condition of the investment agreement, so access lasts as long as the agreement does. Prudent ends an agreement once its principal is fully repaid. After that, the investor keeps the records published up to that date and sees nothing newer. If something here looks wrong, contact Prudent.
        </p>
      </Card>
    </>
  );
}
