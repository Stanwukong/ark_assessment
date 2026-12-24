import { createBrowserClient } from "@supabase/ssr";
import { supabaseKey, supabaseUrl } from "@/lib/env";

/** Browser client. Used only to send evidence files straight to Storage. */
export const createClient = () => createBrowserClient(supabaseUrl(), supabaseKey());
