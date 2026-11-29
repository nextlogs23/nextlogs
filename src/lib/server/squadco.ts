import "server-only";

const DEFAULT_LIVE_BASE_URL = "https://api-d.squadco.com";
const DEFAULT_TEST_BASE_URL = "https://sandbox-api-d.squadco.com";

export type SquadPayment = {
  status?: number | string;
  success?: boolean;
  message?: string;
  data?: Record<string, unknown> | null;
  [key: string]: unknown;
};

export class SquadError extends Error {
  constructor(message: string, public status: number, public providerStatus?: number, public outcomeKnown = false) {
    super(message);
  }
}

function secretKey() {
  const value = process.env.SQUAD_SECRET_KEY?.trim();
  if (!value) throw new SquadError("Squadco wallet funding is not configured", 503);
  return value;
}

export function squadBaseUrl() {
  const configured = process.env.SQUAD_API_URL?.trim().replace(/\/$/, "");
  return configured || (process.env.SQUAD_ENV === "test" ? DEFAULT_TEST_BASE_URL : DEFAULT_LIVE_BASE_URL);
}

export function squadMode() {
  return squadBaseUrl() === DEFAULT_TEST_BASE_URL || squadBaseUrl().includes("sandbox") ? "test" : "live";
}

function safeMessage(status: number, body: SquadPayment) {
  if (status === 401 || status === 403) return "The Squadco credentials are invalid or not authorized.";
  if (status >= 400 && status < 500) return body.message || "Squadco could not accept the payment request.";
  return "Squadco is temporarily unavailable.";
}

async function request<T extends SquadPayment>(path: string, init: RequestInit = {}) {
  let response: Response;
  try {
    response = await fetch(`${squadBaseUrl()}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${secretKey()}`,
        Accept: "application/json",
        "Content-Type": "application/json",
        ...(init.headers || {}),
      },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    throw new SquadError(timedOut ? "Squadco timed out. Please check your wallet before trying again." : "Squadco is temporarily unreachable.", 502);
  }
  const payload = await response.json().catch(() => ({})) as T;
  if (!response.ok) {
    const outcomeKnown = response.status >= 400 && response.status < 500 && response.status !== 408 && response.status !== 429;
    throw new SquadError(safeMessage(response.status, payload), response.status === 401 || response.status === 403 ? 503 : outcomeKnown ? 409 : 502, response.status, outcomeKnown);
  }
  return payload;
}

function responseData(response: SquadPayment) {
  return response.data && typeof response.data === "object" ? response.data : {};
}

export async function createSquadPayment(input: {
  amountMinor: number;
  customerName: string;
  customerEmail: string;
  reference: string;
  redirectUrl: string;
}) {
  const response = await request<SquadPayment>("/transaction/initiate", {
    method: "POST",
    body: JSON.stringify({
      amount: input.amountMinor,
      email: input.customerEmail,
      customer_name: input.customerName,
      currency: "NGN",
      initiate_type: "inline",
      transaction_ref: input.reference,
      callback_url: input.redirectUrl,
      payment_channels: ["card", "bank", "ussd", "transfer"],
      metadata: { nextlogs_reference: input.reference },
      pass_charge: false,
    }),
  });
  const data = responseData(response) as { checkout_url?: string; transaction_ref?: string };
  return {
    ...response,
    checkoutUrl: data.checkout_url || (response as { checkout_url?: string }).checkout_url,
    transactionReference: data.transaction_ref || (response as { transaction_ref?: string }).transaction_ref || input.reference,
  };
}

export async function verifySquadPayment(transactionReference: string) {
  return request<SquadPayment>(`/transaction/verify/${encodeURIComponent(transactionReference)}`, { method: "GET" });
}
