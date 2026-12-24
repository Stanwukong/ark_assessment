import Link from "next/link";
import { Badge, linkClass } from "@/components/ui";
import { day, label, moment } from "@/lib/format";
import type { Alert, OrgKind, Recommendation } from "@/lib/types";

type About = { transaction?: { reference: string; title: string } };

const Source = ({ role, id, transaction }: { role: OrgKind; id: string } & About) =>
  transaction ? <Link href={`/${role}/transactions/${id}`} className={linkClass}>{transaction.reference} · {transaction.title}</Link> : null;

export function AlertList({ role, alerts, empty }: { role: OrgKind; alerts: (Alert & About)[]; empty: string }) {
  if (alerts.length === 0) return <p className="text-sm text-slate-600">{empty}</p>;
  return (
    <ul className="space-y-4 text-sm">
      {alerts.map((alert) => (
        <li key={alert.id}>
          <div className="flex flex-wrap items-center gap-2">
            <Badge value={alert.severity} />
            <span className="font-medium">{alert.title}</span>
            {alert.status !== "open" && <Badge value={alert.status} />}
          </div>
          <p className="mt-1">{alert.message}</p>
          {alert.resolution_note && <p className="mt-1">Resolved {moment(alert.resolved_at)}: {alert.resolution_note}</p>}
          <p className="mt-1 text-slate-600">
            <Source role={role} id={alert.transaction_id} transaction={alert.transaction} />
            {alert.transaction && " · "}Raised {moment(alert.created_at)}
          </p>
        </li>
      ))}
    </ul>
  );
}

export function RecommendationList({ role, items, empty }: { role: OrgKind; items: (Recommendation & About)[]; empty: string }) {
  if (items.length === 0) return <p className="text-sm text-slate-600">{empty}</p>;
  return (
    <ul className="space-y-4 text-sm">
      {items.map((item) => (
        <li key={item.id}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{item.title}</span>
            <Badge value={item.status} />
          </div>
          <p className="mt-1">{item.action}</p>
          <p className="mt-1 text-slate-600">
            <Source role={role} id={item.transaction_id} transaction={item.transaction} />
            {item.transaction && " · "}
            {item.responsible_party === role ? <span className="font-medium text-slate-900">For you to act on</span> : `${label(item.responsible_party)} to act`}
            {item.due_on && ` by ${day(item.due_on)}`}
          </p>
        </li>
      ))}
    </ul>
  );
}

export const isOpen = (item: Recommendation) => item.status === "open" || item.status === "in_progress";
