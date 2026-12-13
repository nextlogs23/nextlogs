import { FieldValue } from "firebase-admin/firestore";
import { NextRequest } from "next/server";
import { requireUser, routeError } from "@/lib/server/auth";
import { adminDb } from "@/lib/server/firebase-admin";
import { cancelRssOrder } from "@/lib/server/really-simple-social";

export async function POST(req: NextRequest, { params }: { params: Promise<{ reference: string }> }) {
  try {
    const user = await requireUser(req);
    const reference = (await params).reference;
    const orderRef = adminDb().collection("orcaSmmOrders").doc(reference);
    const snapshot = await orderRef.get();
    const order = snapshot.data();
    if (!snapshot.exists || order?.userId !== user.uid) throw Object.assign(new Error("Social Media Boosting order not found"), { status: 404 });
    if (!order.providerReference) throw Object.assign(new Error("This order is not yet ready for cancellation"), { status: 409 });
    if (["successful", "completed", "partial", "refunded", "cancelled", "cancelling"].includes(String(order.status).toLowerCase())) {
      throw Object.assign(new Error("This order can no longer be cancelled"), { status: 409 });
    }
    const result = await cancelRssOrder(String(order.providerReference));
    const updates = { status: "cancelling", providerStatus: "Cancellation requested", cancelReference: result.cancelReference, updatedAt: FieldValue.serverTimestamp() };
    await Promise.all([
      orderRef.set(updates, { merge: true }),
      adminDb().collection("transactions").doc(reference).set(updates, { merge: true }),
    ]);
    return Response.json({ reference, status: "cancelling" });
  } catch (error) { return routeError(error); }
}
