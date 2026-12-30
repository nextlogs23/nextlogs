import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { requireUser, routeError } from "@/lib/server/auth";
import { adminDb } from "@/lib/server/firebase-admin";
import { reference } from "@/lib/server/references";
import { findStreamingPackage } from "@/lib/streaming-packages";
import { getStreamingAccess, storedRemainingSeconds } from "@/lib/server/streaming";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Buys a streaming package from the Nextlogs wallet. The debit and the new
// access window are written in one Firestore transaction: if the wallet
// cannot cover the price, nothing is charged and no access is granted.
// Buying while time remains extends the current window (time stacks).
export async function POST(request: NextRequest) {
  try {
    const user = await requireUser(request);
    const body = await request.json().catch(() => ({}));
    const pkg = findStreamingPackage(body?.packageId);
    if (!pkg) throw Object.assign(new Error("Please choose a streaming package."), { status: 400 });

    const db = adminDb();
    const walletRef = db.collection("wallets").doc(user.uid);
    const accessRef = db.collection("streamingAccess").doc(user.uid);
    const purchaseReference = reference("STR");
    const now = Date.now();

    const result = await db.runTransaction(async (tx) => {
      const [walletSnapshot, accessSnapshot] = await Promise.all([tx.get(walletRef), tx.get(accessRef)]);
      const currentBalance = walletSnapshot.data()?.balanceMinor ?? 0;
      if (!Number.isSafeInteger(currentBalance) || currentBalance < pkg.priceMinor) {
        throw Object.assign(new Error("Insufficient wallet balance. Please fund your wallet and try again."), { status: 409 });
      }

      const existingData = accessSnapshot.data() ?? {};
      const existingRemainingSeconds = storedRemainingSeconds(existingData, now);
      // A failed connection can leave an old record marked running. Do not
      // let a new purchase inherit that expired timer and drain immediately.
      const running = existingData.state === "running" && existingRemainingSeconds > 0;
      const remainingSeconds = existingRemainingSeconds + pkg.minutes * 60;
      const nextBalance = currentBalance - pkg.priceMinor;

      tx.set(walletRef, { userId: user.uid, balanceMinor: nextBalance, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      tx.create(db.collection("walletTransactions").doc(purchaseReference), {
        userId: user.uid,
        reference: purchaseReference,
        amountMinor: -pkg.priceMinor,
        kind: "purchase",
        description: `Streaming package (${pkg.label})`,
        balanceAfterMinor: nextBalance,
        status: "successful",
        createdAt: FieldValue.serverTimestamp(),
      });
      tx.create(db.collection("transactions").doc(purchaseReference), {
        reference: purchaseReference,
        userId: user.uid,
        serviceType: "AI Video Call streaming",
        amountMinor: pkg.priceMinor,
        retailPriceMinor: pkg.priceMinor,
        providerCostMinor: null,
        status: "successful",
        metadata: { packageId: pkg.id, packageLabel: pkg.label, minutes: pkg.minutes },
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.set(accessRef, {
        userId: user.uid,
        packageId: pkg.id,
        packageLabel: pkg.label,
        minutes: pkg.minutes,
        priceMinor: pkg.priceMinor,
        reference: purchaseReference,
        purchasedAt: FieldValue.serverTimestamp(),
        state: running ? "running" : "ready",
        remainingSeconds,
        startedAt: running ? existingData.startedAt : null,
        expiresAt: null,
        updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });

      return { balanceMinor: nextBalance, remainingSeconds };
    });

    const access = await getStreamingAccess(user.uid);
    return Response.json(
      { access, balanceMinor: result.balanceMinor, reference: purchaseReference },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return routeError(error);
  }
}
