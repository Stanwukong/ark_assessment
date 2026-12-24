import { PortalShell } from "@/app/portal-shell";
import { requireRole } from "@/lib/auth";

export default async function Page() {
  const profile = await requireRole("investee");
  return <PortalShell title="Investee portal" user={profile.full_name} />;
}
