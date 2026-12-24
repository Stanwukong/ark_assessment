import { ClientReport } from "@/components/client/report";

export default async function ReportPage({ params }: PageProps<"/investee/reports/[id]">) {
  return <ClientReport role="investee" id={(await params).id} />;
}
