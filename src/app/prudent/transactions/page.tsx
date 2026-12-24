import Link from "next/link";
import { Card, PageTitle, primaryButton } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { listTransactions } from "../data";
import { TransactionTable } from "../transaction-table";

export default async function TransactionsPage() {
  await requireRole("prudent");
  return (
    <>
      <PageTitle title="Transactions" action={<Link href="/prudent/transactions/new" className={primaryButton}>New transaction</Link>} />
      <Card><TransactionTable rows={await listTransactions()} /></Card>
    </>
  );
}
