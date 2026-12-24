import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const root = join(import.meta.dirname, "..", "..");
const read = (...path: string[]) => readFileSync(join(root, ...path), "utf8");

export type Row = Record<string, unknown>;

const users = ["staff", "reviewer", "investor.a", "investor.b", "alpha", "horizon", "meridian"] as const;
export type User = (typeof users)[number];

/** A seeded Postgres with the real migrations applied. */
export async function createTestDb() {
  const db = await PGlite.create();
  await db.exec(read("tests", "db", "supabase-stub.sql"));
  for (const file of readdirSync(join(root, "supabase", "migrations")).sort()) {
    await db.exec(read("supabase", "migrations", file));
  }
  for (const user of users) {
    await db.query("insert into auth.users (email) values ($1)", [`${user}@prudent.example`]);
  }
  await db.exec(read("supabase", "seed.sql"));

  /** Runs one query as the table owner, bypassing RLS. */
  const admin = async (sql: string, params: unknown[] = []) =>
    (await db.query<Row>(sql, params)).rows;

  /** Runs one query as a signed-in user, the way Supabase's API does. */
  const as = async (user: User | "anon", sql: string, params: unknown[] = []) => {
    const [account] = await admin("select id from auth.users where email = $1", [
      `${user}@prudent.example`,
    ]);
    return db.transaction(async (tx) => {
      const claims = account ? JSON.stringify({ sub: account.id }) : "";
      await tx.query("select set_config('request.jwt.claims', $1, true)", [claims]);
      await tx.exec(`set local role ${user === "anon" ? "anon" : "authenticated"}`);
      return (await tx.query<Row>(sql, params)).rows;
    });
  };

  const id = async (sql: string, params: unknown[] = []) => (await admin(sql, params))[0].id as string;
  const transactionId = (reference: string) =>
    id("select id from public.transactions where reference = $1", [reference]);
  const fundingId = (reference: string) =>
    id(
      `select f.id from public.transaction_funding f
       join public.transactions t on t.id = f.transaction_id where t.reference = $1`,
      [reference],
    );

  /** Creates a draft report as staff and returns its version id. */
  const draft = async (reference: string, volume: number, observedOn = "2026-12-20") => {
    const [row] = await as(
      "staff",
      "select public.create_report($1, 'Test report', '2026-12-01', '2026-12-20', $2, $3, 'Counted') as id",
      [await transactionId(reference), observedOn, volume],
    );
    return row.id as string;
  };
  const publish = async (versionId: string) => {
    await as("reviewer", "select public.verify_report($1)", [versionId]);
    await as("staff", "select public.publish_report($1)", [versionId]);
  };

  return { db, admin, as, id, transactionId, fundingId, draft, publish };
}

export type TestDb = Awaited<ReturnType<typeof createTestDb>>;
