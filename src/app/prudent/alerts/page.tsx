import Link from "next/link";
import { Badge, Card, linkClass, PageTitle, Table } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { moment } from "@/lib/format";
import { listAlerts } from "@/lib/records";

export default async function AlertsPage() {
  await requireRole("prudent");
  const [live, resolved] = await Promise.all([listAlerts("live"), listAlerts("resolved")]);
  return (
    <>
      <PageTitle title="Risk alerts" detail="Open a transaction to act on its alerts." />
      {([["Live", live, "No live alerts."], ["Resolved", resolved, "No resolved alerts."]] as const).map(([title, alerts, empty]) => (
        <Card key={title} title={title}>
          <Table columns={["Alert", "Transaction", "Severity", "Status", "Raised"]} empty={empty}>
            {alerts.map((alert) => (
              <tr key={alert.id}>
                <td><span className="font-medium">{alert.title}</span><div className="text-slate-600">{alert.resolution_note ?? alert.message}</div></td>
                <td><Link href={`/prudent/transactions/${alert.transaction_id}`} className={linkClass}>{alert.transaction.reference}</Link></td>
                <td><Badge value={alert.severity} /></td>
                <td><Badge value={alert.status} /></td>
                <td className="whitespace-nowrap">{moment(alert.created_at)}</td>
              </tr>
            ))}
          </Table>
        </Card>
      ))}
    </>
  );
}
