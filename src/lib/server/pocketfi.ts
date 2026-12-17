import "server-only";

const DEFAULT_LIVE_BASE_URL = "https://api.pocketfi.ng/api/v1";
const DEFAULT_TEST_BASE_URL = "https://api.pocketfi.ng/api/test";

export type PocketFiPayment = {
  status?: string;
  payment_id?: string;
  payment_link?: string;
  message?: string;
  data?: Record<string, unknown>;
  [key: string]: unknown;
};

export type PocketFiVirtualAccount = {
  bankName: string;
  accountName: string;
  accountNumber: string;
};

export class PocketFiError extends Error {
  constructor(message: string, public status: number, public providerStatus?: number, public outcomeKnown = false) {
    super(message);
  }
}

const supportedVirtualAccountBanks = new Set(["nomba", "kuda", "paga", "palmpay", "saveheaven"]);

function virtualAccountBank() {
  const bank = (process.env.POCKETFI_VIRTUAL_ACCOUNT_BANK || "kuda").trim().toLowerCase();
  if (!supportedVirtualAccountBanks.has(bank)) throw new PocketFiError("PocketFi virtual-account bank must be nomba, kuda, paga, palmpay, or saveheaven", 500, undefined, true);
  return bank;
}

function virtualAccountBankName(bank: string) {
  return bank === "paga" ? "Paga" : bank === "palmpay" ? "PalmPay" : bank === "saveheaven" ? "Saveheaven" : bank.charAt(0).toUpperCase() + bank.slice(1);
}

function apiToken() {
  const value = process.env.POCKETFI_API_TOKEN?.trim();
  if (!value) throw new PocketFiError("PocketFi wallet funding is not configured", 503);
  return value;
}

export function pocketFiBaseUrl() {
  const configured = process.env.POCKETFI_API_URL?.trim().replace(/\/$/, "");
  return configured || (process.env.POCKETFI_ENV === "test" ? DEFAULT_TEST_BASE_URL : DEFAULT_LIVE_BASE_URL);
}

export function pocketFiMode() {
  return pocketFiBaseUrl().endsWith("/api/test") ? "test" : "live";
}

function businessId() {
  const value = process.env.POCKETFI_BUSINESS_ID?.trim();
  if (!value) throw new PocketFiError("PocketFi business ID is not configured", 503);
  return value;
}

function safeMessage(status: number, body: PocketFiPayment) {
  if (status === 401 || status === 403) return "The PocketFi credentials are invalid or not authorized.";
  if (status >= 400 && status < 500) return body.message || "PocketFi could not accept the payment request.";
  if (typeof body.message === "string" && body.message.trim()) return `PocketFi: ${body.message.trim()}`;
  return "PocketFi is temporarily unavailable. Please try again shortly.";
}

async function request<T>(path: string, body: Record<string, unknown>) {
  let response: Response;
  try {
    response = await fetch(`${pocketFiBaseUrl()}${path}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiToken()}`,
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    throw new PocketFiError(timedOut ? "PocketFi timed out. Please check your wallet before trying again." : "PocketFi is temporarily unreachable.", 502);
  }

  const payload = await response.json().catch(() => ({})) as T & PocketFiPayment;
  if (!response.ok) {
    console.error("PocketFi checkout request failed", { status: response.status, providerMessage: typeof payload.message === "string" ? payload.message : undefined });
    const outcomeKnown = response.status >= 400 && response.status < 500 && response.status !== 408 && response.status !== 429;
    throw new PocketFiError(safeMessage(response.status, payload), response.status === 401 || response.status === 403 ? 503 : outcomeKnown ? 409 : 502, response.status, outcomeKnown);
  }
  return payload as T;
}

export async function createPocketFiPayment(input: {
  amountMinor: number;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  redirectUrl: string;
}) {
  const [firstName, ...rest] = input.customerName.trim().split(/\s+/).filter(Boolean);
  const response = await request<PocketFiPayment>("/checkout/request", {
    first_name: firstName || "Nextlogs",
    last_name: rest.join(" ") || "Customer",
    phone: input.customerPhone,
    business_id: businessId(),
    email: input.customerEmail,
    redirect_link: input.redirectUrl,
    amount: (input.amountMinor / 100).toFixed(2),
  });
  const data = response.data && typeof response.data === "object" ? response.data : {};
  return {
    ...response,
    payment_id: response.payment_id || (data as { payment_id?: string }).payment_id,
    payment_link: response.payment_link || (data as { payment_link?: string }).payment_link,
  };
}

export async function confirmPocketFiPayment(paymentId: string) {
  return request<PocketFiPayment>("/checkout/confirm", { payment_id: paymentId });
}

function virtualAccountFrom(response: PocketFiPayment, fallback: { bankName: string; accountName: string }) {
  const candidates: Record<string, unknown>[] = [];
  const visit = (value: unknown, depth = 0) => {
    if (depth > 4 || value === null || typeof value !== "object") return;
    if (Array.isArray(value)) {
      value.forEach((item) => visit(item, depth + 1));
      return;
    }
    const record = value as Record<string, unknown>;
    candidates.push(record);
    Object.values(record).forEach((child) => visit(child, depth + 1));
  };
  visit(response);

  const account = candidates.find((candidate) => Boolean(
    candidate.accountNumber || candidate.account_number || candidate.accountNo || candidate.account_no
      || candidate.virtualAccountNumber || candidate.virtual_account_number || candidate.number,
  )) || response;
  const bankValue = account.bankName || account.bank_name || account.bank || account.bankCode || account.bank_code;
  const bankObject = bankValue && typeof bankValue === "object" ? bankValue as Record<string, unknown> : {};
  const bankName = String(bankObject.name || bankValue || fallback.bankName).trim();
  const accountName = String(
    account.accountName || account.account_name || account.accountHolderName || account.account_holder_name
      || account.accountHolder || account.account_holder || account.name || fallback.accountName,
  ).trim();
  const accountNumber = String(
    account.accountNumber || account.account_number || account.accountNo || account.account_no
      || account.virtualAccountNumber || account.virtual_account_number || account.number || "",
  ).replace(/\D/g, "");
  if (!bankName || !accountName || !/^\d{8,14}$/.test(accountNumber)) {
    console.error("PocketFi virtual-account response missing account fields", {
      topLevelKeys: Object.keys(response),
      candidateKeys: candidates.map((candidate) => Object.keys(candidate)),
    });
    throw new PocketFiError("PocketFi returned incomplete virtual-account details", 502);
  }
  return { bankName, accountName, accountNumber } satisfies PocketFiVirtualAccount;
}

export async function createPocketFiDynamicAccount(input: {
  amountMinor: number;
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
}) {
  const [firstName, ...rest] = input.customerName.trim().split(/\s+/).filter(Boolean);
  const bank = virtualAccountBank();
  const response = await request<PocketFiPayment>("/virtual-accounts/create", {
    first_name: firstName || "Nextlogs",
    last_name: rest.join(" ") || "Customer",
    email: input.customerEmail,
    amount: (input.amountMinor / 100).toFixed(2),
    type: "dynamic",
    businessId: businessId(),
    bank,
    ...(input.customerPhone?.trim() ? { phone: input.customerPhone.trim() } : {}),
  });
  return {
    ...response,
    account: virtualAccountFrom(response, {
      bankName: virtualAccountBankName(bank),
      accountName: input.customerName.trim(),
    }),
  };
}
