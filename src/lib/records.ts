import { read } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";
import type { Agreement, Alert, Organisation, Performance, Recommendation, Transaction } from "@/lib/types";

// Loaders for every portal. They take no user or role: RLS returns only what the reader may see.

export async function listOrganisations() {
  const db = await createClient();
  return read<Organisation[]>(db.from("organisations").select("*").order("name"));
}

export async function organisationNames() {
  return new Map((await listOrganisations()).map((org) => [org.id, org.name]));
}

export async function listAgreements() {
  const db = await createClient();
  return read<Agreement[]>(db.from("investment_agreements").select("*").order("reference"));
}

export async function listTransactions() {
  const db = await createClient();
  const [transactions, performance, names] = await Promise.all([
    read<Transaction[]>(db.from("transactions").select("*, commodity:commodities(name, unit)").order("reference")),
    read<Performance[]>(db.from("transaction_performance").select("*")),
    organisationNames(),
  ]);
  const byId = new Map(performance.map((row) => [row.transaction_id, row]));
  return transactions.map((t) => ({ ...t, investee: names.get(t.investee_id) ?? "", performance: byId.get(t.id)! }));
}

export async function listAlerts(status: "live" | "resolved") {
  const db = await createClient();
  const query = db.from("risk_alerts").select("*, transaction:transactions(reference, title)");
  return read<(Alert & { transaction: { reference: string; title: string } })[]>(
    (status === "live" ? query.neq("status", "resolved") : query.eq("status", "resolved"))
      .order("created_at", { ascending: false }).limit(100),
  );
}

export type RecommendationWithTransaction = Recommendation & { transaction: { reference: string; title: string } };

export async function listRecommendations() {
  const db = await createClient();
  return read<RecommendationWithTransaction[]>(
    db.from("recommendations").select("*, transaction:transactions(reference, title)")
      .order("created_at", { ascending: false }).limit(100));
}

export async function staffNames() {
  const db = await createClient();
  const rows = await read<{ id: string; full_name: string }[]>(db.from("profiles").select("id, full_name"));
  return new Map(rows.map((row) => [row.id, row.full_name]));
}
