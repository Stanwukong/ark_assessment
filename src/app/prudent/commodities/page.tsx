import { ActionForm } from "@/components/action-form";
import { Card, Disclosure, Field, FormGrid, PageTitle, Table } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { label } from "@/lib/format";
import { read } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";
import { addCommodity } from "../actions";

export default async function CommoditiesPage() {
  await requireRole("prudent");
  const db = await createClient();
  const commodities = await read<{ id: string; name: string; unit: string }[]>(db.from("commodities").select("*").order("name"));
  return (
    <>
      <PageTitle title="Commodities" />
      <Card>
        <Table columns={["Commodity", "Unit"]} empty="No commodities yet.">
          {commodities.map((c) => <tr key={c.id}><td>{c.name}</td><td>{label(c.unit)}</td></tr>)}
        </Table>
        <Disclosure summary="Add a commodity">
          <ActionForm action={addCommodity} submit="Add commodity">
            <FormGrid>
              <Field label="Name" name="name" required />
              <Field label="Unit" name="unit" required defaultValue="tonne" hint="Singular, for example tonne." />
            </FormGrid>
          </ActionForm>
        </Disclosure>
      </Card>
    </>
  );
}
