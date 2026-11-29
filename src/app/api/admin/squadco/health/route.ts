import { NextRequest } from "next/server";
import { requireAdmin, routeError } from "@/lib/server/auth";
import { squadBaseUrl, squadMode } from "@/lib/server/squadco";

export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request);
    const configured = Boolean(process.env.SQUAD_SECRET_KEY?.trim());
    return Response.json({ connection: configured ? "configured" : "not_configured", mode: squadMode(), currency: "NGN", baseUrl: squadBaseUrl() });
  } catch (error) {
    return routeError(error);
  }
}
