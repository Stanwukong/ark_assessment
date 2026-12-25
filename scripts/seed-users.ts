// Creates the demo logins and uploads the sample evidence. Run before supabase/seed.sql, which adds their profiles.
import { readFileSync } from "node:fs";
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

// The demo data refers to these files by path and checksum.
for (const name of ["alpha-warehouse-count.pdf", "meridian-weighbridge-summary.pdf"]) {
  const file = readFileSync(new URL(`../supabase/demo/${name}`, import.meta.url));
  const { error } = await supabase.storage.from("evidence").upload(`demo/${name}`, file, { contentType: "application/pdf", upsert: true });
  if (error) throw error;
  console.log(`demo/${name} uploaded`);
}
