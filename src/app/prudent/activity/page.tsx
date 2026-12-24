import Link from "next/link";
import { Card, linkClass, PageTitle, Table } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { label, moment, naira } from "@/lib/format";
import { read } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";
import { staffNames } from "@/lib/records";

type Values = Record<string, unknown>;
type Entry = {
  id: number; actor_id: string | null; action: "insert" | "update" | "delete"; table_name: string;
  record_id: string; before: Values | null; after: Values | null; created_at: string;
};
const pageSize = 50;
const verbs = { insert: "Added", update: "Changed", delete: "Removed" };
const nouns: Record<string, string> = {
  organisations: "organisation", profiles: "user profile", investment_agreements: "agreement",
  transactions: "transaction", transaction_funding: "funding", milestones: "milestone",
  repayments: "repayment", monitoring_reports: "report", report_versions: "report version",
  report_milestone_results: "milestone result", evidence: "evidence", risk_alerts: "alert",
  recommendations: "recommendation",
};
const moneyFields = new Set(["amount", "principal", "agreed_return", "procurement_price", "projected_selling_price"]);
const wordFields = new Set(["state", "status", "kind", "severity", "responsible_party"]);
// The When and Who columns already say this.
const repeated = /_(at|by)$/;

function show(key: string, value: unknown) {
  if (value === null || value === undefined || value === "") return "blank";
  if (moneyFields.has(key)) return naira(Number(value));
  const text = wordFields.has(key) ? label(String(value)) : String(value);
  return text.length > 80 ? `${text.slice(0, 80)}…` : text;
}

function describe({ action, before, after }: Entry) {
  if (action === "update") {
    return Object.keys(after ?? {})
      .filter((key) => !repeated.test(key) && JSON.stringify(before?.[key]) !== JSON.stringify(after?.[key]))
      .map((key) => `${label(key)}: ${show(key, before?.[key])} → ${show(key, after?.[key])}`)
      .join("; ");
  }
  const row = after ?? before ?? {};
  const naming = ["title", "name", "file_name", "full_name", "amount", "principal", "reference", "version_no", "status"];
  const key = naming.find((name) => row[name] !== null && row[name] !== undefined);
  if (!key) return "—";
  return key === "version_no" ? `Version ${row.version_no}` : show(key, row[key]);
}

export default async function ActivityPage({ searchParams }: PageProps<"/prudent/activity">) {
  await requireRole("prudent");
  const before = Number((await searchParams).before);
  const db = await createClient();
  let query = db.from("audit_log").select("*").order("id", { ascending: false }).limit(pageSize + 1);
  if (Number.isSafeInteger(before) && before > 0) query = query.lt("id", before);
  const [rows, names] = await Promise.all([read<Entry[]>(query), staffNames()]);
  const entries = rows.slice(0, pageSize);
  return (
    <>
      <PageTitle title="Activity" detail="Every change, newest first. Entries cannot be edited or deleted." />
      <Card>
        <Table columns={["When", "Who", "Action", "Details"]} empty="No activity yet.">
          {entries.map((entry) => (
            <tr key={entry.id}>
              <td className="whitespace-nowrap">{moment(entry.created_at)}</td>
              <td>{entry.actor_id ? names.get(entry.actor_id) ?? "Former user" : "System"}</td>
              <td>{verbs[entry.action]} {nouns[entry.table_name] ?? entry.table_name}</td>
              <td className="break-words">{describe(entry)}</td>
            </tr>
          ))}
        </Table>
        {rows.length > pageSize && <p className="mt-4 text-sm"><Link href={`/prudent/activity?before=${entries.at(-1)!.id}`} className={linkClass}>Older activity</Link></p>}
      </Card>
    </>
  );
}
