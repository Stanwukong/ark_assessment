import { ActionForm } from "@/components/action-form";
import { Badge, Card, Disclosure, Field, FormGrid, PageTitle, Select, Table } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { day, moment } from "@/lib/format";
import type { OrgKind } from "@/lib/types";
import { activateAgreement, createAgreement, endAgreement } from "../actions";
import { listAgreements, listOrganisations } from "@/lib/records";

export default async function AgreementsPage() {
  await requireRole("prudent");
  const [agreements, organisations] = await Promise.all([listAgreements(), listOrganisations()]);
  const names = new Map(organisations.map((org) => [org.id, org.name]));
  const choices = (kind: OrgKind) =>
    organisations.filter((org) => org.kind === kind).map((org) => ({ value: org.id, label: org.name }));
  return (
    <>
      <PageTitle title="Investment agreements" detail="An active agreement is what gives an investor access to the transactions it funds. Investees cannot end one." />
      <Card>
        <Table columns={["Reference", "Investor", "Investee", "Effective", "Contract end", "Status", ""]} empty="No agreements yet.">
          {agreements.map((a) => (
            <tr key={a.id}>
              <td>{a.reference}</td>
              <td>{names.get(a.investor_id)}</td>
              <td>{names.get(a.investee_id)}</td>
              <td className="whitespace-nowrap">{day(a.effective_from)}</td>
              <td className="whitespace-nowrap">{day(a.contract_end_on)}</td>
              <td><Badge value={a.status} />{a.ended_at && <div className="mt-1 text-slate-600">{moment(a.ended_at)}: {a.end_reason}</div>}</td>
              <td>
                {a.status === "draft" && (
                  <ActionForm action={activateAgreement} submit="Activate" compact><input type="hidden" name="id" value={a.id} /></ActionForm>
                )}
                {a.status === "active" && (
                  <details>
                    <summary className="cursor-pointer font-medium text-emerald-800">End</summary>
                    <div className="mt-2 min-w-56">
                      <ActionForm action={endAgreement} submit="End agreement">
                        <input type="hidden" name="id" value={a.id} />
                        <Field label="Reason" name="reason" required hint="All principal must be repaid first. This cannot be undone." />
                      </ActionForm>
                    </div>
                  </details>
                )}
              </td>
            </tr>
          ))}
        </Table>
        <Disclosure summary="Add an agreement">
          <ActionForm action={createAgreement} submit="Add draft agreement">
            <FormGrid>
              <Field label="Reference" name="reference" required placeholder="AGR-004" wide />
              <Select label="Investor" name="investor_id" required choices={choices("investor")} placeholder="Choose an investor" />
              <Select label="Investee" name="investee_id" required choices={choices("investee")} placeholder="Choose an investee" />
              <Field label="Effective from" name="effective_from" type="date" required />
              <Field label="Contract end" name="contract_end_on" type="date" hint="For reference. Access continues until Prudent ends the agreement." />
            </FormGrid>
          </ActionForm>
        </Disclosure>
      </Card>
    </>
  );
}
