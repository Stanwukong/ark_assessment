import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { createTestDb, type TestDb, type User } from "./harness";

let t: TestDb;
beforeAll(async () => {
  t = await createTestDb();
});
afterAll(() => t.db.close());

const clients: User[] = ["investor.a", "investor.b", "alpha", "horizon", "meridian"];

describe("reading", () => {
  test.each([
    ["staff", ["TXN-001", "TXN-002", "TXN-003"]],
    ["investor.a", ["TXN-001", "TXN-002"]],
    ["investor.b", ["TXN-003"]],
    ["alpha", ["TXN-001"]],
    ["horizon", ["TXN-002"]],
    ["meridian", ["TXN-003"]],
  ] as const)("%s sees only their transactions, everywhere", async (user, expected) => {
    const rows = await t.as(user, "select reference from public.transactions order by reference");
    expect(rows.map((r) => r.reference)).toEqual(expected);

    const allowed = await t.admin("select id from public.transactions where reference = any($1)", [
      expected,
    ]);
    const ids = allowed.map((r) => r.id);
    for (const table of [
      "transaction_funding", "milestones", "monitoring_reports", "report_versions",
      "report_milestone_results", "risk_alerts", "recommendations",
      "funding_positions", "transaction_performance", "milestone_progress",
    ]) {
      const leaked = await t.as(
        user,
        `select 1 from public.${table} where not (transaction_id = any($1))`,
        [ids],
      );
      expect(leaked, table).toEqual([]);
    }
  });

  test("an investee sees which investors have access", async () => {
    const rows = await t.as(
      "alpha",
      `select o.name, a.status from public.investment_agreements a
       join public.organisations o on o.id = a.investor_id`,
    );
    expect(rows).toEqual([{ name: "Investor A", status: "active" }]);
  });

  test("clients cannot see unrelated organisations, other profiles or the audit log", async () => {
    const orgs = await t.as("investor.b", "select name from public.organisations order by name");
    expect(orgs.map((r) => r.name)).toEqual(["Investor B", "Meridian Minerals"]);
    for (const user of clients) {
      expect(await t.as(user, "select id from public.profiles")).toHaveLength(1);
      expect(await t.as(user, "select id from public.audit_log")).toHaveLength(0);
    }
  });

  test("anonymous users can read nothing", async () => {
    const tables = await t.admin(
      "select table_name as name from information_schema.tables where table_schema = 'public'",
    );
    expect(tables.length).toBeGreaterThan(20);
    for (const { name } of tables) {
      await expect(t.as("anon", `select 1 from public.${name}`), String(name)).rejects.toThrow(
        /permission denied/,
      );
    }
  });

  test("anonymous users can call no function", async () => {
    const open = await t.admin(`
      select p.oid::regprocedure::text as name from pg_proc p
      where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
        and has_function_privilege('anon', p.oid, 'execute')`);
    expect(open).toEqual([]);
  });

  test("RLS is on for every table, and every view respects it", async () => {
    const unsafe = await t.admin(`
      select relname from pg_class
      where relnamespace = 'public'::regnamespace
        and ((relkind = 'r' and not relrowsecurity)
          or (relkind = 'v' and not coalesce(reloptions @> '{security_invoker=true}', false)))`);
    expect(unsafe).toEqual([]);
  });
});

