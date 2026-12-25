import { expect, test } from "vitest";
import { parseFred, parseFx, parseYahoo, simulate } from "../src/lib/market";

const day = 86_400;
const yahoo = (meta: object) => ({ chart: { result: [{
  meta: { currency: "USX", regularMarketPrice: 1276.5, regularMarketTime: 20 * day + 65_000, ...meta },
  timestamp: [18 * day, 19 * day, 20 * day], indicators: { quote: [{ close: [1260, null, 1276.5] }] },
}] } });

test("Yahoo: keeps completed days and the latest trade, and skips gaps", () => {
  expect(parseYahoo(yahoo({}), "USX").map((p) => p.price)).toEqual([1260, 1276.5]);
});

test("Yahoo: rejects another currency, a missing price and an error page", () => {
  expect(() => parseYahoo(yahoo({ currency: "USD" }), "USX")).toThrow(/Expected prices in USX/);
  expect(() => parseYahoo(yahoo({ regularMarketPrice: null }), "USX")).toThrow(/No latest price/);
  expect(() => parseYahoo({ chart: { result: null } }, "USX")).toThrow(/got nothing/);
});

test("FRED: reads months and skips missing ones", () => {
  const observations = [["2026-11-01", "445.2"], ["2026-10-01", "."], ["2026-09-01", "481.7"]].map(([date, value]) => ({ date, value }));
  expect(parseFred({ observations })).toEqual([
    { price: 481.7, at: "2026-09-01T00:00:00.000Z" }, { price: 445.2, at: "2026-11-01T00:00:00.000Z" },
  ]);
  expect(() => parseFred({ error_message: "Down" })).toThrow(/No prices/);
});

test("exchange rate: reads NGN and rejects a failure", () => {
  expect(parseFx({ result: "success", time_last_update_unix: 0 + day, rates: { NGN: 1395.7 } })).toEqual({ price: 1395.7, at: "1970-01-02T00:00:00.000Z" });
  expect(() => parseFx({ result: "error" })).toThrow(/No USD to NGN/);
});

test("simulation: repeatable, and never dated in the future", () => {
  const now = new Date("2026-12-25T12:00:00Z");
  expect(simulate("SESAME", now)).toEqual(simulate("SESAME", now));
  expect(simulate("SESAME", now)).toHaveLength(30);
  expect(Date.parse(simulate("SESAME", now).at(-1)!.at)).toBeLessThanOrEqual(now.getTime());
});
