import { Card, PageTitle } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { listAlerts, listRecommendations } from "@/lib/records";
import type { OrgKind } from "@/lib/types";
import { AlertList, isOpen, RecommendationList } from "./risk-lists";

export async function ClientRisks({ role }: { role: OrgKind }) {
  await requireRole(role);
  const [live, resolved, recommendations] = await Promise.all([listAlerts("live"), listAlerts("resolved"), listRecommendations()]);
  return (
    <>
      <PageTitle title="Risks and recommendations" detail="Identified and maintained by Prudent." />
      <Card title="Live alerts"><AlertList role={role} alerts={live} empty="No live alerts." /></Card>
      <Card title="Open recommendations"><RecommendationList role={role} items={recommendations.filter(isOpen)} empty="No open recommendations." /></Card>
      <Card title="Resolved alerts"><AlertList role={role} alerts={resolved} empty="No resolved alerts." /></Card>
      <Card title="Closed recommendations"><RecommendationList role={role} items={recommendations.filter((item) => !isOpen(item))} empty="No closed recommendations." /></Card>
    </>
  );
}
