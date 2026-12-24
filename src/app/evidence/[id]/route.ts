import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

/** Opens an evidence file for any role. RLS decides both the row and the file. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const missing = new NextResponse("File not found", { status: 404 });
  if (!z.uuid().safeParse(id).success) return missing;

  const supabase = await createClient();
  const { data: file } = await supabase
    .from("evidence").select("storage_path").eq("id", id).maybeSingle<{ storage_path: string }>();
  if (!file) return missing;
  const { data } = await supabase.storage.from("evidence").createSignedUrl(file.storage_path, 60);
  if (!data) return missing;
  const response = NextResponse.redirect(data.signedUrl);
  response.headers.set("Cache-Control", "no-store");
  return response;
}
