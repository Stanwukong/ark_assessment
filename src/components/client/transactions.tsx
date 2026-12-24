import { TransactionTable } from "@/components/transaction-table";
import { Card, PageTitle } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { listTransactions } from "@/lib/records";
import type { OrgKind } from "@/lib/types";

export async function ClientTransactions({ role }: { role: OrgKind }) {
  await requireRole(role);
  return (
    <>
      <PageTitle
        title="Transactions"
        detail={role === "investor" ? "Shared with you under your investment agreements. Amounts are your share." : "Every transaction Prudent monitors for your business."}
      />
      <Card><TransactionTable base={`/${role}`} rows={await listTransactions()} /></Card>
    </>
  );
}
