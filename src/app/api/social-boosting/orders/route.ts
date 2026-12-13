import { createHash } from "crypto";
import { FieldValue } from "firebase-admin/firestore";
import { NextRequest } from "next/server";
import { z } from "zod";
import { requireUser, routeError } from "@/lib/server/auth";
import { adminDb } from "@/lib/server/firebase-admin";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { addRssOrder, listRssServices, rssConfig, RssSmmError, providerCostMinor, retailPriceMinor } from "@/lib/server/really-simple-social";
import { reference } from "@/lib/server/references";
import { finalizePurchaseRefund, reservePurchase } from "@/lib/server/wallet";

const schema = z.object({ serviceId: z.string().min(1).max(40), link: z.string().url().max(2000), quantity: z.number().int().positive(), idempotencyKey: z.string().min(16).max(100) });
function idempotencyDocument(uid: string, key: string) { return createHash("sha256").update(`${uid}:${key}`).digest("hex"); }
async function orderReference(uid: string, key: string) {
  const db = adminDb();
  const id = idempotencyDocument(uid, key);
  const ref = db.collection("orcaSmmIdempotency").doc(id);
  return db.runTransaction(async (tx) => {
    const current = await tx.get(ref);
    if (current.exists) return String(current.data()?.reference);
    const next = reference("SMB");
    tx.create(ref, { userId: uid, idempotencyKeyHash: id, reference: next, createdAt: FieldValue.serverTimestamp() });
    return next;
  });
}
function validPublicLink(value: string) {
  const url = new URL(value);
  return url.protocol === "https:" && !/[\s<>"'`]/.test(value);
}

export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req);
    const snapshot = await adminDb().collection("orcaSmmOrders").where("userId", "==", user.uid).limit(50).get();
    const orders = snapshot.docs.map((doc) => { const data = doc.data(); return { id: doc.id, reference: data.reference, serviceName: data.serviceName, category: data.category, link: data.link, quantity: data.quantity, remains: data.remains ?? null, status: data.status, retailPriceMinor: data.retailPriceMinor, providerReference: data.providerReference || null, createdAt: data.createdAt?.toDate?.()?.toISOString?.() || null, _createdAtMs: data.createdAt?.toMillis?.() || 0 }; }).sort((a, b) => b._createdAtMs - a._createdAtMs).map((order) => Object.fromEntries(Object.entries(order).filter(([key]) => key !== "_createdAtMs")));
    return Response.json({ orders });
  } catch (error) { return routeError(error); }
}

export async function POST(req: NextRequest) {
  let uid = "", ref = "";
  try {
    const user = await requireUser(req); uid = user.uid;
    const config = rssConfig();
    if (!config.purchasesEnabled) throw Object.assign(new Error("Social Media Boosting purchases are disabled while live testing is in progress"), { status: 503 });
    if (!config.usdNgnRate) throw Object.assign(new Error("Social Media Boosting pricing is not configured yet"), { status: 503 });
    await enforceRateLimit(`buy_social_boosting_${uid}`, 10, 60 * 60 * 1000);
    const body = schema.parse(await req.json());
    if (!validPublicLink(body.link)) throw Object.assign(new Error("Enter a valid HTTPS public social-media link"), { status: 400 });
    const services = await listRssServices();
    const service = services.find((item) => item.id === body.serviceId);
    if (!service) throw Object.assign(new Error("This social-media service is no longer available"), { status: 409 });
    if (body.quantity < service.min || body.quantity > service.max) throw Object.assign(new Error(`Quantity must be between ${service.min.toLocaleString()} and ${service.max.toLocaleString()}`), { status: 400 });
    const retail = retailPriceMinor(service, body.quantity, config);
    const providerCost = providerCostMinor(service, body.quantity, config);
    if (!retail || !providerCost) throw Object.assign(new Error("Retail pricing is not configured for this service"), { status: 503 });
    ref = await orderReference(uid, body.idempotencyKey);
    const metadata = { serviceId: service.id, serviceName: service.name, category: service.category, link: body.link, quantity: body.quantity, unitRateUsd: service.rateUsdPerThousand, providerCostMinor: providerCost, unitRetailMinor: Math.ceil(retail / body.quantity) };
    const reservation = await reservePurchase({ uid, reference: ref, amountMinor: retail, service: "social_boosting", metadata, providerOrder: { collection: "orcaSmmOrders", data: { userId: uid, status: "processing", provider: "really-simple-social", remains: body.quantity, retailPriceMinor: retail, expectedMarginMinor: retail - providerCost, ...metadata, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() } } });
    if (reservation.idempotent) { const existing = await adminDb().collection("transactions").doc(ref).get(); const data = existing.data() || {}; return Response.json({ reference: ref, status: data.status || "processing", idempotent: true }); }
    try {
      const result = await addRssOrder({ service, link: body.link, quantity: body.quantity });
      const updates = { provider: "really-simple-social", providerReference: result.providerReference, providerStatus: "Pending", status: "processing", updatedAt: FieldValue.serverTimestamp() };
      await Promise.all([adminDb().collection("transactions").doc(ref).set(updates, { merge: true }), adminDb().collection("orcaSmmOrders").doc(ref).set(updates, { merge: true })]);
      return Response.json({ reference: ref, status: "processing", providerReference: result.providerReference });
    } catch (providerError) {
      if (providerError instanceof RssSmmError && providerError.outcomeKnown) {
        const updates = { provider: "really-simple-social", providerStatus: "rejected", status: "failed", lastError: providerError.message, updatedAt: FieldValue.serverTimestamp() };
        await Promise.all([adminDb().collection("transactions").doc(ref).set(updates, { merge: true }), adminDb().collection("orcaSmmOrders").doc(ref).set(updates, { merge: true })]);
        await finalizePurchaseRefund({ uid, purchaseReference: ref, refundReference: `refund_${ref}`, amountMinor: retail, description: "Refund for rejected Social Media Boosting order", providerReference: ref, providerOrderCollection: "orcaSmmOrders", providerOrderStatus: "refunded", providerOrderUpdates: updates });
        return Response.json({ reference: ref, status: "refunded", message: providerError.message });
      }
      const updates = { provider: "really-simple-social", providerStatus: "provider_review", status: "processing", lastError: providerError instanceof Error ? providerError.message : "Really Simple Social provider error", updatedAt: FieldValue.serverTimestamp() };
      await Promise.all([adminDb().collection("transactions").doc(ref).set(updates, { merge: true }), adminDb().collection("orcaSmmOrders").doc(ref).set(updates, { merge: true })]);
      return Response.json({ reference: ref, status: "processing", message: "Provider confirmation is pending. Funds remain reserved while the order is reviewed." }, { status: 202 });
    }
  } catch (error) { return routeError(error); }
}
