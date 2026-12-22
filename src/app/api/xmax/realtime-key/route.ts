import { NextRequest } from "next/server";
import { requireUser, routeError } from "@/lib/server/auth";

const XMAX_API_URL = process.env.XMAX_API_URL || "https://api.xmax.ai/open/api/v1";

export async function POST(request: NextRequest) {
  try {
    await requireUser(request);
    const permanentKey = process.env.XMAX_API_KEY;
    if (!permanentKey) throw Object.assign(new Error("XMAX AI is not configured yet. Add XMAX_API_KEY on the server."), { status: 503 });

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
      throw Object.assign(new Error(payload.message || "XMAX AI could not create a realtime key"), { status: response.status || 502 });
    }

    return Response.json({
      temporaryApiKey: payload.data.temporaryApiKey,
      expireTimestamp: payload.data.expireTimestamp,
    });
  } catch (error) {
    return routeError(error);
  }
}
