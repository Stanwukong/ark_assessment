import { ActionForm } from "@/components/action-form";
import { PriceBadges, PriceSource } from "@/components/market-price";
import { Badge, Card, Disclosure, Field, FormGrid, Num, PageTitle, Select, Table } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { moment, naira, today } from "@/lib/format";
import { read } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";
import type { LatestPrice } from "@/lib/types";
import { addCommodity, addManualPrice, refreshMarketPrices } from "../actions";

export const maxDuration = 60;

export default async function CommoditiesPage() {
  await requireRole("prudent");
  const db = await createClient();
  const [commodities, prices] = await Promise.all([
    read<{ id: string; name: string; unit: string }[]>(db.from("commodities").select("*").order("name")),
    read<LatestPrice[]>(db.from("latest_prices").select("*").order("priority")),
  ]);
  return (
    <>
      <PageTitle
        title="Commodities and prices" detail="Prices refresh every morning."
        action={<ActionForm action={refreshMarketPrices} submit="Refresh prices" compact />}
      />
      {commodities.map((commodity) => (
        <Card key={commodity.id} title={commodity.name}>
          <Table columns={["Source", `#Naira per ${commodity.unit}`, "Label", "Last checked"]} empty="No price source yet. Add a manual price below.">
            {prices.filter((price) => price.commodity_id === commodity.id).map((price) => (
              <tr key={price.feed_id}>
                <td className="text-slate-600"><PriceSource price={price} /></td>
                <Num>{price.price_ngn === null ? "Unavailable" : naira(Math.round(price.price_ngn))}</Num>
                <td><PriceBadges price={price} />{!price.is_comparable && <div className="mt-1"><Badge value="benchmark" text="Different product" /></div>}</td>
                <td className="whitespace-nowrap">
                  {price.kind === "manual" ? "—" : moment(price.last_attempt_at)}
                  {price.last_error && <div className="whitespace-normal text-red-700">Failed: {price.last_error}</div>}
                </td>
              </tr>
            ))}
          </Table>
        </Card>
      ))}
      <Card title="Add">
        <Disclosure summary="Add a manual price">
          <ActionForm action={addManualPrice} submit="Add price">
            <FormGrid>
              <Select label="Commodity" name="commodity_id" choices={commodities.map((c) => ({ value: c.id, label: `${c.name}, per ${c.unit}` }))} />
              <Field label="Source name" name="source" required hint="Who published the price." />
              <Field label="Price" name="price" inputMode="decimal" required />
              <Select label="Currency" name="currency" choices={[{ value: "NGN", label: "Naira (₦)" }, { value: "USD", label: "US dollar" }]} />
              <Field label="Observed on" name="observed_on" type="date" required max={today()} defaultValue={today()} />
              <Field label="Link to the source" name="source_url" type="url" required />
            </FormGrid>
          </ActionForm>
        </Disclosure>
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
