import { afterAll, beforeAll, expect, test } from "vitest";
import { createTestDb, type TestDb } from "./harness";

let t: TestDb;
beforeAll(async () => {
  t = await createTestDb();
});
afterAll(() => t.db.close());

const performance = async (user: "staff" | "investor.a" | "alpha" | "horizon", reference: string) => {
  const [row] = await t.as(
    user,
    `select actual_volume::float8 as volume, shortfall_pct::float8 as shortfall
     from public.transaction_performance where transaction_id = $1`,
    [await t.transactionId(reference)],
  );
  return row;
};
const liveAlerts = async (reference: string) =>
  t.admin(
    `select measured_value::float8 as measured, severity from public.risk_alerts
     where transaction_id = $1 and status <> 'resolved'`,
    [await t.transactionId(reference)],
  );

test("the brief's 20% shortfall raises an alert both parties see", async () => {
  expect(await performance("investor.a", "TXN-001")).toEqual({ volume: 80, shortfall: 20 });
  for (const user of ["investor.a", "alpha"] as const) {
    const alerts = await t.as(
      user,
      "select measured_value::float8 as measured, created_by from public.risk_alerts where rule = 'procurement_shortfall'",
    );
    expect(alerts).toEqual([{ measured: 20, created_by: null }]);
    expect(await t.as(user, "select title from public.recommendations")).toHaveLength(1);
  }
  expect(await liveAlerts("TXN-002")).toEqual([]);
  expect(await liveAlerts("TXN-003")).toEqual([]);
});

test("draft and verified reports are hidden and change nothing until published", async () => {
  const version = await t.draft("TXN-002", 60);
  const check = async (visible: number, volume: number) => {
    for (const user of ["investor.a", "horizon"] as const) {
      const rows = await t.as(user, "select id from public.report_versions where id = $1", [version]);
      expect(rows).toHaveLength(visible);
      expect((await performance(user, "TXN-002")).volume).toBe(volume);
    }
    expect((await performance("staff", "TXN-002")).volume).toBe(volume);
  };
  await check(0, 72);
  await expect(t.as("staff", "select public.publish_report($1)", [version])).rejects.toThrow(/Verify/);
  await t.as("staff", "select public.verify_report($1)", [version]);
  await check(0, 72);
  await t.as("staff", "select public.publish_report($1)", [version]);
  await check(1, 60);
  expect(await liveAlerts("TXN-002")).toEqual([{ measured: 20, severity: "high" }]);
});

test("the alert threshold is inclusive, and recovery resolves the alert", async () => {
  await t.publish(await t.draft("TXN-003", 36.004, "2026-12-21")); // 9.99%
  expect(await liveAlerts("TXN-003")).toEqual([]);
  await t.publish(await t.draft("TXN-003", 36, "2026-12-22")); // exactly 10%
  expect(await liveAlerts("TXN-003")).toEqual([{ measured: 10, severity: "medium" }]);
  await t.publish(await t.draft("TXN-003", 40, "2026-12-23"));
  expect(await liveAlerts("TXN-003")).toEqual([]);
});

test("an amendment replaces the figures, keeps the original and leaves a trail", async () => {
  const [original] = await t.admin(
    `select v.id, v.report_id from public.report_versions v
     join public.transactions tx on tx.id = v.transaction_id where tx.reference = 'TXN-001'`,
  );
  await expect(
    t.admin("update public.report_versions set actual_volume = 99 where id = $1", [original.id]),
  ).rejects.toThrow(/cannot be edited/);
  await expect(
    t.admin("delete from public.report_milestone_results where version_id = $1", [original.id]),
  ).rejects.toThrow(/cannot be edited/);
  await expect(
    t.as("staff", "select public.amend_report($1, ' ')", [original.report_id]),
  ).rejects.toThrow(/reason/);

  const [{ id: amended }] = await t.as("staff", "select public.amend_report($1, 'Recount') as id", [
    original.report_id,
  ]);
  await t.as("staff", "update public.report_versions set actual_volume = 85 where id = $1", [amended]);
  expect((await performance("investor.a", "TXN-001")).volume).toBe(80);
  await t.publish(amended as string);
  expect(await performance("investor.a", "TXN-001")).toEqual({ volume: 85, shortfall: 15 });
  expect(await liveAlerts("TXN-001")).toEqual([{ measured: 15, severity: "medium" }]);

  const history = await t.as(
    "investor.a",
    `select version_no, state, amendment_reason, verified_by is not null as verified
     from public.report_versions where report_id = $1 order by version_no`,
    [original.report_id],
  );
  expect(history).toEqual([
    { version_no: 1, state: "superseded", amendment_reason: null, verified: true },
    { version_no: 2, state: "published", amendment_reason: "Recount", verified: true },
  ]);
  const results = await t.admin(
    "select 1 from public.report_milestone_results where version_id = $1", [amended]);
  expect(results).toHaveLength(2);
  const states = await t.as(
    "staff",
    "select after ->> 'state' as state, actor_id is not null as known from public.audit_log where table_name = 'report_versions' and record_id = $1 order by id",
    [amended],
  );
  expect(states.map((s) => s.state)).toEqual(["draft", "draft", "verified", "published"]);
  expect(states.every((s) => s.known)).toBe(true);
});

test("a late report about an earlier date does not replace newer figures", async () => {
  const before = await performance("staff", "TXN-001");
  await t.publish(await t.draft("TXN-001", 10, "2026-11-15"));
  expect(await performance("staff", "TXN-001")).toEqual(before);
});

test("changing the plan re-checks the shortfall", async () => {
  const id = await t.transactionId("TXN-002");
  const plan = (volume: number, threshold: number) =>
    t.as("staff", "update public.transactions set expected_volume = $2, shortfall_threshold_pct = $3 where id = $1", [id, volume, threshold]);
  const { volume } = (await performance("staff", "TXN-002")) as { volume: number };
  await plan(volume, 10);
  expect(await liveAlerts("TXN-002")).toEqual([]);
  await plan(volume * 2, 10);
  expect(await liveAlerts("TXN-002")).toEqual([{ measured: 50, severity: "critical" }]);
  await plan(volume * 2, 60);
  expect(await liveAlerts("TXN-002")).toEqual([]);
});
