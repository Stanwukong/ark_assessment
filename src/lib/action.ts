import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type ActionState = { ok?: string; error?: string };
type DbError = { code?: string; message: string };
type Client = Awaited<ReturnType<typeof createClient>>;

/** Turns database errors into text for staff. Unknown errors are logged, not shown. */
export function explain(error: DbError): string {
  switch (error.code) {
    case "P0001": // raised by our own database functions, written for users
      return error.message;
    case "42501":
      return "You do not have permission to do that.";
    case "23505":
      return "That already exists. Use a different name or reference.";
    case "23514":
      return "Some values are not allowed together. Check the amounts and dates.";
    case "23503":
      return "A linked record is missing or does not match.";
    default:
      console.error(error);
      return "That could not be saved. Try again shortly.";
  }
}

export class ActionError extends Error {}

/** Throws a user-facing error if a write failed, or changed nothing. */
export async function write<T = unknown>(
  query: PromiseLike<{ data: unknown; error: DbError | null }>,
  whenNothingChanged?: string,
): Promise<T> {
  const { data, error } = await query;
  if (error) throw new ActionError(explain(error));
  if (whenNothingChanged && Array.isArray(data) && data.length === 0) {
    throw new ActionError(whenNothingChanged);
  }
  return data as T;
}

/** Checks the role, validates the form, runs the change and refreshes the portal. */
export async function staffAction<S extends z.ZodType>(
  schema: S,
  form: FormData,
  run: (input: z.output<S>, db: Client) => Promise<string>,
): Promise<ActionState> {
  await requireRole("prudent");
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  try {
    const ok = await run(parsed.data, await createClient());
    revalidatePath("/", "layout");
    return { ok };
  } catch (error) {
    if (error instanceof ActionError) return { error: error.message };
    throw error;
  }
}

// Form fields arrive as strings, and a blank one as "".
export const text = (name: string) => z.string({ error: `Enter ${name}.` }).trim().min(1, `Enter ${name}.`);
export const optionalText = z.string().trim().optional().transform((v) => v || null);
export const id = (name: string) => z.uuid(`Choose ${name}.`);
export const optionalId = z.union([z.literal("").transform(() => null), z.uuid()]).nullish().transform((v) => v ?? null);
export const date = (name: string) => z.iso.date(`Enter ${name}.`);
export const optionalDate = z.union([z.literal("").transform(() => null), z.iso.date()], "Enter a valid date.").nullish().transform((v) => v ?? null);

const toNumber = (v: unknown) => (typeof v === "string" ? (v.trim() === "" ? undefined : Number(v.replaceAll(",", ""))) : v);
export const positive = (name: string) =>
  z.preprocess(toNumber, z.number(`Enter ${name}.`).positive(`Enter ${name} above zero.`));
export const optionalNumber = (name: string) =>
  z.preprocess(toNumber, z.number(`Enter ${name} as a number.`).nonnegative(`${name} cannot be negative.`).optional())
    .transform((v) => v ?? null);
export const threshold = z.preprocess(
  toNumber,
  z.number("Enter a threshold.").positive("The threshold must be above 0%.").max(100, "The threshold cannot exceed 100%."),
);
