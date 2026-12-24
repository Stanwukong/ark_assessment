import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { Badge, Card, FormGrid, PageTitle, Table } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { day, label } from "@/lib/format";
import { saveOrganisation } from "../../actions";
import { listAgreements, listOrganisations, listTransactions } from "@/lib/records";
import { TransactionTable } from "@/components/transaction-table";
import { OrganisationFields } from "../fields";

export default async function OrganisationPage({ params }: PageProps<"/prudent/organisations/[id]">) {
  await requireRole("prudent");
  const { id } = await params;
  const [organisations, agreements, transactions] = await Promise.all([listOrganisations(), listAgreements(), listTransactions()]);
  const organisation = organisations.find((org) => org.id === id);
  if (!organisation) notFound();
  const names = new Map(organisations.map((org) => [org.id, org.name]));
  const isInvestee = organisation.kind === "investee";
  return (
    <>
      <PageTitle title={organisation.name} detail={label(organisation.kind)} />
      <Card title="Profile">
        <ActionForm action={saveOrganisation} submit="Save profile" keepValues>
          <input type="hidden" name="id" value={id} />
          <FormGrid><OrganisationFields value={organisation} /></FormGrid>
        </ActionForm>
      </Card>
      <Card title="Agreements">
        <Table columns={["Reference", isInvestee ? "Investor" : "Investee", "Effective", "Status"]} empty="No agreements yet.">
          {agreements.filter((a) => a.investor_id === id || a.investee_id === id).map((a) => (
            <tr key={a.id}>
              <td>{a.reference}</td>
              <td>{names.get(isInvestee ? a.investor_id : a.investee_id)}</td>
              <td>{day(a.effective_from)}</td>
              <td><Badge value={a.status} /></td>
            </tr>
          ))}
        </Table>
      </Card>
      {isInvestee && <Card title="Transactions"><TransactionTable base="/prudent" rows={transactions.filter((t) => t.investee_id === id)} /></Card>}
    </>
  );
}
