import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { Card, Disclosure, FormGrid, linkClass, options, PageTitle, Select, Table } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { saveOrganisation } from "../actions";
import { listOrganisations } from "@/lib/records";
import { OrganisationFields } from "./fields";

export default async function OrganisationsPage() {
  await requireRole("prudent");
  const organisations = await listOrganisations();
  return (
    <>
      <PageTitle title="Organisations" />
      {(["investee", "investor"] as const).map((kind) => (
        <Card key={kind} title={kind === "investee" ? "Investees" : "Investors"}>
          <Table columns={["Name", "Sector", "Contact"]} empty="None yet.">
            {organisations.filter((org) => org.kind === kind).map((org) => (
              <tr key={org.id}>
                <td><Link href={`/prudent/organisations/${org.id}`} className={linkClass}>{org.name}</Link></td>
                <td>{org.sector ?? "—"}</td>
                <td>{[org.contact_name, org.contact_email].filter(Boolean).join(" · ") || "—"}</td>
              </tr>
            ))}
          </Table>
        </Card>
      ))}
      <Card>
        <h2 className="font-semibold">New organisation</h2>
        <Disclosure summary="Add an investor or investee">
          <ActionForm action={saveOrganisation} submit="Add organisation">
            <FormGrid>
              <Select label="Type" name="kind" wide choices={options(["investee", "investor"])} />
              <OrganisationFields />
            </FormGrid>
          </ActionForm>
        </Disclosure>
      </Card>
    </>
  );
}
