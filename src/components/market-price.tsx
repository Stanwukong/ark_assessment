import type { ReactNode } from "react";
import { Badge, Card, linkClass, Stats } from "@/components/ui";
import { money, moment, naira, number, percent } from "@/lib/format";
import { read } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";
import type { LatestPrice, Transaction, TransactionPrice } from "@/lib/types";

const kinds = { live: "Market data", manual: "Manual entry", simulated: "Simulated" };

export function PriceBadges({ price }: { price: LatestPrice }) {
  return (
    <span className="inline-flex flex-wrap gap-1">
      <Badge value={price.kind} text={kinds[price.kind]} />
      {(price.is_stale || price.fx_is_stale) && <Badge value="stale" text={price.is_stale ? "Stale" : "Stale exchange rate"} />}
    </span>
  );
}

export function SourceLink({ url, children }: { url: string | null; children: ReactNode }) {
  return url ? <a href={url} target="_blank" rel="noreferrer" className={linkClass}>{children}</a> : <>{children}</>;
}

/** Quoted price, source, time and exchange rate: everything needed to check the figure. */
export function PriceSource({ price }: { price: LatestPrice }) {
  if (price.price === null || price.raw_price === null) return <>No price received yet.</>;
  const converted = price.currency !== "NGN";
  return (
    <>
      <div><SourceLink url={price.source_url}>{price.label}</SourceLink>{price.kind !== "simulated" && `, ${price.provider}`}</div>
      <div>
        {converted && <>Quoted at {number(price.raw_price)} {price.raw_unit}{price.raw_price !== price.price && <> = {money(price.price, price.currency!)} per {price.unit}</>} · </>}
        Observed {moment(price.observed_at)}
      </div>
      {converted && price.fx_rate !== null && (
        <div>
          Converted at {naira(price.fx_rate)} per US$1, {moment(price.fx_observed_at)} · <SourceLink url="https://www.exchangerate-api.com">Rates By Exchange Rate API</SourceLink>
        </div>
      )}
      {price.note && <div>{price.note}</div>}
      {price.provider === "FRED" && <div>This product uses the FRED® API but is not endorsed or certified by the Federal Reserve Bank of St. Louis.</div>}
    </>
  );
}

function History({ points, unit, currency }: { points: { price: number; observed_at: string }[]; unit: string; currency: string }) {
  if (points.length < 2) return null;
  const prices = points.map((p) => p.price);
  const [low, high] = [Math.min(...prices), Math.max(...prices)];
  const start = Date.parse(points[0].observed_at);
  const span = Date.parse(points.at(-1)!.observed_at) - start || 1;
  const path = points.map((p) => {
    const x = ((Date.parse(p.observed_at) - start) / span) * 600;
    const y = 76 - ((p.price - low) / (high - low || 1)) * 72;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");
  const from = moment(points[0].observed_at).split(",")[0];
  const to = moment(points.at(-1)!.observed_at).split(",")[0];
  const range = `Low ${money(low, currency)}, high ${money(high, currency)} per ${unit}`;
  return (
    <figure className="mt-4">
      <svg viewBox="0 0 600 80" preserveAspectRatio="none" role="img" aria-label={`Price from ${from} to ${to}. ${range}.`} className="h-20 w-full text-emerald-800">
        <polyline points={path} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
      <figcaption className="mt-1 flex flex-wrap justify-between gap-2 text-xs text-slate-600">
        <span>{from}</span><span>{range}</span><span>{to}</span>
      </figcaption>
    </figure>
  );
}

export async function MarketPriceCard({ transaction }: { transaction: Transaction }) {
  const db = await createClient();
  const [best, all] = await Promise.all([
    read<TransactionPrice | null>(db.from("transaction_prices").select("*").eq("transaction_id", transaction.id).maybeSingle()),
    read<LatestPrice[]>(db.from("latest_prices").select("*").eq("commodity_id", transaction.commodity_id).order("priority")),
  ]);
  const others = all.filter((price) => price.feed_id !== best?.feed_id && price.price !== null);
  const history = best
    ? (await read<{ price: number; observed_at: string }[]>(
        db.from("price_observations").select("price, observed_at").eq("feed_id", best.feed_id)
          .order("observed_at", { ascending: false }).limit(60))).reverse()
    : [];
  const { unit, name } = transaction.commodity;

  return (
    <Card title="Market price" action={best && <PriceBadges price={best} />}>
      {!best && <p className="text-sm text-slate-600">No market price is available for {name.toLowerCase()} yet.</p>}
      {best && (
        <>
          {best.kind === "simulated" && (
            <p className="mb-4 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm">
              This price is made up for the demonstration. It never raises an alert.
            </p>
          )}
          <Stats items={[
            { label: `${name} per ${unit}`, value: naira(Math.round(best.price_ngn!)), detail: `Observed ${moment(best.observed_at)}` },
            {
              label: "Against procurement price",
              value: best.margin_pct === null ? "—" : `${percent(best.margin_pct)} margin`,
              detail: transaction.procurement_price === null ? "No procurement price set"
                : `Bought at ${naira(transaction.procurement_price)}${best.planned_margin_pct === null ? "" : `, planned margin ${percent(best.planned_margin_pct)}`}`,
            },
            {
              label: "Below projected selling price",
              value: best.drop_pct === null ? "—" : percent(best.drop_pct),
              detail: transaction.projected_selling_price === null ? "No selling price set"
                : `Projected ${naira(transaction.projected_selling_price)}, alert at ${percent(transaction.price_drop_threshold_pct)}`,
            },
          ]} />
          <div className="space-y-1 text-sm text-slate-600"><PriceSource price={best} /></div>
          <History points={history} unit={unit} currency={best.currency!} />
          <p className="mt-3 text-xs text-slate-600">Estimated margin is before transport, storage and other costs.</p>
        </>
      )}
      {others.length > 0 && (
        <div className="mt-4 border-t border-slate-100 pt-3">
          <h3 className="mb-2 text-sm font-semibold">Other sources</h3>
          <ul className="space-y-3 text-sm">
            {others.map((price) => (
              <li key={price.feed_id}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{price.price_ngn === null ? money(price.price!, price.currency!) : naira(Math.round(price.price_ngn))} per {price.unit}</span>
                  <PriceBadges price={price} />
                  {!price.is_comparable && <Badge value="benchmark" text="Different product" />}
                </div>
                <div className="text-slate-600"><PriceSource price={price} /></div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
