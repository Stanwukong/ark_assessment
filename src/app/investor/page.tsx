import { PortalShell } from "@/app/portal-shell";
import { requireRole } from "@/lib/auth";

export default async function Page() {
  const profile = await requireRole("investor");
  return <PortalShell title="Investor portal" user={profile.full_name} />;
}
