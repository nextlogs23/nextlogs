import { NextRequest } from "next/server";
import { requireUser, routeError } from "@/lib/server/auth";
import { startStreamingSession } from "@/lib/server/streaming";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const user = await requireUser(request);
    return Response.json({ access: await startStreamingSession(user.uid) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return routeError(error);
  }
}
