import { parseFred, parseFx, parseYahoo, simulate, type Point } from "@/lib/market";
import { createAdminClient } from "@/lib/supabase/admin";

type Feed = { id: string; provider: string; symbol: string; currency: string; unit_factor: number; commodity: { unit: string } };

async function get(url: string) {
  const response = await fetch(url, {
    headers: { "User-Agent": "price-monitor/1.0" }, cache: "no-store", signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`The source replied ${response.status}`);
  return response;
}

async function load({ provider, symbol }: Feed): Promise<Point[]> {
  switch (provider) {
    case "Yahoo Finance": {
      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=1mo&interval=1d`;
      // USX is US cents.
      return parseYahoo(await (await get(url)).json(), symbol === "ZS=F" ? "USX" : "USD");
    }
    case "FRED": {
      const key = process.env.FRED_API_KEY;
      if (!key) throw new Error("FRED_API_KEY is not set");
      const query = new URLSearchParams({ series_id: symbol, api_key: key, file_type: "json", sort_order: "desc", limit: "12" });
      return parseFred(await (await get(`https://api.stlouisfed.org/fred/series/observations?${query}`)).json());
    }
    case "Simulation":
      return simulate(symbol, new Date());
    default:
      throw new Error(`Unknown provider ${provider}`);
  }
}

/** Fetches every source and stores what is new. One failure never stops the others. */
export async function refreshPrices() {
  const db = createAdminClient();
  const check = ({ error }: { error: { message: string } | null }) => { if (error) throw new Error(error.message); };
  const failed: string[] = [];

  // The rate goes first, because storing a price re-checks the alerts.
  try {
    const { price, at } = parseFx(await (await get("https://open.er-api.com/v6/latest/USD")).json());
    check(await db.from("fx_rates").upsert(
      { base: "USD", quote: "NGN", rate: price, source: "ExchangeRate-API", observed_at: at },
      { onConflict: "base,quote,source,observed_at", ignoreDuplicates: true }));
  } catch (error) {
    console.error("USD/NGN", error);
    failed.push("USD to NGN rate");
  }

  const { data, error } = await db.from("price_feeds")
    .select("id, provider, symbol, currency, unit_factor, commodity:commodities(unit)")
    .eq("is_active", true).neq("kind", "manual").returns<Feed[]>();
  if (error) throw new Error(error.message);

  const results = await Promise.all(data.map(async (feed) => {
    try {
      const rows = (await load(feed)).map(({ price, at }) => ({
        feed_id: feed.id, raw_price: price, price: Number((price * feed.unit_factor).toFixed(6)),
        currency: feed.currency, unit: feed.commodity.unit, observed_at: at,
      }));
      return { feed, rows, problem: null };
    } catch (cause) {
      console.error(feed.provider, feed.symbol, cause);
      failed.push(`${feed.provider} ${feed.symbol}`);
      return { feed, rows: [], problem: cause instanceof Error ? cause.message.slice(0, 200) : "Unknown error" };
    }
  }));

  // One statement, so alerts are judged once on the full set and not on whichever source came first.
  check(await db.from("price_observations").upsert(
    results.flatMap((result) => result.rows), { onConflict: "feed_id,observed_at", ignoreDuplicates: true }));

  // After a failure the last stored price stays. Its age decides when it counts as stale.
  await Promise.all(results.map(async ({ feed, problem }) =>
    check(await db.from("price_feeds").update({ last_attempt_at: new Date().toISOString(), last_error: problem }).eq("id", feed.id))));
  return { sources: data.length + 1, failed };
}
