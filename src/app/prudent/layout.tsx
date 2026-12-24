import { PortalShell } from "@/app/portal-shell";
import { PortalNav } from "@/components/portal-nav";
import { requireRole } from "@/lib/auth";

const links: [string, string][] = [
  ["/prudent", "Overview"],
  ["/prudent/transactions", "Transactions"],
  ["/prudent/alerts", "Alerts"],
  ["/prudent/organisations", "Organisations"],
  ["/prudent/agreements", "Agreements"],
  ["/prudent/commodities", "Commodities"],
  ["/prudent/activity", "Activity"],
];

export default async function PrudentLayout({ children }: LayoutProps<"/prudent">) {
  const profile = await requireRole("prudent");
  return (
    <PortalShell user={profile.full_name} nav={<PortalNav home="/prudent" links={links} />}>
      {children}
    </PortalShell>
  );
}
