import { PageTitle } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { read } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";
import { listAgreements, listOrganisations } from "@/lib/records";
import { NewTransactionForm } from "./form";

export default async function NewTransactionPage() {
  await requireRole("prudent");
  const db = await createClient();
  const [organisations, agreements, commodities] = await Promise.all([
    listOrganisations(),
    listAgreements(),
    read<{ id: string; name: string; unit: string }[]>(db.from("commodities").select("*").order("name")),
  ]);
  const names = new Map(organisations.map((org) => [org.id, org.name]));
  return (
    <>
      <PageTitle title="New transaction" detail="Recorded on behalf of the investee, who owns the record." />
      <NewTransactionForm
        investees={organisations.filter((org) => org.kind === "investee").map((org) => ({ value: org.id, label: org.name }))}
        commodities={commodities.map((c) => ({ value: c.id, label: `${c.name} (${c.unit}s)` }))}
        agreements={agreements.filter((a) => a.status === "active").map((a) => ({
          value: a.id, label: `${names.get(a.investor_id)} · ${a.reference}`, investee_id: a.investee_id,
        }))}
      />
    </>
  );
}
