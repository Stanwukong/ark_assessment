// Creates the demo logins. Run before supabase/seed.sql, which adds their profiles.
import { createClient } from "@supabase/supabase-js";

const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SECRET_KEY: key, SEED_PASSWORD: password } = process.env;
if (!url || !key || !password) {
  throw new Error("Set NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY and SEED_PASSWORD in .env.local");
}

if (key.startsWith("sb_publishable_")) {
  throw new Error("SUPABASE_SECRET_KEY holds the publishable key. Use the secret key, which starts with sb_secret_.");
}

const supabase = createClient(url, key, { auth: { persistSession: false } });

for (const name of ["staff", "reviewer", "investor.a", "investor.b", "alpha", "horizon", "meridian"]) {
  const email = `${name}@prudent.example`;
  const { error } = await supabase.auth.admin.createUser({ email, password, email_confirm: true });
  if (error && error.code !== "email_exists") throw error;
  console.log(error ? `${email} already exists` : `${email} created`);
}
