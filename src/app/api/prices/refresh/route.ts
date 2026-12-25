import { refreshPrices } from "@/lib/prices";

export const maxDuration = 60;

/** Called daily by Vercel, which sends CRON_SECRET. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "Not allowed" }, { status: 401 });
  }
  return Response.json(await refreshPrices());
}
