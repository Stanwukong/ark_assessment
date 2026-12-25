// Turns each source's reply into raw prices. No network or database here, so it can be tested.
export type Point = { price: number; at: string };

const iso = (seconds: number) => new Date(seconds * 1000).toISOString();
const valid = (price: unknown): price is number => typeof price === "number" && Number.isFinite(price) && price > 0;

/** Completed daily closes, then the latest trade. Rejects a reply in an unexpected currency. */
export function parseYahoo(body: unknown, currency: string): Point[] {
  const result = (body as { chart?: { result?: [{
    meta?: { currency?: string; regularMarketPrice?: number; regularMarketTime?: number };
    timestamp?: number[]; indicators?: { quote?: [{ close?: (number | null)[] }] };
  }] } })?.chart?.result?.[0];
  const { currency: quoted, regularMarketPrice: price, regularMarketTime: time } = result?.meta ?? {};
  if (quoted !== currency) throw new Error(`Expected prices in ${currency}, got ${quoted ?? "nothing"}`);
  if (!valid(price) || !time) throw new Error("No latest price in the reply");
  const closes = result?.indicators?.quote?.[0]?.close ?? [];
  const day = Math.floor(time / 86_400);
  const history = (result?.timestamp ?? []).flatMap((at, i) =>
    valid(closes[i]) && Math.floor(at / 86_400) < day ? [{ price: closes[i], at: iso(at) }] : []);
  return [...history, { price, at: iso(time) }];
}

/** Monthly observations. FRED writes "." when a month is missing. */
export function parseFred(body: unknown): Point[] {
  const { observations } = body as { observations?: { date: string; value: string }[] };
  const points = (observations ?? []).flatMap(({ date, value }) => {
    const price = Number(value);
    return valid(price) ? [{ price, at: `${date}T00:00:00.000Z` }] : [];
  });
  if (points.length === 0) throw new Error("No prices in the reply");
  return points.sort((a, b) => a.at.localeCompare(b.at));
}

export function parseFx(body: unknown): Point {
  const { result, time_last_update_unix: time, rates } =
    body as { result?: string; time_last_update_unix?: number; rates?: { NGN?: number } };
  if (result !== "success" || !time || !valid(rates?.NGN)) throw new Error("No USD to NGN rate in the reply");
  return { price: rates.NGN, at: iso(time) };
}

const simulatedBase: Record<string, number> = { SESAME: 1_205_000, "LITHIUM-ORE": 1_690_000 };

/** A repeatable made-up series: one price a day for 30 days. Always shown as simulated. */
export function simulate(symbol: string, now: Date): Point[] {
  const base = simulatedBase[symbol];
  if (!base) throw new Error(`No simulation for ${symbol}`);
  const last = Math.floor(now.getTime() / 86_400_000);
  return Array.from({ length: 30 }, (_, i) => last - 29 + i).map((day) => ({
    price: Math.round((base * (1 + 0.015 * Math.sin(day / 4) + 0.008 * Math.sin(day * 1.7))) / 100) * 100,
    at: iso(day * 86_400),
  }));
}
