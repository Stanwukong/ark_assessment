import { ClientTransaction } from "@/components/client/transaction";

export default async function TransactionPage({ params }: PageProps<"/investee/transactions/[id]">) {
  return <ClientTransaction role="investee" id={(await params).id} />;
}
