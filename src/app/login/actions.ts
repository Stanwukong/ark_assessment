"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { demoAccounts, demoPassword } from "@/lib/demo";
import { createClient } from "@/lib/supabase/server";

const credentials = z.object({ email: z.email(), password: z.string().min(1) });

export type LoginState = { error?: string; email?: string };

export async function signIn(_: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") ?? "").trim();
  const parsed = credentials.safeParse({ email, password: form.get("password") });
  if (!parsed.success) return { error: "Enter your email address and password.", email };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    return error.code === "invalid_credentials"
      ? { error: "That email and password do not match.", email }
      : { error: "Sign-in is unavailable right now. Try again shortly.", email };
  }

  // Without a profile the portals would send the user straight back here, so say why.
  const { data: profile } = await supabase
    .from("profiles").select("role").eq("id", data.user.id).maybeSingle();
  if (!profile) {
    await supabase.auth.signOut();
    return { error: "Your account has no portal access yet. Contact Prudent.", email };
  }
  redirect(`/${profile.role}`);
}

/** One-click sign-in to a fictional account. Works only where demo mode is on. */
export async function signInDemo(form: FormData) {
  const password = demoPassword();
  const account = demoAccounts.find(({ user }) => user === form.get("user"));
  if (!password || !account) redirect("/login");
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email: `${account.user}@prudent.example`, password });
  if (error) {
    console.error("Demo sign-in", error);
    redirect("/login?demo=failed");
  }
  redirect("/"); // sends each role to its own portal
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
