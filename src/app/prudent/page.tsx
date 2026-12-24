import { PortalShell } from "@/app/portal-shell";
import { requireRole } from "@/lib/auth";

export default async function Page() {
  const profile = await requireRole("prudent");
  return <PortalShell title="Management portal" user={profile.full_name} />;
}
