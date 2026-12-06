import { NextRequest } from "next/server";
import { DocumentReference, FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import { requireUser, routeError } from "@/lib/server/auth";
import { adminDb } from "@/lib/server/firebase-admin";
import { reference } from "@/lib/server/references";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { createPocketFiDynamicAccount, PocketFiError, pocketFiMode } from "@/lib/server/pocketfi";

const schema = z.object({ amountMinor: z.number().int().min(10_000).max(100_000_000) });

export async function POST(request: NextRequest) {
  let intentRef: DocumentReference | undefined;
  try {
    const user = await requireUser(request);
    await enforceRateLimit(`fund_${user.uid}`, 8, 60 * 60 * 1000);
    const { amountMinor } = schema.parse(await request.json());
    const phone = user.phone.replace(/[\s()-]/g, "");
    if (!/^\+?[0-9]{10,15}$/.test(phone)) {
      throw Object.assign(new Error("Add a valid phone number to your profile before funding your wallet."), { status: 400 });
    }
    if (!/^\+?[0-9]{10,15}$/.test(phone)) throw Object.assign(new Error("Enter a valid phone number for PocketFi checkout."), { status: 400 });
    const fundingReference = reference("NXL-FUND");
    intentRef = adminDb().collection("walletFundingIntents").doc(fundingReference);
    await intentRef.create({
      reference: fundingReference,
      userId: user.uid,
      email: user.email,
      amountMinor,
      provider: "pocketfi",
      mode: pocketFiMode(),
      status: "initializing",
      createdAt: FieldValue.serverTimestamp(),
    });

    const virtualAccount = await createPocketFiDynamicAccount({
      amountMinor,
      customerName: user.displayName || user.email.split("@")[0] || "Nextlogs customer",
      customerEmail: user.email,
      customerPhone: phone.replace(/[\s()-]/g, ""),
    });

    await intentRef.set({
      providerStatus: "awaiting_transfer",
      providerAccountNumber: virtualAccount.account.accountNumber,
      providerBankName: virtualAccount.account.bankName,
      providerAccountName: virtualAccount.account.accountName,
      status: "pending",
      accountCreatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
    return Response.json({
      reference: fundingReference,
      amountMinor,
      status: "pending",
      mode: "dynamic_account",
      account: virtualAccount.account,
    });
  } catch (error) {
    if (intentRef) {
      const providerError = error as PocketFiError;
      await intentRef.set({
        status: providerError.outcomeKnown ? "failed" : "initialization_unknown",
        lastError: providerError.message || "Payment initialization failed",
        updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true }).catch(() => {});
    }
    return routeError(error);
  }
}
