import { NextRequest } from "next/server";
import { z } from "zod";
import { requireUser, routeError } from "@/lib/server/auth";
import { adminDb } from "@/lib/server/firebase-admin";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { reconcilePaymonetraFundingsForUser, settlePaymonetraFunding } from "@/lib/server/paymonetra-funding";
import { reconcileSquadFundingsForUser, settleSquadFunding } from "@/lib/server/squadco-funding";
import { reconcilePocketFiFundingsForUser, settlePocketFiFunding } from "@/lib/server/pocketfi-funding";

const schema = z.object({ reference: z.string().trim().min(8).max(160).optional() });

export async function POST(request: NextRequest) {
  try {
    const user = await requireUser(request);
    await enforceRateLimit(`verify_funding_${user.uid}`, 20, 60 * 60 * 1000);
    const { reference } = schema.parse(await request.json());
    if (reference) {
      const match = await adminDb().collection("walletFundingIntents").where("providerReference", "==", reference).limit(1).get();
      if (match.empty) throw Object.assign(new Error("Payment not found"), { status: 404 });
      const intent = match.docs[0].data() as { provider?: string };
      const result = intent.provider === "squadco"
        ? await settleSquadFunding({ providerReference: reference, expectedUserId: user.uid })
        : intent.provider === "pocketfi"
          ? await settlePocketFiFunding({ providerReference: reference, expectedUserId: user.uid })
          : await settlePaymonetraFunding({ providerReference: reference, expectedUserId: user.uid });
      return Response.json(result);
    }
    const [squadco, pocketfi, paymonetra] = await Promise.all([
      reconcileSquadFundingsForUser(user.uid),
      reconcilePocketFiFundingsForUser(user.uid),
      reconcilePaymonetraFundingsForUser(user.uid),
    ]);
    const result = { checked: squadco.checked + pocketfi.checked + paymonetra.checked, credited: squadco.credited + pocketfi.credited + paymonetra.credited, pending: squadco.pending + pocketfi.pending + paymonetra.pending, reviewRequired: squadco.reviewRequired + pocketfi.reviewRequired + paymonetra.reviewRequired };
    return Response.json({ status: result.credited > 0 ? "successful" : result.pending > 0 ? "pending" : "checked", ...result });
  } catch (error) {
    return routeError(error);
  }
}
