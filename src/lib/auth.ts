import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export type Role = "prudent" | "investor" | "investee";

export const getProfile = cache(async () => {
  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getClaims();
  // An outage is not a sign-out: show the retry page rather than the login page.
  if (isAuthRetryableFetchError(authError)) {
    throw new Error("Could not check your session", { cause: authError });
  }
  if (!auth) return null;
  const { data, error } = await supabase
    .from("profiles")
    .select("id, role, full_name, organisation_id")
    .eq("id", auth.claims.sub)
    .maybeSingle<{ id: string; role: Role; full_name: string; organisation_id: string | null }>();
  if (error) throw new Error("Could not load your profile", { cause: error });
  return data;
});

/** Call in every portal page and server action, not only in layouts. */
export async function requireRole(role: Role) {
  const profile = await getProfile();
  if (!profile) redirect("/login");
  if (profile.role !== role) redirect(`/${profile.role}`);
  return profile;
}
