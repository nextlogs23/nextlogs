import { FieldValue } from "firebase-admin/firestore";
import { NextRequest } from "next/server";
import { requireUser, routeError } from "@/lib/server/auth";
import { adminDb } from "@/lib/server/firebase-admin";
import { getRssOrderStatus } from "@/lib/server/really-simple-social";
import { applyWalletEntry, finalizePurchaseRefund } from "@/lib/server/wallet";

function normalizedStatus(value: string) {
  const status = value.toLowerCase();
  if (["completed", "complete", "success", "successful"].includes(status)) return "successful";
  if (["canceled", "cancelled", "failed", "refunded"].includes(status)) return "failed";
  if (status === "partial") return "partial";
  return "processing";
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ reference: string }> }) {
  try {
    const user = await requireUser(req);
    const reference = (await params).reference;
    const orderRef = adminDb().collection("orcaSmmOrders").doc(reference);
    const snapshot = await orderRef.get();
    const order = snapshot.data();
    if (!snapshot.exists || order?.userId !== user.uid) throw Object.assign(new Error("Social Media Boosting order not found"), { status: 404 });
    if (!order.providerReference) return Response.json({ reference, status: order.status || "processing", remains: order.remains ?? order.quantity });
    const provider = await getRssOrderStatus(String(order.providerReference));
    const status = normalizedStatus(String(provider.status || "unknown"));
    const remains = Math.max(0, Math.floor(Number(provider.remains || 0)));
    const updates: Record<string, unknown> = { providerStatus: provider.status || "unknown", remains, ...(provider.start_count ? { startCount: Number(provider.start_count) } : {}), updatedAt: FieldValue.serverTimestamp() };
    if (status === "failed") {
      await finalizePurchaseRefund({ uid: user.uid, purchaseReference: reference, refundReference: `refund_${reference}`, amountMinor: Number(order.retailPriceMinor), description: "Refund for confirmed failed Social Media Boosting order", providerReference: String(order.providerReference), providerOrderCollection: "orcaSmmOrders", providerOrderStatus: "refunded", providerOrderUpdates: { ...updates, status: "refunded" } });
      return Response.json({ reference, status: "refunded", remains, providerStatus: provider.status });
    }
    if (status === "partial" && remains > 0 && remains < Number(order.quantity) && !order.partialRefundReference) {
      const unitRetailMinor = Math.max(1, Number(order.unitRetailMinor || 0));
      const refundMinor = Math.min(Number(order.retailPriceMinor), Math.ceil(remains * unitRetailMinor));
      if (refundMinor > 0) {
        await applyWalletEntry({ uid: user.uid, reference: `partial_refund_${reference}`, amountMinor: refundMinor, kind: "refund", description: "Refund for undelivered Social Media Boosting quantity", providerReference: String(order.providerReference) });
        updates.partialRefundReference = `partial_refund_${reference}`;
        updates.partialRefundMinor = refundMinor;
      }
    }
    const nextStatus = status === "partial" ? "partial" : status;
    await Promise.all([orderRef.set({ status: nextStatus, ...updates }, { merge: true }), adminDb().collection("transactions").doc(reference).set({ status: nextStatus, ...updates }, { merge: true })]);
    return Response.json({ reference, status: nextStatus, remains, startCount: provider.start_count ? Number(provider.start_count) : null, providerStatus: provider.status || "unknown", charge: provider.charge || null, currency: provider.currency || "USD" });
  } catch (error) { return routeError(error); }
}
