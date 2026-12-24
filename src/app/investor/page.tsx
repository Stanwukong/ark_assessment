import { PortalShell } from "@/app/portal-shell";
import { PageTitle } from "@/components/ui";
import { requireRole } from "@/lib/auth";

export default async function Page() {
  const profile = await requireRole("investor");
  return (
    <PortalShell user={profile.full_name}>
      <PageTitle title="Investor portal" />
    </PortalShell>
  );
}
