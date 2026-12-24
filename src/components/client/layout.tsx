import type { ReactNode } from "react";
import { PortalShell } from "@/app/portal-shell";
import { PortalNav } from "@/components/portal-nav";
import { requireRole } from "@/lib/auth";
import { organisationNames } from "@/lib/records";
import type { OrgKind } from "@/lib/types";

const links: Record<OrgKind, [href: string, name: string][]> = {
  investor: [["/investor", "Portfolio"], ["/investor/transactions", "Transactions"], ["/investor/risks", "Risks"]],
  investee: [["/investee", "Overview"], ["/investee/transactions", "Transactions"], ["/investee/risks", "Risks"], ["/investee/access", "Investor access"]],
};

export async function ClientLayout({ role, children }: { role: OrgKind; children: ReactNode }) {
  const profile = await requireRole(role);
  const names = await organisationNames();
  return (
    <PortalShell
      user={profile.full_name}
      organisation={names.get(profile.organisation_id ?? "")}
      nav={<PortalNav home={`/${role}`} links={links[role]} />}
    >
      {children}
    </PortalShell>
  );
}
