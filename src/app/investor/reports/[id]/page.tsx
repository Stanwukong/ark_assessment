import { ClientReport } from "@/components/client/report";

export default async function ReportPage({ params }: PageProps<"/investor/reports/[id]">) {
  return <ClientReport role="investor" id={(await params).id} />;
}
