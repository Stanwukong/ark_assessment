"use client";

import { ActionForm } from "@/components/action-form";
import { Field, FormGrid, options, Select } from "@/components/ui";
import type { ActionState } from "@/lib/action";
import { createClient } from "@/lib/supabase/client";
import { evidenceKinds } from "@/lib/types";
import { attachEvidence } from "../../actions";

// Match the limits on the storage bucket, which enforces them.
const types = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
const maxBytes = 10 * 1024 * 1024;

/** The file goes straight to Storage, because a server action could not carry one this large. */
async function upload(form: FormData): Promise<ActionState> {
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a file." };
  if (!types.includes(file.type)) return { error: "Use a PDF, JPEG, PNG or WebP file." };
  if (file.size > maxBytes) return { error: "The file is larger than 10 MB." };

  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  const sha256 = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const versionId = String(form.get("version_id"));
  const path = `${versionId}/${crypto.randomUUID()}`;
  const bucket = createClient().storage.from("evidence");

  const { error } = await bucket.upload(path, file, { contentType: file.type });
  if (error) return { error: "The upload failed. Check your connection and try again." };

  const details = new FormData();
  Object.entries({
    version_id: versionId, kind: String(form.get("kind")), file_name: file.name, storage_path: path,
    mime_type: file.type, size_bytes: String(file.size), sha256,
  }).forEach(([key, value]) => details.set(key, value));
  const result = await attachEvidence(details);
  if (result.error) await bucket.remove([path]);
  return result;
}

export function EvidenceUpload({ versionId }: { versionId: string }) {
  return (
    <ActionForm action={upload} submit="Upload">
      <input type="hidden" name="version_id" value={versionId} />
      <FormGrid>
        <Select label="Type" name="kind" choices={options(evidenceKinds)} />
        <Field label="File" name="file" type="file" required accept={types.join(",")} hint="PDF, JPEG, PNG or WebP, up to 10 MB." />
      </FormGrid>
    </ActionForm>
  );
}
