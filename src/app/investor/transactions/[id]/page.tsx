import { ClientTransaction } from "@/components/client/transaction";

export default async function TransactionPage({ params }: PageProps<"/investor/transactions/[id]">) {
  return <ClientTransaction role="investor" id={(await params).id} />;
}
