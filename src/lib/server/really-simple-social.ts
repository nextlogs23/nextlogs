import { z } from "zod";

const officialApiUrl = "https://reallysimplesocial.com/api/v2";
const serviceSchema = z.object({
  service: z.union([z.string(), z.number()]),
  name: z.string(),
  type: z.string().optional().default("Default"),
  category: z.string().optional().default("Other"),
  rate: z.union([z.string(), z.number()]),
  min: z.union([z.string(), z.number()]),
  max: z.union([z.string(), z.number()]),
  refill: z.boolean().optional().default(false),
  cancel: z.boolean().optional().default(false),
  dripfeed: z.boolean().optional().default(false),
});

export type RssService = {
  id: string;
  name: string;
  type: string;
  category: string;
  rateUsdPerThousand: number;
  min: number;
  max: number;
  refill: boolean;
  cancel: boolean;
  dripfeed: boolean;
  priceMinor?: number;
};

export class RssSmmError extends Error {
  constructor(message: string, public status = 502, public outcomeKnown = false) { super(message); }
}

export function rssConfig() {
  const apiUrl = process.env.RSS_API_URL?.replace(/\/$/, "") || officialApiUrl;
  if (apiUrl !== officialApiUrl) throw new RssSmmError("RSS_API_URL must be https://reallysimplesocial.com/api/v2", 500, true);
  return {
    apiUrl,
    key: process.env.RSS_API_KEY || "",
    purchasesEnabled: process.env.RSS_PURCHASES_ENABLED === "true",
    usdNgnRate: Number(process.env.RSS_USD_NGN_RATE || 0),
    markupPercent: Math.min(200, Math.max(0, Number(process.env.RSS_MARKUP_PERCENT || 5))),
    fixedMarkupMinor: Math.max(0, Math.round(Number(process.env.RSS_FIXED_MARKUP_NGN || 0) * 100)),
  };
}

function numberValue(value: string | number) {
  const result = Number(value);
  return Number.isFinite(result) ? result : 0;
}

function safePublicService(service: RssService) {
  const text = `${service.name} ${service.category} ${service.type}`.toLowerCase();
  return !/(password|login|cookie|token|credential|account rental|hack|crack|spam|phishing|adult|nude|explicit)/i.test(text);
}

export function retailPriceMinor(service: RssService, quantity: number, config = rssConfig()) {
  if (!config.usdNgnRate) return undefined;
  const providerCostMinor = Math.ceil((service.rateUsdPerThousand * quantity / 1000) * config.usdNgnRate * 100);
  return Math.max(1, Math.ceil(providerCostMinor * (1 + config.markupPercent / 100) + config.fixedMarkupMinor));
}

export function providerCostMinor(service: RssService, quantity: number, config = rssConfig()) {
  if (!config.usdNgnRate) return undefined;
  return Math.max(1, Math.ceil((service.rateUsdPerThousand * quantity / 1000) * config.usdNgnRate * 100));
}

async function request<T>(body: Record<string, string | number>) {
  const config = rssConfig();
  if (!config.key) throw new RssSmmError("Really Simple Social API key is not configured", 503, true);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    const response = await fetch(config.apiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams({ key: config.key, ...Object.fromEntries(Object.entries(body).map(([key, value]) => [key, String(value)])) }),
      signal: controller.signal,
      cache: "no-store",
    });
    const payload = await response.json().catch(() => null) as T | { error?: string } | null;
    if (!response.ok) throw new RssSmmError(typeof payload === "object" && payload && "error" in payload ? String(payload.error) : `Really Simple Social returned HTTP ${response.status}`, response.status === 401 || response.status === 403 ? 502 : response.status, true);
    if (payload && typeof payload === "object" && "error" in payload && payload.error) throw new RssSmmError(String(payload.error), 409, true);
    return payload as T;
  } catch (error) {
    if (error instanceof RssSmmError) throw error;
    if (error instanceof Error && error.name === "AbortError") throw new RssSmmError("Really Simple Social timed out; order confirmation requires status review", 504, false);
    throw new RssSmmError("Really Simple Social is temporarily unreachable; order confirmation requires status review", 502, false);
  } finally { clearTimeout(timeout); }
}

export async function listRssServices() {
  const payload = await request<unknown[]>({ action: "services" });
  if (!Array.isArray(payload)) throw new RssSmmError("Really Simple Social returned an invalid service catalogue", 502, true);
  return payload.flatMap((item) => {
    const parsed = serviceSchema.safeParse(item);
    if (!parsed.success) return [];
    const value = parsed.data;
    const service: RssService = {
      id: String(value.service), name: value.name.trim(), type: value.type, category: value.category,
      rateUsdPerThousand: numberValue(value.rate), min: Math.floor(numberValue(value.min)), max: Math.floor(numberValue(value.max)),
      refill: value.refill, cancel: value.cancel, dripfeed: value.dripfeed,
    };
    return service.id && service.name && service.rateUsdPerThousand > 0 && service.min > 0 && service.max >= service.min && safePublicService(service) ? [service] : [];
  });
}

export async function addRssOrder(input: { service: RssService; link: string; quantity: number }) {
  const payload = await request<{ order?: string | number }>({ action: "add", service: input.service.id, link: input.link, quantity: input.quantity });
  if (!payload?.order) throw new RssSmmError("Really Simple Social did not return an order reference", 502, true);
  return { providerReference: String(payload.order) };
}

export async function getRssOrderStatus(providerReference: string) {
  return request<{ charge?: string; start_count?: string; status?: string; remains?: string; currency?: string }>({ action: "status", order: providerReference });
}

export async function cancelRssOrder(providerReference: string) {
  const payload = await request<Array<{ order?: string | number; cancel?: string | number | { error?: string } }>>({ action: "cancel", orders: providerReference });
  const result = payload?.find((item) => String(item.order) === providerReference);
  if (!result || !result.cancel || typeof result.cancel === "object") {
    const message = result && typeof result.cancel === "object" ? result.cancel.error : undefined;
    throw new RssSmmError(message || "Really Simple Social did not accept the cancellation request", 409, true);
  }
  return { providerReference, cancelReference: String(result.cancel) };
}
