import { NextRequest } from "next/server";
import { requireUser, routeError } from "@/lib/server/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const XMAX_API_URL = process.env.XMAX_API_URL || "https://api.xmax.ai/open/api/v1";

export async function POST(request: NextRequest) {
  try {
    await requireUser(request);
    const permanentKey = process.env.XMAX_API_KEY;
    if (!permanentKey) throw Object.assign(new Error("The realtime video service is not configured yet."), { status: 503 });

    const response = await fetch(`${XMAX_API_URL}/temporary-api-key`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Api-Key": permanentKey },
      body: JSON.stringify({
        expireSeconds: 3600,
        pointsLimit: Number(process.env.XMAX_SESSION_POINTS_LIMIT || 1800),
        temporaryApiKeySessionLimit: 1,
      }),
      cache: "no-store",
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || !payload.success || !payload.data?.temporaryApiKey) {
      console.error("[xmax/realtime-key] temporary key mint failed", response.status, payload?.code, payload?.message);
      throw Object.assign(new Error("Unable to create a realtime video session key"), { status: response.status || 502 });
    }

    return Response.json(
      {
        temporaryApiKey: payload.data.temporaryApiKey,
        expireTimestamp: payload.data.expireTimestamp,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return routeError(error);
  }
}
