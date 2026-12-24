import { afterAll, beforeAll, expect, test } from "vitest";
import { createTestDb, type TestDb } from "./harness";

let t: TestDb;
beforeAll(async () => {
  t = await createTestDb();
});
afterAll(() => t.db.close());

const exposure = async (user: "investor.a" | "investor.b") => {
  const rows = await t.as(
    user,
    "select outstanding_exposure::float8 as amount from public.investor_exposure",
  );
  expect(rows).toHaveLength(1);
  return rows[0].amount;
};
const pay = async (reference: string, kind: string, amount: number, paidOn = "2026-12-20") => {
  const [row] = await t.as(
    "staff",
    "select public.record_repayment($1, $2, $3, $4) as id",
    [await t.fundingId(reference), kind, amount, paidOn],
  );
  return row.id as string;
};

test("seeded exposure matches the brief", async () => {
  expect(await exposure("investor.a")).toBe(130_000_000);
  expect(await exposure("investor.b")).toBe(50_000_000);
  const [alpha] = await t.as(
    "alpha",
    `select outstanding_principal::float8 as principal, outstanding_obligation::float8 as obligation
     from public.transaction_performance`,
  );
  expect(alpha).toEqual({ principal: 80_000_000, obligation: 92_000_000 });
});

test("principal lowers exposure, a return does not, and a reversal restores it", async () => {
  const repayment = await pay("TXN-001", "principal", 5_000_000);
  expect(await exposure("investor.a")).toBe(125_000_000);
  await pay("TXN-001", "return", 2_000_000);
  expect(await exposure("investor.a")).toBe(125_000_000);
  await t.as("staff", "select public.reverse_repayment($1, 'Bounced')", [repayment]);
  expect(await exposure("investor.a")).toBe(130_000_000);
  await expect(
    t.as("staff", "select public.reverse_repayment($1, 'Again')", [repayment]),
  ).rejects.toThrow(/already been reversed/);
});

test("invalid repayments are rejected", async () => {
  await expect(pay("TXN-002", "principal", 50_000_000.01)).rejects.toThrow(/more than the outstanding/);
  await expect(pay("TXN-002", "return", 5_000_001)).rejects.toThrow(/more than the outstanding/);
  await expect(pay("TXN-002", "principal", 0)).rejects.toThrow(/above zero/);
  await expect(pay("TXN-002", "principal", 1.001)).rejects.toThrow(/two decimal places/);
  await expect(pay("TXN-002", "principal", 1, "2099-01-01")).rejects.toThrow(/payment date/);
  await expect(pay("TXN-002", "principal", 1, "2026-01-01")).rejects.toThrow(/payment date/);
  await expect(t.admin("update public.repayments set amount = 1")).rejects.toThrow(/append-only/);
  await expect(t.admin("delete from public.audit_log")).rejects.toThrow(/append-only/);
});

test("ending an agreement needs full repayment, then freezes the investor's view", async () => {
  const agreement = await t.id("select id from public.investment_agreements where reference = 'AGR-003'");
  const end = () => t.as("staff", "select public.end_agreement($1, 'Repaid in full')", [agreement]);
  await expect(end()).rejects.toThrow(/principal outstanding/);
  await pay("TXN-003", "principal", 50_000_000);
  await end();

  const versions = () =>
    t.as("investor.b", "select version_no, state from public.report_versions order by version_no");
  const volume = async () =>
    (await t.as("investor.b", "select actual_volume::float8 as v from public.transaction_performance"))[0].v;
  expect(await versions()).toHaveLength(1);

  // Both a new report and an amendment arrive after the end date.
  await t.publish(await t.draft("TXN-003", 20));
  const report = await t.id(
    `select report_id as id from public.report_versions
     where state = 'published' and actual_volume = 38`,
  );
  const [{ id: amended }] = await t.as("staff", "select public.amend_report($1, 'Recount') as id", [report]);
  await t.publish(amended as string);

  expect(await versions()).toEqual([{ version_no: 1, state: "superseded" }]);
  expect(await volume()).toBe(38);
  expect(await t.as("investor.b", "select id from public.risk_alerts")).toEqual([]);
  expect(await t.as("meridian", "select id from public.report_versions")).toHaveLength(3);
  await expect(pay("TXN-003", "return", 1)).rejects.toThrow(/not active/);
});
