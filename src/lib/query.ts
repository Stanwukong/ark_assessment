type Result = { data: unknown; error: { message: string } | null };

/** Awaits a Supabase read and throws if it failed, so an error never looks like "no data". */
export async function read<T>(query: PromiseLike<Result>): Promise<T> {
  const { data, error } = await query;
  if (error) throw new Error(`Could not load data: ${error.message}`, { cause: error });
  return data as T;
}
