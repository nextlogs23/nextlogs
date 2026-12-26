import { NextRequest } from "next/server";
import { requireUser, routeError } from "@/lib/server/auth";
import { getStreamingAccess } from "@/lib/server/streaming";
import { STREAMING_PACKAGES } from "@/lib/streaming-packages";
import { adminDb } from "@/lib/server/firebase-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Current streaming entitlement + wallet balance + the price list, so the
// AI Video Call page can show packages and disable Start until paid.
export async function GET(request: NextRequest) {
  try {
    const user = await requireUser(request);
    const [access, wallet] = await Promise.all([
      getStreamingAccess(user.uid),
      adminDb().collection("wallets").doc(user.uid).get(),
    ]);
    return Response.json(
      {
        access,
        balanceMinor: wallet.data()?.balanceMinor ?? 0,
        packages: STREAMING_PACKAGES,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return routeError(error);
  }
}
