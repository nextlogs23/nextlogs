import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest } from "next/server";
import { settleSquadFunding } from "@/lib/server/squadco-funding";

function validSignature(raw: Buffer, supplied: string, secret: string) {
  const expected = createHmac("sha512", secret).update(raw).digest("hex").toUpperCase();
  const received = supplied.trim().toUpperCase();
  if (!/^[A-F0-9]{128}$/.test(received)) return false;
  const expectedBuffer = Buffer.from(expected, "hex");
  const receivedBuffer = Buffer.from(received, "hex");
  return receivedBuffer.length === expectedBuffer.length && timingSafeEqual(receivedBuffer, expectedBuffer);
}

export async function POST(request: NextRequest) {
  const secret = process.env.SQUAD_SECRET_KEY?.trim();
  if (!secret) return new Response("Not configured", { status: 503 });
  const raw = Buffer.from(await request.arrayBuffer());
  const signature = request.headers.get("x-squad-encrypted-body") || "";
  if (!validSignature(raw, signature, secret)) return new Response("Invalid signature", { status: 401 });

  let event: { TransactionRef?: string | null; Body?: { transaction_ref?: string | null; transaction_status?: string | null } };
  try { event = JSON.parse(raw.toString("utf8")); } catch { return new Response("Invalid payload", { status: 400 }); }
  const providerReference = event.Body?.transaction_ref?.trim() || event.TransactionRef?.trim();
  if (!providerReference) return Response.json({ received: true });
  try {
    await settleSquadFunding({ providerReference });
    return Response.json({ received: true });
  } catch (error) {
    const status = (error as { status?: number }).status || 500;
    return new Response(error instanceof Error ? error.message : "Webhook processing failed", { status });
  }
}
