import { NextRequest } from "next/server";
import { requireUser, routeError } from "@/lib/server/auth";
import { streamingRemainingSeconds } from "@/lib/server/streaming";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const XMAX_API_URL = process.env.XMAX_API_URL || "https://api.xmax.ai/open/api/v1";

export async function POST(request: NextRequest) {
  try {
    const user = await requireUser(request);
    // Access is sold as timed streaming packages paid from the wallet.
    // Without an unexpired paid window, no session key is issued.
    const remainingSeconds = await streamingRemainingSeconds(user.uid);
    if (remainingSeconds <= 0) {
      throw Object.assign(new Error("Please buy a streaming package with your wallet balance to start an AI video call."), { status: 402 });
    }
    const permanentKey = process.env.XMAX_API_KEY;
    if (!permanentKey) throw Object.assign(new Error("The realtime video service is not configured yet."), { status: 503 });

    const response = await fetch(`${XMAX_API_URL}/temporary-api-key`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Api-Key": permanentKey },
      body: JSON.stringify({
        // Match the key lifetime to the paid window (plus a small buffer),
        // so a 15-minute package cannot stream for an hour.
        expireSeconds: Math.min(remainingSeconds + 120, 21600),
        pointsLimit: Number(process.env.XMAX_SESSION_POINTS_LIMIT || remainingSeconds + 300),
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