describe("writing", () => {
  test("clients cannot change any table", async () => {
    const tables = await t.admin(
      "select tablename as name from pg_tables where schemaname = 'public'",
    );
    const fingerprint = async () => {
      const result: Record<string, unknown> = {};
      for (const { name } of tables) {
        const [row] = await t.admin(
          `select md5(coalesce(string_agg(x::text, ',' order by x::text), '')) as hash from public.${name} x`,
        );
        result[String(name)] = row.hash;
      }
      return result;
    };
    const before = await fingerprint();
    for (const user of ["investor.a", "alpha"] as const) {
      for (const { name } of tables) {
        const [column] = await t.admin(
          `select column_name as name from information_schema.columns
           where table_schema = 'public' and table_name = $1 and is_generated = 'NEVER'
             and is_identity = 'NO' order by ordinal_position limit 1`,
          [name],
        );
        // Either refused outright or matches no rows; the fingerprint proves nothing changed.
        await t.as(user, `update public.${name} set ${column.name} = ${column.name}`).catch(() => {});
        await t.as(user, `delete from public.${name}`).catch(() => {});
      }
      await expect(
        t.as(user, "insert into public.commodities (name) values ('Gold')"),
      ).rejects.toThrow(/row-level security/);
      await expect(
        t.as(user, "insert into public.organisations (kind, name) values ('investor', 'X')"),
      ).rejects.toThrow(/row-level security/);
    }
    expect(await fingerprint()).toEqual(before);
  });

  test("clients cannot call workflow functions", async () => {
    const agreement = await t.id("select id from public.investment_agreements where reference = 'AGR-001'");
    const version = await t.draft("TXN-001", 90);
    const report = await t.id("select report_id as id from public.report_versions where id = $1", [version]);
    const repayment = await t.id("select id from public.repayments limit 1");
    const alert = await t.id("select id from public.risk_alerts limit 1");
    const funding = await t.fundingId("TXN-001");
    const transaction = await t.transactionId("TXN-001");
    const calls: [string, unknown[]][] = [
      ["select public.end_agreement($1, 'no thanks')", [agreement]],
      ["select public.activate_agreement($1)", [agreement]],
      ["select public.create_report($1, 'x', '2026-12-01', '2026-12-02', '2026-12-02')", [transaction]],
      ["select public.verify_report($1)", [version]],
      ["select public.return_report_to_draft($1)", [version]],
      ["select public.publish_report($1)", [version]],
      ["select public.amend_report($1, 'x')", [report]],
      ["select public.record_repayment($1, 'principal', 1, '2026-12-01')", [funding]],
      ["select public.reverse_repayment($1, 'x')", [repayment]],
      ["select public.set_alert_status($1, 'resolved', 'x')", [alert]],
    ];
    for (const user of ["investor.a", "alpha"] as const) {
      for (const [sql, params] of calls) {
        await expect(t.as(user, sql, params), `${user}: ${sql}`).rejects.toThrow(/Only Prudent staff/);
      }
    }
    // create_transaction runs under the caller's own RLS instead.
    await expect(
      t.as(
        "alpha",
        `select public.create_transaction(jsonb_build_object('reference', 'X', 'investee_id',
           (select investee_id from public.transactions), 'commodity_id',
           (select commodity_id from public.transactions), 'title', 'x', 'activity', 'x',
           'expected_volume', 1, 'starts_on', '2026-12-01', 'ends_on', '2026-12-02'), '[{}]')`,
      ),
    ).rejects.toThrow(/row-level security/);
  });

  test("staff cannot bypass the workflow with direct writes", async () => {
    await expect(
      t.as("staff", "update public.investment_agreements set status = 'ended'"),
    ).rejects.toThrow(/permission denied/);
    await expect(
      t.as("staff", "update public.report_versions set state = 'published'"),
    ).rejects.toThrow(/permission denied/);
    await expect(
      t.as(
        "staff",
        `insert into public.repayments (funding_id, kind, amount, paid_on)
         select id, 'principal', 1, '2026-12-01' from public.transaction_funding limit 1`,
      ),
    ).rejects.toThrow(/permission denied/);
  });
});

test("an investor's co-funder stays hidden from them", async () => {
  const [{ investor, investee }] = await t.admin(
    `select (select id from public.organisations where name = 'Investor B') as investor,
            (select id from public.organisations where name = 'Alpha Commodities') as investee`,
  );
  const [agreement] = await t.as(
    "staff",
    `insert into public.investment_agreements (reference, investor_id, investee_id, effective_from)
     values ('AGR-CO', $1, $2, '2026-12-01') returning id`,
    [investor, investee],
  );
  const fund = async () =>
    t.as(
      "staff",
      `insert into public.transaction_funding (transaction_id, agreement_id, principal, deployed_on, due_on)
       values ($1, $2, 5000000, '2026-12-01', '2027-03-31')`,
      [await t.transactionId("TXN-001"), agreement.id],
    );
  await expect(fund()).rejects.toThrow(/active agreement/);
  await t.as("staff", "select public.activate_agreement($1)", [agreement.id]);
  await fund();

  const share = "select principal::float8 as principal from public.funding_positions where transaction_id = $1 order by 1";
  const tx = [await t.transactionId("TXN-001")];
  expect(await t.as("investor.a", share, tx)).toEqual([{ principal: 100_000_000 }]);
  expect(await t.as("investor.b", share, tx)).toEqual([{ principal: 5_000_000 }]);
  expect(await t.as("alpha", share, tx)).toHaveLength(2);
});

test("funding must join an agreement and transaction of the same investee", async () => {
  await expect(
    t.as(
      "staff",
      `insert into public.transaction_funding (transaction_id, agreement_id, principal, deployed_on, due_on)
       select $1, id, 1, '2026-12-01', '2027-01-01' from public.investment_agreements where reference = 'AGR-003'`,
      [await t.transactionId("TXN-001")],
    ),
  ).rejects.toThrow(/different investees/);
});

test("evidence files follow the visibility of their report", async () => {
  const version = await t.draft("TXN-002", 73);
  await t.as("staff", "insert into storage.objects (bucket_id, name) values ('evidence', 'a.pdf')");
  await t.as(
    "staff",
    `insert into public.evidence (version_id, kind, file_name, storage_path, mime_type, size_bytes, sha256)
     values ($1, 'document', 'a.pdf', 'a.pdf', 'application/pdf', 10, repeat('a', 64))`,
    [version],
  );
  const files = (user: User) => t.as(user, "select name from storage.objects");
  expect(await files("horizon")).toEqual([]);
  await t.publish(version);
  expect(await files("horizon")).toHaveLength(1);
  expect(await files("investor.a")).toHaveLength(1);
  expect(await files("investor.b")).toEqual([]);
  expect(await files("alpha")).toEqual([]);
  await expect(
    t.as("alpha", "insert into storage.objects (bucket_id, name) values ('evidence', 'b.pdf')"),
  ).rejects.toThrow(/row-level security/);
});
