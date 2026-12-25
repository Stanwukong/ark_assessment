// Row shapes for the columns the app reads. Keep in step with supabase/migrations.
export type OrgKind = "investor" | "investee";
export type Severity = "low" | "medium" | "high" | "critical";
export type VersionState = "draft" | "verified" | "published" | "superseded";

export const transactionStatuses = ["planned", "active", "completed", "defaulted"] as const;
export const milestoneStatuses = ["pending", "in_progress", "achieved", "missed"] as const;
export const severities = ["low", "medium", "high", "critical"] as const;
export const recommendationStatuses = ["open", "in_progress", "done", "dismissed"] as const;
export const evidenceKinds = ["document", "photo", "inspection_report"] as const;
export const parties = ["investee", "investor", "prudent"] as const;

export type Organisation = {
  id: string; kind: OrgKind; name: string; sector: string | null; contact_name: string | null;
  contact_email: string | null; contact_phone: string | null; address: string | null;
};
export type Agreement = {
  id: string; reference: string; investor_id: string; investee_id: string;
  status: "draft" | "active" | "ended"; effective_from: string; contract_end_on: string | null;
  ended_at: string | null; end_reason: string | null;
};
export type Transaction = {
  id: string; reference: string; investee_id: string; commodity_id: string; title: string; activity: string;
  expected_volume: number; procurement_price: number | null; projected_selling_price: number | null;
  starts_on: string; ends_on: string; status: (typeof transactionStatuses)[number];
  shortfall_threshold_pct: number; price_drop_threshold_pct: number;
  commodity: { name: string; unit: string };
};
export type Performance = {
  transaction_id: string; actual_volume: number | null; observed_on: string | null;
  shortfall_pct: number | null; milestones_total: number; milestones_achieved: number;
  capital_deployed: number; principal_repaid: number; outstanding_principal: number;
  outstanding_obligation: number;
};
export type FundingPosition = {
  funding_id: string; agreement_id: string; investor_id: string; principal: number;
  principal_repaid: number; outstanding_principal: number; agreed_return: number;
  return_paid: number; outstanding_return: number; outstanding_obligation: number;
  deployed_on: string; due_on: string;
};
export type Repayment = {
  id: string; funding_id: string; kind: "principal" | "return"; amount: number; paid_on: string;
  reference: string | null; note: string | null; reverses_id: string | null;
};
export type Milestone = {
  milestone_id: string; title: string; description: string | null; due_on: string;
  target_volume: number | null; status: (typeof milestoneStatuses)[number];
  note: string | null; is_overdue: boolean;
};
export type Alert = {
  id: string; transaction_id: string; rule: string; severity: Severity; title: string;
  message: string; status: "open" | "acknowledged" | "resolved"; created_by: string | null;
  created_at: string; resolved_at: string | null; resolution_note: string | null;
};
export type Recommendation = {
  id: string; transaction_id: string; alert_id: string | null; title: string; action: string;
  responsible_party: (typeof parties)[number]; due_on: string | null;
  status: (typeof recommendationStatuses)[number];
};
export type ReportVersion = {
  id: string; report_id: string; transaction_id: string; version_no: number; state: VersionState;
  observed_on: string; actual_volume: number | null; findings: string; amendment_reason: string | null;
  created_by: string | null; created_at: string; verified_by: string | null; verified_at: string | null;
  published_by: string | null; published_at: string | null; superseded_at: string | null;
};
export type Evidence = {
  id: string; kind: (typeof evidenceKinds)[number]; file_name: string; size_bytes: number;
  sha256: string; uploaded_at: string;
};
/** Price fields are null until the first observation arrives. */
export type LatestPrice = {
  feed_id: string; commodity_id: string; kind: "live" | "manual" | "simulated"; provider: string;
  label: string; note: string | null; source_url: string | null; is_comparable: boolean;
  raw_unit: string; last_attempt_at: string | null; last_error: string | null;
  raw_price: number | null; price: number | null; currency: string | null; unit: string | null;
  observed_at: string | null; is_stale: boolean | null; fx_rate: number | null;
  fx_observed_at: string | null; fx_is_stale: boolean; price_ngn: number | null;
};
export type TransactionPrice = LatestPrice & {
  transaction_id: string; margin_pct: number | null; planned_margin_pct: number | null; drop_pct: number | null;
};
