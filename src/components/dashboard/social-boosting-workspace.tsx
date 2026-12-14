"use client";

import Link from "next/link";
import Image from "next/image";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { ArrowRight, Check, Clock3, ExternalLink, History, Link2, LoaderCircle, RefreshCcw, Search, ShieldCheck, ThumbsUp, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api-client";

type SocialService = { id: string; name: string; type: string; category: string; rateUsdPerThousand: number; min: number; max: number; refill: boolean; cancel: boolean; dripfeed: boolean; priceMinor?: number };
type SocialOrder = { reference: string; serviceName: string; category: string; link: string; quantity: number; remains?: number | null; status: string; retailPriceMinor: number; providerReference?: string | null; createdAt?: string | null };
const socialLogoRules = [
  { match: /(?:instagram|igtext|ig\s*text|\big\b)/i, src: "/logos/social/instagram.svg", label: "Instagram" },
  { match: /(?:bluesky|blue\s*sky)/i, src: "/logos/social/bluesky.svg", label: "Bluesky" },
  { match: /(?:tiktok|\btt\b)/i, src: "/logos/social/tiktok.svg", label: "TikTok" },
  { match: /telegram/i, src: "/logos/social/telegram.svg", label: "Telegram" },
  { match: /discord/i, src: "/logos/social/discord.png", label: "Discord" },
  { match: /(?:youtube|\byt\b)/i, src: "/logos/social/youtube.svg", label: "YouTube" },
  { match: /(?:facebook|\bfb\b)/i, src: "/logos/social/facebook.svg", label: "Facebook" },
  { match: /(?:twitter|\bx\b)/i, src: "/logos/social/x.svg", label: "X" },
  { match: /(?:whatsapp|\bwa\b)/i, src: "/logos/social/whatsapp.svg", label: "WhatsApp" },
  { match: /spotify/i, src: "/logos/social/spotify.svg", label: "Spotify" },
  { match: /(?:linkedin|linked in)/i, src: "/logos/social/linkedin.svg", label: "LinkedIn" },
  { match: /pinterest/i, src: "/logos/social/pinterest.svg", label: "Pinterest" },
  { match: /snapchat/i, src: "/logos/social/snapchat.svg", label: "Snapchat" },
  { match: /reddit/i, src: "/logos/social/reddit.svg", label: "Reddit" },
  { match: /threads/i, src: "/logos/social/threads.svg", label: "Threads" },
  { match: /twitch/i, src: "/logos/social/twitch.svg", label: "Twitch" },
  { match: /soundcloud/i, src: "/logos/social/soundcloud.svg", label: "SoundCloud" },
  { match: /(?:vk|vkontakte)/i, src: "/logos/social/vk.svg", label: "VK" },
  { match: /quora/i, src: "/logos/social/quora.svg", label: "Quora" },
  { match: /(?:kick|kick\.com)/i, src: "/logos/social/kick.svg", label: "Kick" },
  { match: /google/i, src: "/logos/social/google.svg", label: "Google" },
  { match: /apple\s?music/i, src: "/logos/social/applemusic.svg", label: "Apple Music" },
  { match: /deezer/i, src: "/logos/social/deezer.svg", label: "Deezer" },
  { match: /shazam/i, src: "/logos/social/shazam.svg", label: "Shazam" },
  { match: /dailymotion/i, src: "/logos/social/dailymotion.svg", label: "Dailymotion" },
  { match: /rumble/i, src: "/logos/social/rumble.svg", label: "Rumble" },
  { match: /steam/i, src: "/logos/social/steam.svg", label: "Steam" },
];
function serviceLogo(service: SocialService) {
  return socialLogoRules.find((rule) => rule.match.test(`${service.category} ${service.name}`));
}
function platformName(service: SocialService) {
  return serviceLogo(service)?.label || service.category.trim() || "Other";
}
const money = (minor = 0) => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN" }).format(minor / 100);
const statusLabel = (value: string) => value.replaceAll("_", " ");
const SERVICE_BATCH_SIZE = 12;
const ORDER_BATCH_SIZE = 8;
const DEFAULT_SOCIAL_QUANTITY = 1000;

function defaultSocialQuantity(service: SocialService) {
  return Math.min(Math.max(DEFAULT_SOCIAL_QUANTITY, service.min), service.max);
}

function OrderStatus({ value }: { value: string }) {
  const status = value.toLowerCase();
  const good = ["successful", "completed"].includes(status);
  const bad = ["failed", "refunded", "cancelled"].includes(status);
  return <span className={`ui-badge ${good ? "ui-badge-success" : bad ? "ui-badge-danger" : "ui-badge-warning"}`}><Clock3 size={11} />{statusLabel(status)}</span>;
}

function isCancellable(order: SocialOrder) {
  return ["processing", "pending", "in_progress"].includes(order.status.toLowerCase()) && Boolean(order.providerReference);
}

export function SocialBoostingWorkspace() {
  const [services, setServices] = useState<SocialService[]>([]);
  const [orders, setOrders] = useState<SocialOrder[]>([]);
  const [category, setCategory] = useState("all");
  const [query, setQuery] = useState("");
  const [visibleServiceCount, setVisibleServiceCount] = useState(SERVICE_BATCH_SIZE);
  const [visibleOrderCount, setVisibleOrderCount] = useState(ORDER_BATCH_SIZE);
  const [selected, setSelected] = useState<SocialService | null>(null);
  const [link, setLink] = useState("");
  const [quantity, setQuantity] = useState("");
  const [loading, setLoading] = useState(true);
  const [buying, setBuying] = useState(false);
  const [purchasesEnabled, setPurchasesEnabled] = useState(false);
  const [pricingConfigured, setPricingConfigured] = useState(false);
  const [refreshing, setRefreshing] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState<string | null>(null);
  const [ordersOpen, setOrdersOpen] = useState(false);

  const load = () => Promise.all([
    api<{ services: SocialService[]; purchasesEnabled: boolean; pricingConfigured: boolean }>("/api/social-boosting/catalog").then((data) => { setServices(data.services); setPurchasesEnabled(data.purchasesEnabled); setPricingConfigured(data.pricingConfigured); }),
    api<{ orders: SocialOrder[] }>("/api/social-boosting/orders").then((data) => setOrders(data.orders)),
  ]).catch((error) => toast.error(error instanceof Error ? error.message : "Unable to load Social Media Boosting")).finally(() => setLoading(false));
  useEffect(() => { void load(); }, []);

  const platforms = useMemo(() => {
    const counts = new Map<string, number>();
    services.forEach((service) => {
      const name = platformName(service);
      counts.set(name, (counts.get(name) || 0) + 1);
    });
    const preferred = ["Instagram", "TikTok", "YouTube", "Telegram", "Facebook", "X", "WhatsApp"];
    const names = [...counts.keys()].sort((a, b) => {
      const aIndex = preferred.indexOf(a);
      const bIndex = preferred.indexOf(b);
      if (aIndex !== -1 || bIndex !== -1) return (aIndex === -1 ? 999 : aIndex) - (bIndex === -1 ? 999 : bIndex);
      return a.localeCompare(b);
    });
    return [{ name: "all", count: services.length }, ...names.map((name) => ({ name, count: counts.get(name) || 0 }))];
  }, [services]);
  const filtered = useMemo(() => [...services].sort((a, b) => (a.priceMinor ?? Number.POSITIVE_INFINITY) - (b.priceMinor ?? Number.POSITIVE_INFINITY) || a.name.localeCompare(b.name))
    .filter((service) => category === "all" || platformName(service) === category)
    .filter((service) => `${service.name} ${service.category} ${service.type}`.toLowerCase().includes(query.trim().toLowerCase())), [services, category, query]);
  const visibleServices = filtered.slice(0, visibleServiceCount);
  const visibleOrders = orders.slice(0, visibleOrderCount);
  const selectedQuantity = Number(quantity);
  const quantityValid = Boolean(selected && Number.isInteger(selectedQuantity) && selectedQuantity >= selected.min && selectedQuantity <= selected.max);
  const estimatedMinor = selected && quantityValid && selected.priceMinor ? Math.ceil(selected.priceMinor * selectedQuantity / selected.min) : 0;

  function choose(service: SocialService) { setSelected(service); setQuantity(String(defaultSocialQuantity(service))); }
  function focusOrderDetails() {
    document.getElementById("social-order-details")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!selected || !quantityValid) return toast.error("Choose a service and enter a valid quantity.");
    if (!/^https:\/\/[^\s]+$/i.test(link)) return toast.error("Enter a valid HTTPS public social-media link.");
    setBuying(true);
    try {
      const result = await api<{ reference: string; status: string }>("/api/social-boosting/orders", { method: "POST", body: JSON.stringify({ serviceId: selected.id, link, quantity: selectedQuantity, idempotencyKey: crypto.randomUUID() }) });
      toast.success(`Order ${result.status}. Reference: ${result.reference}`); setLink(""); await load();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Unable to create Social Media Boosting order"); }
    finally { setBuying(false); }
  }
  async function refreshOrder(order: SocialOrder) {
    setRefreshing(order.reference);
    try { const result = await api<{ status: string; remains?: number }>(`/api/social-boosting/orders/${order.reference}`); setOrders((current) => current.map((item) => item.reference === order.reference ? { ...item, status: result.status, remains: result.remains } : item)); toast.success("Order status refreshed."); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Unable to refresh order status"); }
    finally { setRefreshing(null); }
  }
  function reorderOrder(order: SocialOrder) {
    const service = services.find((item) => item.name === order.serviceName && platformName(item) === order.category) || services.find((item) => item.name === order.serviceName);
    if (!service) return toast.error("This service is no longer available for reorder.");
    setCategory(platformName(service)); setVisibleServiceCount(SERVICE_BATCH_SIZE); setSelected(service); setLink(order.link); setQuantity(String(Math.min(Math.max(order.quantity, service.min), service.max))); focusOrderDetails();
  }
  async function cancelOrder(order: SocialOrder) {
    if (cancelling) return;
    setCancelling(order.reference);
    try { await api(`/api/social-boosting/orders/${order.reference}/cancel`, { method: "POST" }); setOrders((current) => current.map((item) => item.reference === order.reference ? { ...item, status: "cancelling" } : item)); toast.success("Cancellation requested."); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Unable to cancel this order"); }
    finally { setCancelling(null); }
  }

  return <>
    <header className="workspace-heading"><div><p className="ui-eyebrow">Growth services</p><h1>Social Media Boosting</h1><p>Choose a supported promotion service, provide a public link, and track delivery securely.</p></div><Link href="/dashboard/transactions" className="ui-button-secondary"><History size={15} /> Transaction history</Link></header>
    <section className="social-boosting-hero"><div><p className="ui-eyebrow text-[#9edcff]">Really Simple Social marketplace</p><h2>Grow public content without sharing a password.</h2><p>Only public links are accepted. Never enter a social-media password, cookie, token, or private account credential.</p></div><div className="social-boosting-hero-badge"><ThumbsUp size={22} /><b>{services.length.toLocaleString()}</b><small>live services</small></div></section>
    {!pricingConfigured && <div className="compliance-note mt-5"><ShieldCheck size={18} /><div><b>Catalogue available for review</b><p>Prices are waiting for the USD-to-NGN conversion setting. Purchases remain disabled until pricing is configured.</p></div></div>}
    <button type="button" className="social-orders-launcher mt-5" onClick={() => setOrdersOpen(true)}><span><History size={18} /></span><div><small>Boosting order history</small><b>Manage your orders</b><em>{orders.length ? `${orders.length} order${orders.length === 1 ? "" : "s"}` : "No orders yet"}</em></div><ArrowRight size={17} /></button>
    {ordersOpen && <div className="modal-layer social-orders-layer" role="dialog" aria-modal="true" aria-labelledby="social-orders-title"><button type="button" className="modal-backdrop" onClick={() => setOrdersOpen(false)} aria-label="Close boosting order history" /><section className="ui-card social-orders-panel social-orders-dialog overflow-hidden"><div className="table-toolbar"><div><p className="ui-eyebrow">Boosting order history</p><h2 id="social-orders-title">Manage your orders</h2><p className="social-catalogue-hint">Refresh status, reorder a previous boost, or request cancellation while it is still processing.</p></div><div className="social-orders-dialog-actions"><button type="button" onClick={() => { setLoading(true); void load(); }} className="table-filter" aria-label="Refresh boosting order history"><RefreshCcw size={15} /></button><button type="button" onClick={() => setOrdersOpen(false)} className="table-filter" aria-label="Close boosting order history"><X size={16} /></button></div></div>
      {orders.length ? <>
        <div className="social-orders-desktop overflow-x-auto"><table className="premium-table"><thead><tr><th>Reference</th><th>Service</th><th>Quantity</th><th>Status</th><th>Amount</th><th>Actions</th></tr></thead><tbody>{visibleOrders.map((order) => <tr key={order.reference}><td className="font-mono text-[10px]">{order.reference}</td><td><b>{order.serviceName}</b><small className="block text-[10px] text-[var(--muted)]">{order.category}</small></td><td>{order.quantity.toLocaleString()}{order.remains !== null && order.remains !== undefined ? <small className="block text-[10px] text-[var(--muted)]">{order.remains.toLocaleString()} remaining</small> : null}</td><td><OrderStatus value={order.status} /></td><td>{money(order.retailPriceMinor)}</td><td><div className="social-order-actions"><button type="button" onClick={() => void refreshOrder(order)} disabled={refreshing === order.reference} className="ui-button-secondary">{refreshing === order.reference ? <LoaderCircle className="animate-spin" size={14} /> : <RefreshCcw size={14} />} Refresh</button><button type="button" onClick={() => reorderOrder(order)} className="ui-button-secondary">Reorder</button>{isCancellable(order) && <button type="button" onClick={() => void cancelOrder(order)} disabled={cancelling === order.reference} className="ui-button-danger">{cancelling === order.reference ? <LoaderCircle className="animate-spin" size={14} /> : "Cancel"}</button>}</div></td></tr>)}</tbody></table></div>
        <div className="social-orders-mobile">{visibleOrders.map((order) => <article className="social-order-card" key={order.reference}>
          <div className="social-order-card-head"><div><small>{order.reference}</small><b>{order.serviceName}</b></div><OrderStatus value={order.status} /></div>
          <p className="social-order-platform">{order.category}</p>
          <div className="social-order-card-meta"><span>Quantity <b>{order.quantity.toLocaleString()}</b>{order.remains !== null && order.remains !== undefined && <small>{order.remains.toLocaleString()} remaining</small>}</span><span>Amount <b>{money(order.retailPriceMinor)}</b></span></div>
          <div className="social-order-actions"><button type="button" onClick={() => void refreshOrder(order)} disabled={refreshing === order.reference} className="ui-button-secondary">{refreshing === order.reference ? <LoaderCircle className="animate-spin" size={14} /> : <RefreshCcw size={14} />} Refresh</button><button type="button" onClick={() => reorderOrder(order)} className="ui-button-secondary">Reorder</button>{isCancellable(order) && <button type="button" onClick={() => void cancelOrder(order)} disabled={cancelling === order.reference} className="ui-button-danger">{cancelling === order.reference ? <LoaderCircle className="animate-spin" size={14} /> : "Cancel"}</button>}</div>
        </article>)}</div>
        {orders.length > visibleOrderCount && <button type="button" className="social-load-more" onClick={() => setVisibleOrderCount((count) => count + ORDER_BATCH_SIZE)}>Show older orders <span>{orders.length - visibleOrderCount} left</span></button>}
      </> : <div className="p-6"><div className="ui-empty"><ExternalLink size={21} /><h3 className="mt-3 text-sm font-black">No boosting orders yet</h3><p className="mt-2 text-xs text-[var(--muted)]">Your orders will appear here with refresh, reorder, and cancellation controls.</p></div></div>}
    </section></div>}
    <div className="social-boosting-layout mt-5">
      <section className="ui-card social-catalogue-panel p-5 sm:p-6">
        <div className="table-toolbar social-boosting-toolbar">
          <div><p className="ui-eyebrow">Live catalogue</p><h2>Find a boost</h2><p className="social-catalogue-hint">Choose a platform, then select the service that fits your post.</p></div>
          <label className="table-search social-catalogue-search"><Search size={15} /><input aria-label="Search boosting services" value={query} onChange={(event) => { setQuery(event.target.value); setVisibleServiceCount(SERVICE_BATCH_SIZE); }} placeholder="Search platform or service" />{query && <button type="button" onClick={() => { setQuery(""); setVisibleServiceCount(SERVICE_BATCH_SIZE); }} aria-label="Clear search"><X size={14} /></button>}</label>
        </div>
        <div className="social-platform-filters" aria-label="Filter services by platform">
          {platforms.map((item) => {
            const logo = socialLogoRules.find((rule) => rule.label === item.name);
            return <button type="button" key={item.name} onClick={() => { setCategory(item.name); setVisibleServiceCount(SERVICE_BATCH_SIZE); }} className={category === item.name ? "is-selected" : ""} aria-pressed={category === item.name}>
              {item.name === "all" ? <span className="social-platform-all-icon"><ThumbsUp size={15} /></span> : <span className="social-platform-icon">{logo ? <Image src={logo.src} alt="" aria-hidden="true" width={21} height={21} /> : <b>{item.name.slice(0, 2).toUpperCase()}</b>}</span>}
              <span>{item.name === "all" ? "All platforms" : item.name}</span><small>{item.count}</small>
            </button>;
          })}
        </div>
        <div className="social-catalogue-results"><span>{loading ? "Loading catalogue…" : `Showing ${Math.min(visibleServiceCount, filtered.length)} of ${filtered.length.toLocaleString()} services`}</span>{(category !== "all" || query) && <button type="button" onClick={() => { setCategory("all"); setQuery(""); setVisibleServiceCount(SERVICE_BATCH_SIZE); }}>Clear filters</button>}</div>
        {loading ? <div className="service-skeleton-grid">{[1, 2, 3, 4].map((item) => <div key={item} />)}</div> : filtered.length ? <>
          <div className="social-service-grid">{visibleServices.map((service) => {
            const logo = serviceLogo(service);
            return <div className="social-service-option" key={service.id}>
              <button type="button" onClick={() => choose(service)} className={`social-service-card ${selected?.id === service.id ? "is-selected" : ""}`} aria-pressed={selected?.id === service.id}>
                <span className={`social-service-logo ${logo ? "" : "is-fallback"}`}>{logo ? <Image src={logo.src} alt="" aria-hidden="true" width={23} height={23} /> : <b aria-hidden="true">{service.category.slice(0, 2).toUpperCase()}</b>}</span>
                <div><small>{platformName(service)} · {service.type}</small><b>{service.name}</b><p>From {service.priceMinor ? money(service.priceMinor) : "provider price"} · min {service.min.toLocaleString()}</p></div>
                {selected?.id === service.id && <Check size={15} />}
              </button>
              {selected?.id === service.id && <button type="button" className="social-mobile-continue" onClick={focusOrderDetails}>Continue with this service <ArrowRight size={15} /></button>}
            </div>;
          })}</div>
          {visibleServices.length < filtered.length && <button type="button" className="social-load-more" onClick={() => setVisibleServiceCount((count) => count + SERVICE_BATCH_SIZE)}>Show more services <span>{filtered.length - visibleServices.length} left</span></button>}
        </> : <div className="ui-empty"><b>No matching services</b><p>Try another platform or search term.</p>{(category !== "all" || query) && <button type="button" className="ui-button-secondary mt-3" onClick={() => { setCategory("all"); setQuery(""); setVisibleServiceCount(SERVICE_BATCH_SIZE); }}>Show all services</button>}</div>}
      </section>
      <form id="social-order-details" onSubmit={submit} className="ui-card p-5 sm:p-6">
        <div className="workspace-card-title"><span>02</span><div><h2>Order details</h2><p>Review the selected service before wallet payment.</p></div></div>
        {selected ? <><div className="social-selected-service"><div><small>Selected service</small><b>{selected.name}</b><span>{selected.category} · {selected.refill ? "refill eligible" : "standard delivery"}</span></div><button type="button" onClick={() => setSelected(null)} aria-label="Clear selected service"><X size={15} /></button></div>
          <label className="ui-label mt-5">Public post or profile link<input required className="ui-input" type="url" value={link} onChange={(event) => setLink(event.target.value)} placeholder="https://…" /></label>
          <label className="ui-label mt-4">Quantity<input required className="ui-input" type="number" min={selected.min} max={selected.max} value={quantity} onChange={(event) => setQuantity(event.target.value)} /><small className="field-hint">Allowed range: {selected.min.toLocaleString()}–{selected.max.toLocaleString()}</small></label>
          <div className="purchase-summary-lines mt-5"><p><span>Platform</span><b>{platformName(selected)}</b></p><p><span>Estimated total</span><b>{estimatedMinor ? money(estimatedMinor) : "—"}</b></p></div>
          <button disabled={!purchasesEnabled || buying || !quantityValid} className="ui-button-primary mt-6 w-full disabled:cursor-not-allowed disabled:opacity-45">{buying ? <LoaderCircle className="animate-spin" size={16} /> : <ArrowRight size={16} />}{purchasesEnabled ? "Review secure purchase" : "Purchases temporarily disabled"}</button>
        </> : <div className="social-order-empty"><Link2 size={24} /><h3>Select a service</h3><p>Choose a live service from the catalogue to enter your public link and quantity.</p></div>}
        <div className="purchase-safety mt-5"><ShieldCheck size={16} /><p>Wallet funds are reserved atomically. Confirmed failed orders are refunded; provider status is rechecked before settlement.</p></div>
      </form>
    </div>

  </>;
}
