import { afterAll, beforeAll, expect, test } from "vitest";
import { createTestDb, type TestDb } from "./harness";

let t: TestDb;
beforeAll(async () => {
  t = await createTestDb();
  await t.admin(`insert into public.fx_rates (base, quote, rate, source, observed_at) values ('USD', 'NGN', 1400, 'Test', now() - interval '1 hour')`);
});
afterAll(() => t.db.close());

/** Records a soybean price in US cents per bushel, as the server job would. */
const quote = (cents: number, age: string) => t.admin(
  `insert into public.price_observations (feed_id, raw_price, price, currency, unit, observed_at)
   select id, $1, $1 * unit_factor, currency, 'tonne', now() - $2::interval from public.price_feeds where symbol = 'ZS=F'`,
  [cents, age]);
const alerts = async () => t.as("horizon",
  `select status, severity, measured_value::float8 as drop from public.risk_alerts where rule = 'adverse_price' order by created_at, status desc`);
const market = async () => (await t.as("horizon",
  "select price_ngn::float8 as price, margin_pct::float8 as margin, is_stale, kind from public.transaction_prices"))[0];

test("a stale price is shown as stale and raises nothing", async () => {
  await quote(900, "200 hours");
  expect(await market()).toMatchObject({ is_stale: true, kind: "live" });
  expect(await alerts()).toEqual([]);
});

test("a price is converted to naira per tonne and alerts exactly at the threshold", async () => {
  await quote(1300, "3 hours");
  // 1300 x 0.3674371 = USD 477.668 per tonne, x 1400
  const { price, margin } = await market();
  expect(price).toBeCloseTo(668_735.52, 1);
  expect(margin).toBeCloseTo(7.29, 2);
  expect(await alerts()).toEqual([]);

  // Put the plan exactly 10% above the market, then a kobo-scale step below that.
  await t.admin("update public.transactions set projected_selling_price = $1 where reference = 'TXN-002'", [Math.floor(price as number / 0.901)]);
  expect(await alerts()).toEqual([]);
  await t.admin("update public.transactions set projected_selling_price = $1 where reference = 'TXN-002'", [Math.round(price as number / 0.9)]);
  expect(await alerts()).toEqual([{ status: "open", severity: "medium", drop: 10 }]);
});

test("small moves keep the alert, a worse level replaces it and a recovery resolves it", async () => {
  await quote(1290, "2 hours");
  expect(await alerts()).toHaveLength(1);
  await quote(1100, "1 hour"); // 23.8% down, past twice the threshold
  expect((await alerts()).filter((a) => a.status === "open")).toMatchObject([{ severity: "high" }]);
  await quote(1500, "1 minute");
  expect((await alerts()).filter((a) => a.status === "open")).toEqual([]);
});

test("simulated prices never raise alerts and staff cannot write to live feeds", async () => {
  await t.admin(`insert into public.price_observations (feed_id, raw_price, price, currency, unit, observed_at)
    select id, 1, 1, 'NGN', 'tonne', now() from public.price_feeds where symbol = 'SESAME'`);
  const rows = await t.as("alpha", "select kind, drop_pct::float8 as drop from public.transaction_prices");
  expect(rows).toEqual([{ kind: "simulated", drop: 100 }]);
  expect(await t.as("alpha", "select 1 from public.risk_alerts where rule = 'adverse_price'")).toEqual([]);
  await expect(t.as("staff", `insert into public.price_observations (feed_id, raw_price, price, currency, unit, observed_at, entered_by)
    select id, 1, 1, 'USD', 'tonne', now(), auth.uid() from public.price_feeds where symbol = 'ZS=F'`)).rejects.toThrow(/row-level security/);
});

test("the lithium hydroxide benchmark is never set against an ore plan", async () => {
  await t.admin(`insert into public.price_observations (feed_id, raw_price, price, currency, unit, observed_at)
    select id, 11, 11000, 'USD', 'tonne', now() from public.price_feeds where symbol = 'LTH=F'`);
  expect(await t.as("meridian", "select 1 from public.transaction_prices")).toEqual([]);
});

test("reset restores the demo, needs the demo marker, and is closed to users", async () => {
  await expect(t.as("staff", "select public.reset_demo_data()")).rejects.toThrow(/permission denied/);
  await t.admin("update public.organisations set name = 'Changed' where name = 'Investor A'");
  await t.publish(await t.draft("TXN-001", 95));
  await t.admin("select public.reset_demo_data()");
  const [row] = await t.as("investor.a", "select outstanding_exposure::float8 as amount from public.investor_exposure");
  expect(row.amount).toBe(130_000_000);
  expect(await t.as("alpha", "select title from public.risk_alerts where status = 'open'")).toEqual([{ title: "Procurement is 20% below plan" }]);
  expect((await t.admin("select 1 from public.price_observations")).length).toBeGreaterThan(0);

  await t.admin("delete from private.demo_environment");
  await expect(t.admin("select public.reset_demo_data()")).rejects.toThrow(/not a demo/);
  expect(await t.admin("select 1 from public.transactions")).toHaveLength(3);
});
