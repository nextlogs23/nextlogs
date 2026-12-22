"use client";

import Image from "next/image";
import Link from "next/link";
import { FormEvent, ReactNode, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  BadgeCheck,
  Bell,
  Bolt,
  Building2,
  Check,
  ChevronRight,
  ClipboardList,
  CircleAlert,
  Clock3,
  Copy,
  Filter,
  FileCheck2,
  Globe2,
  Headphones,
  History,
  Inbox,
  KeyRound,
  LifeBuoy,
  LoaderCircle,
  Mail,
  MessageSquareText,
  PhoneCall,
  Plus,
  ReceiptText,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Smartphone,
  Store,
  Tv,
  UploadCloud,
  UserRound,
  Video,
  WalletCards,
  Wifi,
  X,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { auth } from "@/lib/firebase/client";
import { telnyxCountries } from "@/lib/telnyx-countries";
import { VtuWorkspace as VtuServiceWorkspace } from "./vtu-workspace";

type Transaction = { id: string; reference?: string; serviceType?: string; amountMinor?: number; retailPriceMinor?: number; status?: string; providerReference?: string; createdAt?: string | { seconds?: number } };
type SmsService = { id: string; name: string; priceMinor?: number; costMinor?: number };
type DataPlan = { id: string; name: string; validity?: string; providerCostMinor: number; priceMinor: number; costMinor?: number };
type ElectricityProvider = { id: string; name: string };

const money = (minor = 0) => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN" }).format(minor / 100);
const networks = [
  { id: "mtn", name: "MTN", logo: "/logos/mtn.png" }, { id: "airtel", name: "Airtel", logo: "/logos/airtel.png" },
  { id: "glo", name: "Glo", logo: "/logos/glo.png" }, { id: "9mobile", name: "9mobile", logo: "/logos/9mobile.png" },
] as const;
const countries = telnyxCountries;
const discos = ["ikeja-electric", "eko-electric", "abuja-electric", "ibadan-electric", "enugu-electric", "portharcourt-electric", "kano-electric"];

function PageHeader({ eyebrow, title, copy, action }: { eyebrow: string; title: string; copy: string; action?: ReactNode }) {
  return <header className="workspace-heading"><div><p className="ui-eyebrow">{eyebrow}</p><h1>{title}</h1><p>{copy}</p></div>{action}</header>;
}

function StepRail({ current }: { current: number }) {
  const labels = ["Country", "Number", "Pricing", "Purchase", "Messages"];
  return <div className="step-rail">{labels.map((label, index) => <div key={label} className={`step-item ${index + 1 <= current ? "is-active" : ""}`}><span>{index + 1 < current ? <Check size={13} /> : index + 1}</span><b>{label}</b></div>)}</div>;
}

function EmptyState({ icon: Icon, title, copy, action }: { icon: typeof Inbox; title: string; copy: string; action?: ReactNode }) {
  return <div className="ui-empty"><span className="ui-empty-icon"><Icon size={22} /></span><h3 className="mt-4 text-sm font-black">{title}</h3><p className="mt-2 max-w-sm text-xs leading-5 text-[var(--muted)]">{copy}</p>{action && <div className="mt-5">{action}</div>}</div>;
}

const rentalBrandLogos = [
  { pattern: /facebook|meta/i, name: "Facebook", src: "https://cdn.simpleicons.org/facebook/1877F2" },
  { pattern: /whatsapp/i, name: "WhatsApp", src: "https://cdn.simpleicons.org/whatsapp/25D366" },
  { pattern: /wechat|weixin/i, name: "WeChat", src: "https://cdn.simpleicons.org/wechat/07C160" },
  { pattern: /telegram/i, name: "Telegram", src: "/logos/telegram.png" },
  { pattern: /instagram/i, name: "Instagram", src: "/logos/instagram.png" },
  { pattern: /tiktok/i, name: "TikTok", src: "/logos/tiktok.png" },
  { pattern: /google|gmail|youtube/i, name: "Google", src: "/logos/google.png" },
  { pattern: /discord/i, name: "Discord", src: "https://cdn.simpleicons.org/discord/5865F2" },
  { pattern: /twitter|\bx\b/i, name: "X", src: "https://cdn.simpleicons.org/x/111827" },
  { pattern: /microsoft|outlook|hotmail/i, name: "Microsoft", src: "https://cdn.simpleicons.org/microsoft/5E5E5E" },
  { pattern: /linkedin/i, name: "LinkedIn", src: "https://cdn.simpleicons.org/linkedin/0A66C2" },
  { pattern: /snapchat/i, name: "Snapchat", src: "https://cdn.simpleicons.org/snapchat/FFFC00" },
  { pattern: /viber/i, name: "Viber", src: "https://cdn.simpleicons.org/viber/7360F2" },
  { pattern: /\bline\b/i, name: "LINE", src: "https://cdn.simpleicons.org/line/00C300" },
  { pattern: /signal/i, name: "Signal", src: "https://cdn.simpleicons.org/signal/3A76F0" },
] as const;


function RentalBrandLogo({ serviceName }: { serviceName: string }) {
  const brand = rentalBrandLogos.find((item) => item.pattern.test(serviceName));
  return <span className={`rental-brand-logo${brand ? "" : " is-fallback"}`}>
    {brand ? <Image src={brand.src} width={28} height={28} alt={`${brand.name} logo`} unoptimized /> : <MessageSquareText size={20} aria-label="Messaging service" />}
  </span>;
}

function Status({ value = "pending" }: { value?: string }) {
  const status = value.toLowerCase();
  const cls = status === "successful" || status === "received" || status === "completed" || status === "refunded" ? "ui-badge-success" : status === "failed" || status === "cancelled" || status === "expired" ? "ui-badge-danger" : "ui-badge-warning";
  return <span className={`ui-badge ${cls}`}>{status === "successful" || status === "received" ? <BadgeCheck size={11} /> : status === "failed" ? <CircleAlert size={11} /> : <Clock3 size={11} />}{status.replaceAll("_", " ")}</span>;
}

function TransactionsTable({ kind, refreshKey = 0 }: { kind?: string; refreshKey?: number }) {
  const [rows, setRows] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  useEffect(() => { api<{ transactions: Transaction[] }>("/api/transactions").then(data => setRows(data.transactions)).catch(() => {}).finally(() => setLoading(false)); }, [refreshKey]);
  const filtered = rows.filter(row => !kind || kind === "all" || row.serviceType === kind).filter(row => `${row.reference || ""} ${row.serviceType || ""}`.toLowerCase().includes(query.toLowerCase()));
  return <section className="ui-card overflow-hidden"><div className="table-toolbar"><div><p className="ui-eyebrow">Ledger</p><h2>{kind && kind !== "all" ? `${kind} history` : "Transaction history"}</h2></div><div className="flex gap-2"><label className="table-search"><Search size={14} /><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search reference" /></label><button className="table-filter" aria-label="Filter transactions"><Filter size={15} /></button></div></div>{loading ? <div className="space-y-3 p-6">{[1, 2, 3].map(item => <div key={item} className="h-14 animate-pulse rounded-xl bg-[var(--surface-soft)]" />)}</div> : filtered.length ? <div className="overflow-x-auto"><table className="premium-table"><thead><tr><th>Reference</th><th>Service</th><th>Amount</th><th>Status</th><th>Provider reference</th></tr></thead><tbody>{filtered.map(row => <tr key={row.id}><td className="font-mono text-[10px]">{row.reference || row.id}</td><td className="font-extrabold capitalize">{row.serviceType?.replaceAll("_", " ") || "Wallet"}</td><td>{money(row.retailPriceMinor ?? row.amountMinor)}</td><td><Status value={row.status} /></td><td className="text-[var(--muted)]">{row.providerReference || "—"}</td></tr>)}</tbody></table></div> : <EmptyState icon={ReceiptText} title="No transactions found" copy="Real wallet and service transactions will appear here after they are created." />}</section>;
}

function NetworkPicker({ value, onChange }: { value: string; onChange: (network: string) => void }) {
  return <div className="network-grid">{networks.map(network => <button type="button" key={network.id} onClick={() => onChange(network.id)} className={`network-card ${value === network.id ? "is-selected" : ""}`}><span><Image src={network.logo} alt={`${network.name} logo`} width={44} height={44} /></span><b>{network.name}</b>{value === network.id && <Check size={14} />}</button>)}</div>;
}

function ConfirmModal({ title, children, busy, onClose, onConfirm }: { title: string; children: ReactNode; busy: boolean; onClose: () => void; onConfirm: () => void }) {
  return <div className="modal-layer"><button className="modal-backdrop" onClick={onClose} aria-label="Close confirmation" /><div className="modal-card"><div className="flex items-center justify-between"><div><p className="ui-eyebrow">Confirm purchase</p><h2 className="mt-2 text-xl font-black">{title}</h2></div><button onClick={onClose} className="table-filter"><X size={16} /></button></div><div className="modal-summary">{children}</div><div className="mt-5 grid grid-cols-2 gap-3"><button onClick={onClose} className="ui-button-secondary">Go back</button><button onClick={onConfirm} disabled={busy} className="ui-button-primary disabled:opacity-60">{busy ? <LoaderCircle className="animate-spin" size={16} /> : <ShieldCheck size={16} />} Confirm securely</button></div></div></div>;
}

function LegacySmsWorkspace() {
  const [search, setSearch] = useState(""); const [country, setCountry] = useState("US"); const [services, setServices] = useState<SmsService[]>([]); const [selected, setSelected] = useState<SmsService | null>(null); const [loading, setLoading] = useState(false); const [serviceModalOpen, setServiceModalOpen] = useState(false); const [buying, setBuying] = useState(false); const [order, setOrder] = useState<{ reference: string; number: string; status: string; expiresAt: string } | null>(null); const [messages, setMessages] = useState<Array<{ receivedAt: string; text: string }>>([]);
  const visibleCountries = countries.filter(item => item.name.toLowerCase().includes(search.toLowerCase()) || item.code.toLowerCase().includes(search.toLowerCase()));
  async function loadServices(code: string) { setCountry(code); setSelected(null); setServices([]); setServiceModalOpen(true); setLoading(true); try { const data = await api<{ services: SmsService[] }>(`/api/sms/services?country=${code}`); setServices(data.services); if (!data.services.length) toast.error("No supported services are currently available for this country."); } catch (error) { setServices([]); toast.error(error instanceof Error ? error.message : "Unable to load live services"); } finally { setLoading(false); } }
  function chooseService(service: SmsService) { setSelected(service); setServiceModalOpen(false); }
  async function purchase() { if (!selected) return; const price = selected.priceMinor ?? selected.costMinor; if (!price) { toast.error("Retail pricing is not configured for this service."); return; } setBuying(true); try { const result = await api<{ reference: string; number: string; status: string; expiresAt: string }>("/api/sms/orders", { method: "POST", body: JSON.stringify({ country, service: selected.id, priceMinor: price }) }); setOrder(result); toast.success("Number assigned successfully."); } catch (error) { toast.error(error instanceof Error ? error.message : "Unable to purchase number"); } finally { setBuying(false); } }
  async function refreshOrder() { if (!order) return; try { const data = await api<{ status: string; messages: Array<{ receivedAt: string; text: string }> }>(`/api/sms/orders/${order.reference}`); setOrder({ ...order, status: data.status }); setMessages(data.messages); } catch (error) { toast.error(error instanceof Error ? error.message : "Unable to refresh messages"); } }
  const step = order ? 5 : selected ? 4 : services.length ? 3 : country ? 2 : 1;
  return <>
    <PageHeader eyebrow="Verification marketplace" title="SMS verification" copy="Choose a provider-supported destination and follow every stage of your rental in one clear flow." action={<Link href="/dashboard/transactions" className="ui-button-secondary"><History size={15} /> Rental history</Link>} />
    <StepRail current={step} />
    <div className="mt-5 grid items-start gap-5 xl:grid-cols-[1.15fr_.85fr]">
      <section className="ui-card p-5 sm:p-6"><div className="workspace-card-title"><span>01</span><div><h2>Select country</h2><p>Choose a destination to view its live verification services.</p></div></div><label className="country-search"><Search size={15} /><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search country" /></label><div className="country-grid">{visibleCountries.map(item => <button type="button" key={item.code} onClick={() => void loadServices(item.code)} className={country === item.code ? "is-selected" : ""}><span>{item.flag}</span><div><b>{item.name}</b><small>{item.dial}</small></div>{country === item.code && <Check size={14} />}</button>)}</div><div className="sms-service-next-step"><MessageSquareText size={16} /><span>After choosing a country, available services will open here for selection.</span></div></section>
      <aside className="space-y-5"><section className="verification-summary"><div className="flex items-center justify-between"><p className="ui-eyebrow text-[#ffb6c8]">Rental summary</p><Status value={order?.status || (selected ? "ready" : "pending")} /></div>{order ? <><div className="assigned-number"><small>Assigned number</small><div><b>{order.number}</b><button onClick={() => navigator.clipboard.writeText(order.number)}><Copy size={15} /></button></div><p>Reference: {order.reference}</p></div><button onClick={refreshOrder} className="verification-refresh"><LoaderCircle size={15} /> Refresh inbox</button><div className="sms-inbox">{messages.length ? messages.map((message, index) => <div key={`${message.receivedAt}-${index}`}><span><Inbox size={15} /></span><div><b>{message.text}</b><small>{message.receivedAt}</small></div></div>) : <EmptyState icon={Inbox} title="Waiting for SMS" copy="Real provider messages will appear here when received." />}</div></> : <><div className="summary-placeholder"><Smartphone size={26} /><h3>No number selected</h3><p>Select a country and service to review the live price before purchasing.</p></div><div className="summary-lines"><p><span>Country</span><b>{countries.find(item => item.code === country)?.name || "—"}</b></p><p><span>Service</span><b>{selected?.name || "—"}</b></p><p><span>Total</span><b>{selected?.priceMinor || selected?.costMinor ? money(selected.priceMinor ?? selected.costMinor) : "—"}</b></p></div><button disabled={!selected || buying} onClick={purchase} className="ui-button-primary mt-5 w-full disabled:cursor-not-allowed disabled:opacity-45">{buying ? <LoaderCircle className="animate-spin" size={16} /> : <KeyRound size={16} />} Purchase number</button></>}</section><div className="compliance-note"><ShieldCheck size={18} /><div><b>Permitted use only</b><p>Automated account creation, verification bypass, and unsupported services are prohibited.</p></div></div></aside>
    </div>
    {serviceModalOpen && <div className="modal-layer sms-service-modal-layer" role="dialog" aria-modal="true" aria-labelledby="sms-service-modal-title"><button className="modal-backdrop" onClick={() => setServiceModalOpen(false)} aria-label="Close service selection" /><div className="modal-card sms-service-modal"><div className="sms-service-modal-head"><div><p className="ui-eyebrow">Step 02 · {countries.find(item => item.code === country)?.name || "Country"}</p><h2 id="sms-service-modal-title">Select a service</h2><p>Choose from the live services available for this destination.</p></div><button type="button" onClick={() => setServiceModalOpen(false)} className="table-filter" aria-label="Close service selection"><X size={16} /></button></div>{loading ? <div className="sms-service-modal-loading"><LoaderCircle className="animate-spin" size={24} /><b>Loading available services…</b><span>Checking live provider availability and pricing.</span></div> : services.length ? <div className="sms-service-modal-grid">{services.map(service => <button type="button" key={service.id} onClick={() => chooseService(service)} className={selected?.id === service.id ? "is-selected" : ""}><span><MessageSquareText size={18} /></span><div><b>{service.name}</b><small>{service.priceMinor || service.costMinor ? money(service.priceMinor ?? service.costMinor) : "Price unavailable"}</small></div>{selected?.id === service.id && <Check size={14} />}</button>)}</div> : <EmptyState icon={Globe2} title="No services available" copy="Try another country. Only live provider-supported services are shown." />}</div></div>}
  </>;
}

type TelnyxNumberOffer = { id: string; phoneNumber: string; countryCode: string; phoneNumberType: string; features: string[]; retailPriceMinor: number; expiresAt: string };
type TelnyxOrder = { id?: string; reference: string; phoneNumber: string; countryCode?: string; status: string; retailPriceMinor?: number; providerReference?: string | null; createdAt?: string | null };
type InboundMessage = { id?: string; from?: string; text: string; receivedAt: string };

function extractVerificationCode(text: string) {
  const match = text.match(/(?:^|\D)(\d{4,8})(?=\D|$)/);
  return match?.[1] || null;
}

function readableActivityDate(value?: string | null) {
  if (!value) return "Not provided";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" });
}

function TelnyxWorkspace() {
  const [countrySearch, setCountrySearch] = useState("");
  const [country, setCountry] = useState("US");
  const [offers, setOffers] = useState<TelnyxNumberOffer[]>([]);
  const [selected, setSelected] = useState<TelnyxNumberOffer | null>(null);
  const [orders, setOrders] = useState<TelnyxOrder[]>([]);
  const [activeOrder, setActiveOrder] = useState<TelnyxOrder | null>(null);
  const [messages, setMessages] = useState<InboundMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [buying, setBuying] = useState(false);
  const [unavailableCountries, setUnavailableCountries] = useState<string[]>([]);
  const [lastEmptyCountry, setLastEmptyCountry] = useState<string | null>(null);
  const visibleCountries = countries.filter((item) => !unavailableCountries.includes(item.code) && (item.name.toLowerCase().includes(countrySearch.toLowerCase()) || item.code.toLowerCase().includes(countrySearch.toLowerCase())));

  useEffect(() => { api<{ orders: TelnyxOrder[] }>("/api/sms/orders").then((data) => setOrders(data.orders)).catch(() => {}); }, []);

  async function searchNumbers(code = country) {
    setCountry(code); setSelected(null); setOffers([]); setLoading(true);
    try {
      const data = await api<{ numbers: TelnyxNumberOffer[] }>(`/api/sms/numbers?country=${code}&limit=20`);
      setOffers(data.numbers);
      if (!data.numbers.length) {
        setLastEmptyCountry(code);
        setUnavailableCountries((current) => current.includes(code) ? current : [...current, code]);
        toast.info("This country has no live SMS inventory and was removed from the list.");
      } else {
        setLastEmptyCountry(null);
        setUnavailableCountries((current) => current.filter((item) => item !== code));
      }
    } catch (error) { toast.error(error instanceof Error ? error.message : "Unable to search available numbers"); }
    finally { setLoading(false); }
  }

  async function purchase() {
    if (!selected) return; setBuying(true);
    try {
      const result = await api<TelnyxOrder & { number: string }>("/api/sms/orders", { method: "POST", body: JSON.stringify({ offerId: selected.id, idempotencyKey: crypto.randomUUID() }) });
      const next = { ...result, phoneNumber: result.number, countryCode: country, retailPriceMinor: selected.retailPriceMinor };
      setActiveOrder(next); setOrders((current) => [next, ...current.filter((item) => item.reference !== next.reference)]); setSelected(null);
      toast.success(result.status === "active" ? "Number purchased and assigned." : "Your number order has been submitted.");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Unable to purchase number"); }
    finally { setBuying(false); }
  }

  async function openOrder(order: TelnyxOrder) {
    setActiveOrder(order);
    try {
      const data = await api<{ reference: string; number: string; status: string; messages: InboundMessage[] }>(`/api/sms/orders/${order.reference}`);
      setActiveOrder({ ...order, phoneNumber: data.number, status: data.status }); setMessages(data.messages);
      setOrders((current) => current.map((item) => item.reference === order.reference ? { ...item, status: data.status } : item));
    } catch (error) { toast.error(error instanceof Error ? error.message : "Unable to refresh this number"); }
  }

  const step = activeOrder ? 5 : selected ? 4 : offers.length ? 3 : 1;
  return <>
    <PageHeader eyebrow="SMS verification" title="Choose your virtual number" copy="Browse available SMS-capable numbers, review the price, and manage messages securely from your account." action={<Link href="/dashboard/transactions" className="ui-button-secondary"><History size={15} /> Purchase history</Link>} />
    <StepRail current={step} />
    <div className="mt-5 grid items-start gap-5 xl:grid-cols-[1.15fr_.85fr]">
      <section className="ui-card p-5 sm:p-6">
        <div className="workspace-card-title"><span>01</span><div><h2>Choose a country</h2><p>Search {countries.length} supported destinations. Only live SMS-capable inventory is shown.</p></div></div>
        <label className="country-search"><Search size={15} /><input value={countrySearch} onChange={(event) => setCountrySearch(event.target.value)} placeholder="Search country" /></label>
        <div className="country-grid country-list-scroll">{visibleCountries.map((item) => <button type="button" key={item.code} onClick={() => searchNumbers(item.code)} className={country === item.code ? "is-selected" : ""}><span>{item.flag}</span><div><b>{item.name}</b><small>ISO {item.code}</small></div>{country === item.code && <Check size={14} />}</button>)}</div>
        <div className="workspace-divider" />
        <div className="workspace-card-title"><span>02</span><div><h2>Select an exact number</h2><p>Results and prices expire after ten minutes.</p></div></div>
        {loading ? <div className="service-skeleton-grid">{[1, 2, 3, 4].map((item) => <div key={item} />)}</div> : offers.length ? <div className="sms-service-grid">{offers.map((offer) => <button type="button" key={offer.id} onClick={() => { setSelected(offer); setActiveOrder(null); }} className={selected?.id === offer.id ? "is-selected" : ""}><span><PhoneCall size={18} /></span><div><b>{offer.phoneNumber}</b><small>{money(offer.retailPriceMinor)} · SMS capable</small></div>{selected?.id === offer.id && <Check size={14} />}</button>)}</div> : lastEmptyCountry === country ? <EmptyState icon={Globe2} title="No live inventory for this country" copy={`Our number provider currently has no SMS-capable numbers in ${countries.find((item) => item.code === country)?.name || country}. Choose another country or check again later.`} action={<button type="button" onClick={() => searchNumbers()} className="ui-button-secondary"><Search size={15} /> Check again</button>} /> : <EmptyState icon={Globe2} title="Search available numbers" copy="Select a country above to see currently available SMS-capable numbers. Availability is always checked live." action={<button type="button" onClick={() => searchNumbers()} className="ui-button-secondary"><Search size={15} /> Search {countries.find((item) => item.code === country)?.name}</button>} />}
      </section>
      <aside className="space-y-5">
        <section className="verification-summary">
          <div className="flex items-center justify-between"><p className="ui-eyebrow text-[#ffb6c8]">Number preview</p><Status value={activeOrder?.status || (selected ? "ready" : "pending")} /></div>
          {activeOrder ? <><div className="assigned-number"><small>Assigned number</small><div><b>{activeOrder.phoneNumber}</b><button onClick={() => navigator.clipboard.writeText(activeOrder.phoneNumber)} aria-label="Copy number"><Copy size={15} /></button></div><p>Reference: {activeOrder.reference}</p></div><button onClick={() => openOrder(activeOrder)} className="verification-refresh"><LoaderCircle size={15} /> Refresh status and inbox</button><div className="sms-inbox">{messages.length ? messages.map((message) => <div key={message.id || `${message.receivedAt}-${message.text}`}><span><Inbox size={15} /></span><div><b>{message.text}</b><small>{message.from || "Unknown sender"} · {new Date(message.receivedAt).toLocaleString()}</small></div></div>) : <EmptyState icon={Inbox} title="No messages received" copy="Your genuine inbound messages will appear here as soon as they arrive." />}</div></> : <><div className="summary-placeholder"><Smartphone size={26} /><h3>{selected ? selected.phoneNumber : "No number selected"}</h3><p>{selected ? "Review the server-calculated retail price before purchasing." : "Search a country and select an exact available number."}</p></div><div className="summary-lines"><p><span>Country</span><b>{countries.find((item) => item.code === country)?.name || "—"}</b></p><p><span>Number</span><b>{selected?.phoneNumber || "—"}</b></p><p><span>Total</span><b>{selected ? money(selected.retailPriceMinor) : "—"}</b></p></div><button disabled={!selected || buying} onClick={purchase} className="ui-button-primary mt-5 w-full disabled:cursor-not-allowed disabled:opacity-45">{buying ? <LoaderCircle className="animate-spin" size={16} /> : <KeyRound size={16} />} Purchase selected number</button></>}
        </section>
        <div className="compliance-note"><ShieldCheck size={18} /><div><b>Permitted use only</b><p>Use numbers only for lawful, provider-approved messaging. Verification bypass and automated account creation are prohibited.</p></div></div>
      </aside>
    </div>
    <section className="ui-card mt-5 overflow-hidden"><div className="table-toolbar"><div><p className="ui-eyebrow">My numbers</p><h2>Purchased-number management</h2></div><button type="button" onClick={() => api<{ orders: TelnyxOrder[] }>("/api/sms/orders").then((data) => setOrders(data.orders)).catch((error) => toast.error(error.message))} className="table-filter" aria-label="Refresh purchased numbers"><LoaderCircle size={15} /></button></div>{orders.length ? <div className="overflow-x-auto"><table className="premium-table"><thead><tr><th>Number</th><th>Country</th><th>Status</th><th>Price</th><th>Action</th></tr></thead><tbody>{orders.map((item) => <tr key={item.reference}><td className="font-extrabold">{item.phoneNumber}</td><td>{item.countryCode || "—"}</td><td><Status value={item.status} /></td><td>{money(item.retailPriceMinor)}</td><td><button type="button" onClick={() => openOrder(item)} className="ui-button-secondary">Open inbox <ChevronRight size={14} /></button></td></tr>)}</tbody></table></div> : <EmptyState icon={Smartphone} title="No purchased numbers" copy="Numbers successfully submitted from this marketplace will appear here." />}</section>
  </>;
}

type SmsPoolCountry = { id: string; name: string; shortName: string; countryCode?: string | null; region: string };
type SmsPoolService = { id: string; name: string };
type SmsPoolOffer = { id: string; poolId: number; poolName: string; stock: number; retailPriceMinor: number; expiresAt: string };
type SmsPoolRentalOffer = { id: string; rentalId: string; name: string; region: string; days: number; refundable: boolean; refundWithinHours: number; retailPriceMinor: number; expiresAt: string };
type SmsPoolOrder = { id?: string; reference: string; phoneNumber?: string | null; countryName?: string | null; serviceName?: string | null; name?: string; days?: number; status: string; refundStatus?: string | null; retailPriceMinor?: number; expiresAt?: string | null; createdAt?: string | null };

function smsWaitCountdown(expiresAt: string | null | undefined, now: number) {
  if (!expiresAt) return { expired: false, label: "Waiting time unavailable", milliseconds: Number.POSITIVE_INFINITY };
  const expires = new Date(expiresAt).getTime();
  if (Number.isNaN(expires)) return { expired: false, label: "Waiting time unavailable", milliseconds: Number.POSITIVE_INFINITY };
  const milliseconds = Math.max(0, expires - now);
  if (milliseconds === 0) return { expired: true, label: "Refund application available", milliseconds: 0 };
  const totalSeconds = Math.ceil(milliseconds / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return { expired: false, label: `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`, milliseconds };
}

// Kept temporarily for migration compatibility with older dashboard bundles.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function SmsPoolWorkspace() {
  const [mode, setMode] = useState<"one_time" | "rental">("one_time"); const [countriesList, setCountriesList] = useState<SmsPoolCountry[]>([]); const [country, setCountry] = useState<SmsPoolCountry | null>(null); const [services, setServices] = useState<SmsPoolService[]>([]); const [service, setService] = useState<SmsPoolService | null>(null); const [offers, setOffers] = useState<SmsPoolOffer[]>([]); const [selected, setSelected] = useState<SmsPoolOffer | null>(null); const [rentalOffers, setRentalOffers] = useState<SmsPoolRentalOffer[]>([]); const [selectedRental, setSelectedRental] = useState<SmsPoolRentalOffer | null>(null); const [orders, setOrders] = useState<SmsPoolOrder[]>([]); const [rentals, setRentals] = useState<SmsPoolOrder[]>([]); const [active, setActive] = useState<(SmsPoolOrder & { kind: "one_time" | "rental" }) | null>(null); const [messages, setMessages] = useState<InboundMessage[]>([]); const [loading, setLoading] = useState(false); const [buying, setBuying] = useState(false); const [query, setQuery] = useState(""); const [serviceQuery, setServiceQuery] = useState("");
  useEffect(() => { Promise.all([api<{ countries: SmsPoolCountry[] }>("/api/smspool/catalog").then((data) => setCountriesList(data.countries)), api<{ orders: SmsPoolOrder[] }>("/api/smspool/orders").then((data) => setOrders(data.orders)), api<{ rentals: SmsPoolOrder[] }>("/api/smspool/rentals").then((data) => setRentals(data.rentals))]).catch((error) => toast.error(error instanceof Error ? error.message : "Unable to load number services")); }, []);
  useEffect(() => { if (mode !== "rental" || rentalOffers.length) return; setLoading(true); api<{ offers: SmsPoolRentalOffer[] }>("/api/smspool/rentals/catalog").then((data) => setRentalOffers(data.offers)).catch((error) => toast.error(error.message)).finally(() => setLoading(false)); }, [mode, rentalOffers.length]);
  async function chooseCountry(item: SmsPoolCountry) { setCountry(item); setService(null); setOffers([]); setSelected(null); setLoading(true); try { const data = await api<{ services: SmsPoolService[] }>(`/api/smspool/catalog?country=${item.id}`); setServices(data.services); } catch (error) { toast.error(error instanceof Error ? error.message : "Unable to load services"); } finally { setLoading(false); } }
  async function chooseService(item: SmsPoolService) { if (!country) return; setService(item); setSelected(null); setLoading(true); try { const data = await api<{ offers: SmsPoolOffer[]; exactNumberSelectionSupported: boolean }>(`/api/smspool/offers?country=${country.id}&service=${item.id}`); setOffers(data.offers); if (!data.offers.length) toast.error("No live stock is available for this selection."); } catch (error) { toast.error(error instanceof Error ? error.message : "Unable to load pricing"); } finally { setLoading(false); } }
  async function purchase() { const offerId = mode === "rental" ? selectedRental?.id : selected?.id; if (!offerId) return; setBuying(true); try { const path = mode === "rental" ? "/api/smspool/rentals" : "/api/smspool/orders"; const result = await api<{ reference: string; number?: string | null; status: string; expiresAt?: string }>(path, { method: "POST", body: JSON.stringify({ offerId, idempotencyKey: crypto.randomUUID() }) }); const next: SmsPoolOrder = { reference: result.reference, phoneNumber: result.number, status: result.status, retailPriceMinor: mode === "rental" ? selectedRental?.retailPriceMinor : selected?.retailPriceMinor, expiresAt: result.expiresAt, ...(mode === "rental" ? { name: selectedRental?.name, days: selectedRental?.days } : { countryName: country?.name, serviceName: service?.name }) }; if (mode === "rental") setRentals((rows) => [next, ...rows]); else setOrders((rows) => [next, ...rows]); setActive({ ...next, kind: mode }); toast.success(mode === "rental" ? "Monthly rental submitted." : "Temporary number order submitted."); } catch (error) { toast.error(error instanceof Error ? error.message : "Unable to purchase"); } finally { setBuying(false); } }
  async function refresh(item: SmsPoolOrder, kind: "one_time" | "rental") { try { const path = kind === "rental" ? `/api/smspool/rentals/${item.reference}` : `/api/smspool/orders/${item.reference}`; const data = await api<{ number?: string | null; status: string; expiresAt?: string | null; messages: InboundMessage[] }>(path); setActive({ ...item, phoneNumber: data.number, status: data.status, expiresAt: data.expiresAt, kind }); setMessages(data.messages); const setter = kind === "rental" ? setRentals : setOrders; setter((rows) => rows.map((row) => row.reference === item.reference ? { ...row, phoneNumber: data.number, status: data.status, expiresAt: data.expiresAt } : row)); } catch (error) { toast.error(error instanceof Error ? error.message : "Unable to refresh order"); } }
  const filteredCountries = countriesList.filter((item) => `${item.name} ${item.shortName}`.toLowerCase().includes(query.toLowerCase())); const filteredServices = services.filter((item) => item.name.toLowerCase().includes(serviceQuery.toLowerCase())); const currentOffer = mode === "rental" ? selectedRental : selected; const rows = [...orders.map((item) => ({ ...item, kind: "one_time" as const })), ...rentals.map((item) => ({ ...item, kind: "rental" as const }))];
  return <><PageHeader eyebrow="Alternative SMS provider" title="SMSPool verification" copy="Browse live country, service, stock and price data. SMSPool assigns the phone number only after a successful order." action={<Link href="/dashboard/transactions" className="ui-button-secondary"><History size={15} /> Purchase history</Link>} /><div className="amount-options mt-5 max-w-md"><button type="button" className={mode === "one_time" ? "is-selected" : ""} onClick={() => { setMode("one_time"); setActive(null); }}>One-time SMS</button><button type="button" className={mode === "rental" ? "is-selected" : ""} onClick={() => { setMode("rental"); setActive(null); }}>Rentals</button></div><div className="mt-5 grid items-start gap-5 xl:grid-cols-[1.15fr_.85fr]"><section className="ui-card p-5 sm:p-6">{mode === "one_time" ? <><div className="workspace-card-title"><span>01</span><div><h2>Country and service</h2><p>Loaded directly from SMSPool.</p></div></div><label className="country-search"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search country" /></label><div className="country-grid">{filteredCountries.slice(0, 12).map((item) => <button type="button" key={item.id} onClick={() => chooseCountry(item)} className={country?.id === item.id ? "is-selected" : ""}><span>{item.shortName}</span><div><b>{item.name}</b><small>{item.region}</small></div>{country?.id === item.id && <Check size={14} />}</button>)}</div>{country && <><div className="workspace-divider" /><div className="workspace-card-title"><span>02</span><div><h2>Select service</h2><p>Choose the permitted destination service.</p></div></div><label className="country-search"><Search size={15} /><input value={serviceQuery} onChange={(event) => setServiceQuery(event.target.value)} placeholder="Search all services" /></label><div className="sms-service-grid">{filteredServices.slice(0, 60).map((item) => <button type="button" key={item.id} onClick={() => chooseService(item)} className={service?.id === item.id ? "is-selected" : ""}><span><MessageSquareText size={18} /></span><div><b>{item.name}</b><small>Service ID {item.id}</small></div>{service?.id === item.id && <Check size={14} />}</button>)}</div></>}{service && <><div className="workspace-divider" /><div className="workspace-card-title"><span>03</span><div><h2>Availability and price</h2><p>Select an available provider pool.</p></div></div>{loading ? <div className="service-skeleton-grid"><div /><div /></div> : <div className="sms-service-grid">{offers.map((offer) => <button type="button" key={offer.id} onClick={() => setSelected(offer)} className={selected?.id === offer.id ? "is-selected" : ""}><span><Globe2 size={18} /></span><div><b>{offer.poolName}</b><small>{money(offer.retailPriceMinor)} · {offer.stock > 0 ? `${offer.stock} available` : "Live stock"}</small></div>{selected?.id === offer.id && <Check size={14} />}</button>)}</div>}</>}</> : <><div className="workspace-card-title"><span>01</span><div><h2>Choose rental duration</h2><p>Live rental products and refund eligibility from SMSPool.</p></div></div>{loading ? <div className="service-skeleton-grid"><div /><div /><div /></div> : <div className="sms-service-grid">{rentalOffers.map((offer) => <button type="button" key={offer.id} onClick={() => setSelectedRental(offer)} className={selectedRental?.id === offer.id ? "is-selected" : ""}><span><Clock3 size={18} /></span><div><b>{offer.name} · {offer.days} days</b><small>{money(offer.retailPriceMinor)} · {offer.refundable ? `Refundable within ${offer.refundWithinHours}h under provider rules` : "Non-refundable"}</small></div>{selectedRental?.id === offer.id && <Check size={14} />}</button>)}</div>}</>}</section><aside className="space-y-5"><section className="verification-summary"><div className="flex items-center justify-between"><p className="ui-eyebrow text-[#ffb6c8]">Order summary</p><Status value={active?.status || (currentOffer ? "ready" : "pending")} /></div>{active ? <><div className="assigned-number"><small>{active.phoneNumber ? "Assigned number" : "Awaiting assignment"}</small><div><b>{active.phoneNumber || "Pending provider"}</b>{active.phoneNumber && <button onClick={() => navigator.clipboard.writeText(active.phoneNumber!)}><Copy size={15} /></button>}</div><p>Reference: {active.reference}</p></div><button onClick={() => refresh(active, active.kind)} className="verification-refresh"><LoaderCircle size={15} /> Refresh status and inbox</button><div className="sms-inbox">{messages.length ? messages.map((message) => <div key={message.id || `${message.receivedAt}-${message.text}`}><span><Inbox size={15} /></span><div><b>{message.text}</b><small>{message.from || "SMSPool"} · {message.receivedAt}</small></div></div>) : <EmptyState icon={Inbox} title="Waiting for SMS" copy="Only real messages returned by SMSPool will appear here." />}</div></> : <><div className="summary-placeholder"><Smartphone size={26} /><h3>Number assigned after purchase</h3><p>SMSPool does not provide a browsable exact-number inventory. Your number is returned only when the provider accepts the order.</p></div><div className="summary-lines"><p><span>Product</span><b>{mode === "rental" ? selectedRental ? `${selectedRental.name} · ${selectedRental.days} days` : "—" : service?.name || "—"}</b></p><p><span>Availability</span><b>{mode === "rental" ? selectedRental ? "Live rental" : "—" : selected ? selected.stock > 0 ? `${selected.stock} in stock` : "Live" : "—"}</b></p><p><span>Total</span><b>{currentOffer ? money(currentOffer.retailPriceMinor) : "—"}</b></p></div><button disabled={!currentOffer || buying} onClick={purchase} className="ui-button-primary mt-5 w-full disabled:cursor-not-allowed disabled:opacity-45">{buying ? <LoaderCircle className="animate-spin" size={16} /> : <KeyRound size={16} />} Purchase through SMSPool</button></>}</section><div className="compliance-note"><ShieldCheck size={18} /><div><b>Provider restrictions apply</b><p>Use only for lawful, provider-permitted verification. Exact-number selection is not presented because SMSPool does not publish exact inventory.</p></div></div></aside></div><section className="ui-card mt-5 overflow-hidden"><div className="table-toolbar"><div><p className="ui-eyebrow">SMSPool activity</p><h2>Orders and rentals</h2></div></div>{rows.length ? <div className="overflow-x-auto"><table className="premium-table"><thead><tr><th>Number / product</th><th>Type</th><th>Status</th><th>Price</th><th>Action</th></tr></thead><tbody>{rows.map((item) => <tr key={item.reference}><td className="font-extrabold">{item.phoneNumber || item.serviceName || item.name || "Awaiting assignment"}</td><td>{item.kind === "rental" ? "Rental" : "One-time SMS"}</td><td><Status value={item.status} /></td><td>{money(item.retailPriceMinor)}</td><td><button type="button" onClick={() => refresh(item, item.kind)} className="ui-button-secondary">Manage <ChevronRight size={14} /></button></td></tr>)}</tbody></table></div> : <EmptyState icon={Smartphone} title="No SMSPool orders" copy="Real orders will appear here after testing is completed and purchases are enabled." />}</section></>;
}

function ProviderAssignedNumberWorkspace({ mode }: { mode: "one_time" | "rental" }) {
  const isRental = mode === "rental";
  const [countriesList, setCountriesList] = useState<SmsPoolCountry[]>([]);
  const [country, setCountry] = useState<SmsPoolCountry | null>(null);
  const [services, setServices] = useState<SmsPoolService[]>([]);
  const [service, setService] = useState<SmsPoolService | null>(null);
  const [offers, setOffers] = useState<SmsPoolOffer[]>([]);
  const [selected, setSelected] = useState<SmsPoolOffer | null>(null);
  const [rentalOffers, setRentalOffers] = useState<SmsPoolRentalOffer[]>([]);
  const [selectedRental, setSelectedRental] = useState<SmsPoolRentalOffer | null>(null);
  const [orders, setOrders] = useState<SmsPoolOrder[]>([]);
  const [rentals, setRentals] = useState<SmsPoolOrder[]>([]);
  const [active, setActive] = useState<(SmsPoolOrder & { kind: "one_time" | "rental" }) | null>(null);
  const [messages, setMessages] = useState<InboundMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [refundBusy, setRefundBusy] = useState(false);
  const [clock, setClock] = useState(() => Date.now());
  const [buying, setBuying] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [purchaseAttempt, setPurchaseAttempt] = useState<{ offerId: string; idempotencyKey: string } | null>(null);
  const [query, setQuery] = useState("");
  const [serviceQuery, setServiceQuery] = useState("");
  const [serviceModalOpen, setServiceModalOpen] = useState(false);
  const [offerModalOpen, setOfferModalOpen] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);

  useEffect(() => {
    const historyRequest = isRental
      ? api<{ rentals: SmsPoolOrder[] }>("/api/bloomsms/rentals").then((data) => setRentals(data.rentals))
      : api<{ orders: SmsPoolOrder[] }>("/api/bloomsms/orders").then((data) => setOrders(data.orders));
    const catalogRequest = isRental
      ? api<{ offers: SmsPoolRentalOffer[] }>("/api/bloomsms/rentals/catalog").then((data) => setRentalOffers(data.offers))
      : api<{ countries: SmsPoolCountry[] }>("/api/bloomsms/catalog").then((data) => setCountriesList(data.countries));

    setLoading(true);
    Promise.all([historyRequest, catalogRequest])
      .catch((error) => toast.error(error instanceof Error ? error.message : "Unable to load number services"))
      .finally(() => setLoading(false));
  }, [isRental]);

  useEffect(() => {
    if (!detailsOpen && !activityOpen && !serviceModalOpen && !offerModalOpen && !summaryOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDetailsOpen(false);
        setActivityOpen(false);
        setServiceModalOpen(false);
        setOfferModalOpen(false);
        setSummaryOpen(false);
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [activityOpen, detailsOpen, offerModalOpen, serviceModalOpen, summaryOpen]);

  useEffect(() => {
    if (isRental) return;
    const timer = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [isRental]);
  useEffect(() => {
    if (!serviceModalOpen && !offerModalOpen && !summaryOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  }, [offerModalOpen, serviceModalOpen, summaryOpen]);

  async function chooseCountry(item: SmsPoolCountry) {
    setCountry(item);
    setService(null);
    setOffers([]);
    setSelected(null);
    setPurchaseAttempt(null);
    setSummaryOpen(false);
    setServiceModalOpen(true);
    setLoading(true);
    try {
      const data = await api<{ services: SmsPoolService[] }>(`/api/bloomsms/catalog?country=${encodeURIComponent(item.id)}`);
      setServices(data.services);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to load services");
    } finally {
      setLoading(false);
    }
  }

  async function chooseService(item: SmsPoolService) {
    if (!country) return;
    setService(item);
    setServiceModalOpen(false);
    setOfferModalOpen(true);
    setSummaryOpen(false);
    setSelected(null);
    setPurchaseAttempt(null);
    setLoading(true);
    try {
      const data = await api<{ offers: SmsPoolOffer[] }>(`/api/bloomsms/offers?country=${encodeURIComponent(country.id)}&service=${encodeURIComponent(item.id)}&countryName=${encodeURIComponent(country.name)}`);
      setOffers(data.offers);
      if (!data.offers.length) toast.error("No live stock is available for this selection.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to load pricing");
    } finally {
      setLoading(false);
    }
  }

  function chooseOffer(offer: SmsPoolOffer) {
    setSelected(offer);
    setPurchaseAttempt(null);
    setOfferModalOpen(false);
    window.requestAnimationFrame(() => setSummaryOpen(true));
  }

  function reviewPurchase() {
    const offerId = isRental ? selectedRental?.id : selected?.id;
    if (!offerId) return;
    setPurchaseAttempt((current) => current?.offerId === offerId ? current : { offerId, idempotencyKey: crypto.randomUUID() });
    setConfirming(true);
  }

  function buyAnotherNumber() {
    setActive(null);
    setMessages([]);
    setPurchaseAttempt(null);
    setConfirming(false);
    setSummaryOpen(false);
    if (isRental) {
      setSelectedRental(null);
    } else {
      setSelected(null);
      if (country && service) setOfferModalOpen(true);
      else if (country) setServiceModalOpen(true);
    }
  }

  async function purchase() {
    const offerId = isRental ? selectedRental?.id : selected?.id;
    if (!offerId) return;
    const attempt = purchaseAttempt?.offerId === offerId ? purchaseAttempt : { offerId, idempotencyKey: crypto.randomUUID() };
    if (!purchaseAttempt || purchaseAttempt.offerId !== offerId) setPurchaseAttempt(attempt);
    setBuying(true);
    try {
      const path = isRental ? "/api/bloomsms/rentals" : "/api/bloomsms/orders";
      const result = await api<{ reference: string; number?: string | null; status: string; expiresAt?: string }>(path, {
        method: "POST",
        body: JSON.stringify({ offerId, idempotencyKey: attempt.idempotencyKey }),
      });
      const next: SmsPoolOrder = {
        reference: result.reference,
        phoneNumber: result.number,
        status: result.status,
        retailPriceMinor: isRental ? selectedRental?.retailPriceMinor : selected?.retailPriceMinor,
        expiresAt: result.expiresAt,
        ...(isRental
          ? { name: selectedRental?.name, days: selectedRental?.days }
          : { countryName: country?.name, serviceName: service?.name }),
      };
      if (isRental) setRentals((rows) => [next, ...rows]);
      else setOrders((rows) => [next, ...rows]);
      setActive({ ...next, kind: mode });
      setConfirming(false);
      setPurchaseAttempt(null);
      toast.success(isRental ? "Monthly rental submitted." : "Temporary number order submitted.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to purchase");
    } finally {
      setBuying(false);
    }
  }

  async function refresh(item: SmsPoolOrder, kind: "one_time" | "rental", openDetails = false) {
    if (openDetails) {
      setActive({ ...item, kind });
      setMessages([]);
      setDetailsOpen(true);
    }
    setDetailsLoading(true);
    try {
      const path = kind === "rental" ? `/api/bloomsms/rentals/${item.reference}` : `/api/bloomsms/orders/${item.reference}`;
      const data = await api<{ number?: string | null; status: string; refundStatus?: string | null; expiresAt?: string | null; messages: InboundMessage[] }>(path);
      const next = { ...item, phoneNumber: data.number, status: data.status, refundStatus: data.refundStatus ?? item.refundStatus, expiresAt: data.expiresAt, kind };
      setActive(next);
      setMessages(data.messages);
      const setter = kind === "rental" ? setRentals : setOrders;
      setter((rows) => rows.map((row) => row.reference === item.reference ? next : row));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to refresh order");
    } finally {
      setDetailsLoading(false);
    }
  }

  async function copyActivityValue(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`${label} copied`);
    } catch {
      toast.error(`Unable to copy ${label.toLowerCase()}`);
    }
  }

  async function requestRefund() {
    if (!active || active.kind !== "one_time") return;
    setRefundBusy(true);
    try {
      const result = await api<{ status: string; refundStatus: string; message?: string }>(`/api/bloomsms/orders/${active.reference}`, { method: "DELETE" });
      const next = { ...active, status: result.status, refundStatus: result.refundStatus };
      setActive(next);
      setOrders((rows) => rows.map((row) => row.reference === active.reference ? next : row));
      if (result.refundStatus === "approved") toast.success("Refund approved. Your wallet has been credited.");
      else toast.info(result.message || "Refund request submitted for provider confirmation.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to submit refund request");
    } finally {
      setRefundBusy(false);
    }
  }

  const preferredCountries = ["US", "GB", "DE", "PL", "IT"];
  const countryCode = (item: SmsPoolCountry) => {
    const normalized = item.name.toLowerCase().replace(/[^a-z]/g, "");
    return item.countryCode || (/^(us|usa|unitedstates|unitedstatesofamerica)$/.test(normalized) ? "US" : null);
  };
  const filteredCountries = countriesList
    .filter((item) => `${item.name} ${item.shortName} ${item.countryCode || ""}`.toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => {
      const aRank = preferredCountries.indexOf(countryCode(a) || "");
      const bRank = preferredCountries.indexOf(countryCode(b) || "");
      if (aRank !== -1 || bRank !== -1) return (aRank === -1 ? preferredCountries.length : aRank) - (bRank === -1 ? preferredCountries.length : bRank);
      return a.name.localeCompare(b.name);
    });
  const filteredServices = services.filter((item) => item.name.toLowerCase().includes(serviceQuery.toLowerCase()));
  const currentOffer = isRental ? selectedRental : selected;
  const rows = isRental
    ? rentals.map((item) => ({ ...item, kind: "rental" as const }))
    : orders.map((item) => ({ ...item, kind: "one_time" as const }));
  const activeCountdown = active?.kind === "one_time" ? smsWaitCountdown(active.expiresAt, clock) : null;
  const activeRefundPending = active?.refundStatus === "pending_provider" || active?.refundStatus === "requested";
  const activeRefunded = active?.refundStatus === "approved" || active?.status === "refunded" || active?.status === "cancelled";
  const activeHasSms = messages.length > 0 || active?.status === "received" || active?.status === "completed";

  return <>
    <PageHeader
      eyebrow={isRental ? "Long-term number service" : "Short-term number service"}
      title={isRental ? "Monthly SMS rental" : "Temporary SMS number"}
      copy={isRental
        ? "Choose a renewable rental period and receive genuine inbound messages from supported services."
        : "Choose a country and permitted service. A live number is assigned only after the order succeeds."}
      action={<Link href="/dashboard/transactions" className="ui-button-secondary"><History size={15} /> Purchase history</Link>}
    />
    <section className="number-activity-launcher">
      <span className="number-activity-launcher-icon"><MessageSquareText size={22} /></span>
      <div className="number-activity-launcher-copy"><p className="ui-eyebrow">Number activity</p><h2>{isRental ? "Monthly rentals" : "Temporary number orders"}</h2><p>{rows.length ? `${rows.length} ${rows.length === 1 ? "order" : "orders"} available. Open activity to view numbers, messages, countdowns, and refunds.` : "Your number orders and received SMS messages will appear here."}</p></div>
      <div className="number-activity-launcher-action">{rows.length > 0 && <span>{rows.length} {rows.length === 1 ? "order" : "orders"}</span>}<button type="button" onClick={() => setActivityOpen(true)}><Inbox size={16} /> Open Number Activity <ArrowRight size={15} /></button></div>
    </section>
    <div className="mt-5 grid items-start gap-5 xl:grid-cols-[1.15fr_.85fr]">
      <section className="ui-card p-5 sm:p-6">
        {isRental ? <>
          <div className="workspace-card-title"><span>01</span><div><h2>Choose rental duration</h2><p>Live rental products, terms, and refund eligibility.</p></div></div>
          {loading ? <div className="service-skeleton-grid"><div /><div /><div /></div> : rentalOffers.length ? <div className="sms-service-grid">
            {rentalOffers.map((offer) => <button type="button" key={offer.id} onClick={() => { setSelectedRental(offer); setPurchaseAttempt(null); setSummaryOpen(true); }} className={selectedRental?.id === offer.id ? "is-selected" : ""}>
              <RentalBrandLogo serviceName={offer.name} /><div><b>{offer.name} · {offer.days} days</b><small>{money(offer.retailPriceMinor)} · {offer.refundable ? `Refundable within ${offer.refundWithinHours}h under provider rules` : "Non-refundable"}</small></div>{selectedRental?.id === offer.id && <Check size={14} />}
            </button>)}
          </div> : <EmptyState icon={Clock3} title="No rentals available" copy="No live rental products are available right now. Please check again later." />}
        </> : <>
          <div className="workspace-card-title"><span>01</span><div><h2>Country and service</h2><p>Availability is loaded live and never simulated.</p></div></div>
          <label className="country-search"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search country" /></label>
          <div className="country-grid country-list-scroll">{filteredCountries.slice(0, 60).map((item) => <button type="button" key={item.id} onClick={() => chooseCountry(item)} className={country?.id === item.id ? "is-selected" : ""}>
            <span className="country-flag">{countryCode(item) === "US" ? <Image src="/flags/us.svg" width={40} height={30} alt="United States flag" /> : countryCode(item) ? <Image src={`https://flagcdn.com/w40/${countryCode(item)?.toLowerCase()}.png`} width={40} height={30} alt={`${item.name} flag`} unoptimized /> : <Globe2 size={19} aria-label="Country flag unavailable" />}</span><div><b>{countryCode(item) === "US" ? "United States" : item.name}</b><small>{countryCode(item) ? `ISO ${countryCode(item)}` : item.region}</small></div>{country?.id === item.id && <Check size={14} />}
          </button>)}</div>

        </>}
      </section>
      <button type="button" className="sms-summary-launcher" onClick={() => setSummaryOpen(true)}><ClipboardList size={16} /> View order summary <ArrowRight size={15} /></button>
      {summaryOpen && <button type="button" className="sms-summary-backdrop" onClick={() => setSummaryOpen(false)} aria-label="Close order summary" />}
      <aside className={`space-y-5 sms-order-summary${summaryOpen ? " is-open" : ""}`} role={summaryOpen ? "dialog" : undefined} aria-modal={summaryOpen ? "true" : undefined} aria-labelledby="sms-order-summary-title">
        <section className="verification-summary">
          <div className="flex items-center justify-between"><p id="sms-order-summary-title" className="ui-eyebrow text-[#ffb6c8]">Order summary</p><span className="sms-summary-actions"><Status value={active?.status || (currentOffer ? "ready" : "pending")} /><button type="button" onClick={() => setSummaryOpen(false)} className="sms-summary-close" aria-label="Close order summary"><X size={16} /></button></span></div>
          {active ? <><div className="assigned-number"><small>{active.phoneNumber ? "Assigned number" : "Awaiting assignment"}</small><div><b>{active.phoneNumber || "Pending provider"}</b>{active.phoneNumber && <button onClick={() => navigator.clipboard.writeText(active.phoneNumber!)} aria-label="Copy assigned number"><Copy size={15} /></button>}</div><p>Reference: {active.reference}</p></div><button onClick={() => refresh(active, active.kind)} className="verification-refresh"><LoaderCircle size={15} /> Refresh status and inbox</button><div className="sms-inbox">{messages.length ? messages.map((message) => <div key={message.id || `${message.receivedAt}-${message.text}`}><span><Inbox size={15} /></span><div><b>{message.text}</b><small>{message.from || "Message provider"} · {message.receivedAt}</small></div></div>) : <EmptyState icon={Inbox} title="Waiting for SMS" copy="Only genuine messages returned by the number provider will appear here." />}</div><button type="button" onClick={buyAnotherNumber} className="ui-button-primary mt-5 w-full"><Plus size={16} /> Buy another number</button></> : <><div className="summary-placeholder"><Smartphone size={26} /><h3>Number assigned after purchase</h3><p>Exact-number selection is unavailable for this service. Your number appears only after the provider accepts the order.</p></div><div className="summary-lines"><p><span>Product</span><b>{isRental ? selectedRental ? `${selectedRental.name} · ${selectedRental.days} days` : "—" : service?.name || "—"}</b></p><p><span>Availability</span><b>{isRental ? selectedRental ? "Live rental" : "—" : selected ? selected.stock > 0 ? `${selected.stock} in stock` : "Live" : "—"}</b></p><p><span>Total</span><b>{currentOffer ? money(currentOffer.retailPriceMinor) : "—"}</b></p></div><button disabled={!currentOffer || buying} onClick={reviewPurchase} className="ui-button-primary mt-5 w-full disabled:cursor-not-allowed disabled:opacity-45">{buying ? <LoaderCircle className="animate-spin" size={16} /> : <KeyRound size={16} />} {isRental ? "Review monthly rental" : "Review number purchase"}</button></>}
        </section>
        <div className="compliance-note"><ShieldCheck size={18} /><div><b>Provider restrictions apply</b><p>Use only for lawful, provider-permitted messaging. Automated account creation and verification bypass are prohibited.</p></div></div>
      </aside>
    </div>
    {serviceModalOpen && !isRental && <div className="modal-layer sms-service-modal-layer" role="dialog" aria-modal="true" aria-labelledby="bloom-service-modal-title">
      <button type="button" className="modal-backdrop" onClick={() => setServiceModalOpen(false)} aria-label="Close service selection" />
      <section className="modal-card sms-service-modal">
        <div className="sms-service-modal-head"><div><p className="ui-eyebrow">Step 02 · {country?.name || "Country"}</p><h2 id="bloom-service-modal-title">Select a service</h2><p>Choose a permitted service from the live catalogue.</p></div><button type="button" onClick={() => setServiceModalOpen(false)} className="table-filter" aria-label="Close service selection"><X size={16} /></button></div>
        {loading ? <div className="sms-service-modal-loading"><LoaderCircle className="animate-spin" size={24} /><b>Loading available services…</b><span>Checking live provider availability.</span></div> : filteredServices.length ? <><label className="country-search sms-service-modal-search"><Search size={15} /><input value={serviceQuery} onChange={(event) => setServiceQuery(event.target.value)} placeholder="Search services" /></label><div className="sms-service-modal-grid">{filteredServices.slice(0, 60).map((item) => <button type="button" key={item.id} onClick={() => void chooseService(item)} className={service?.id === item.id ? "is-selected" : ""}><span><MessageSquareText size={18} /></span><div><b>{item.name}</b><small>Verification service</small></div>{service?.id === item.id && <Check size={14} />}</button>)}</div></> : <EmptyState icon={MessageSquareText} title="No services available" copy="No supported services are available for this country right now. Try another country." />}
      </section>
    </div>}
    {offerModalOpen && !isRental && <div className="modal-layer sms-service-modal-layer" role="dialog" aria-modal="true" aria-labelledby="bloom-offer-modal-title">
      <button type="button" className="modal-backdrop" onClick={() => setOfferModalOpen(false)} aria-label="Close availability and price selection" />
      <section className="modal-card sms-service-modal sms-offer-modal">
        <div className="sms-service-modal-head"><div><p className="ui-eyebrow">Step 03 · {service?.name || "Service"}</p><h2 id="bloom-offer-modal-title">Availability and price</h2><p>Select a live inventory pool.</p></div><button type="button" onClick={() => setOfferModalOpen(false)} className="table-filter" aria-label="Close availability and price selection"><X size={16} /></button></div>
        {loading ? <div className="sms-service-modal-loading"><LoaderCircle className="animate-spin" size={24} /><b>Loading live availability…</b><span>Checking provider stock and pricing.</span></div> : offers.length ? <div className="sms-service-modal-grid">{offers.map((offer) => <button type="button" key={offer.id} onClick={() => chooseOffer(offer)} className={selected?.id === offer.id ? "is-selected" : ""}><span><Globe2 size={18} /></span><div><b>{offer.poolName}</b><small>{money(offer.retailPriceMinor)} · {offer.stock > 0 ? `${offer.stock} available` : "Live stock"}</small></div>{selected?.id === offer.id && <Check size={14} />}</button>)}</div> : <EmptyState icon={Globe2} title="No live stock" copy="Try a different service or country." />}
      </section>
    </div>}
    {activityOpen && <div className="modal-layer" role="dialog" aria-modal="true" aria-labelledby="number-activity-title">
      <button type="button" className="modal-backdrop" onClick={() => setActivityOpen(false)} aria-label="Close number activity" />
      <section className="modal-card number-activity-modal">
        <header className="number-details-header">
          <div className="number-details-heading"><span><Inbox size={20} /></span><div><p className="ui-eyebrow">Number activity</p><h2 id="number-activity-title">{isRental ? "Monthly rentals" : "Temporary number orders"}</h2></div></div>
          <div className="number-details-header-actions"><span className="number-activity-total">{rows.length}</span><button type="button" onClick={() => setActivityOpen(false)} aria-label="Close number activity"><X size={18} /></button></div>
        </header>
        <div className="number-activity-body">
          {rows.length ? <div className="number-activity-list">{rows.map((item) => {
            const countdown = smsWaitCountdown(item.expiresAt, clock);
            const waitLabel = item.refundStatus === "approved" ? "Refunded" : item.refundStatus === "pending_provider" ? "Refund pending" : countdown.label;
            return <button type="button" key={item.reference} className="number-activity-item" onClick={() => { setActivityOpen(false); void refresh(item, item.kind, true); }} aria-label={`View activity for ${item.phoneNumber || item.serviceName || item.name || item.reference}`}>
              <span className="number-activity-item-icon">{item.kind === "rental" ? <Clock3 size={19} /> : <Smartphone size={19} />}</span>
              <span className="number-activity-item-copy"><span className="number-activity-item-title"><strong>{item.phoneNumber || item.serviceName || item.name || "Awaiting number assignment"}</strong><Status value={item.status} /></span><small>{item.serviceName || item.name || (item.kind === "rental" ? "Monthly rental" : "Temporary SMS")}</small><span className="number-activity-item-meta"><b>{money(item.retailPriceMinor)}</b>{item.kind === "one_time" && <em className={countdown.expired ? "is-expired" : ""}><Clock3 size={12} /> {waitLabel}</em>}</span></span>
              <span className="number-activity-item-arrow"><ChevronRight size={18} /></span>
            </button>;
          })}</div> : <EmptyState icon={Smartphone} title={isRental ? "No monthly rentals yet" : "No temporary number orders yet"} copy="Complete a number purchase and it will appear here automatically." />}
        </div>
        <footer className="number-details-footer"><p>Select an order to see its number, SMS inbox, code, and refund status.</p><button type="button" onClick={() => setActivityOpen(false)}>Done</button></footer>
      </section>
    </div>}
    {detailsOpen && active && <div className="modal-layer" role="dialog" aria-modal="true" aria-labelledby="number-details-title">
      <button type="button" className="modal-backdrop" onClick={() => setDetailsOpen(false)} aria-label="Close number details" />
      <section className="modal-card number-details-modal">
        <header className="number-details-header">
          <div className="number-details-heading"><span><MessageSquareText size={20} /></span><div><p className="ui-eyebrow">Number activity</p><h2 id="number-details-title">SMS and order details</h2></div></div>
          <div className="number-details-header-actions"><Status value={active.status} /><button type="button" onClick={() => setDetailsOpen(false)} aria-label="Close number details"><X size={18} /></button></div>
        </header>
        <div className="number-details-body">
          <div className="number-details-number">
            <div><small>{active.phoneNumber ? "Assigned phone number" : "Phone number"}</small><strong>{active.phoneNumber || "Awaiting provider assignment"}</strong></div>
            {active.phoneNumber && <button type="button" onClick={() => void copyActivityValue(active.phoneNumber!, "Phone number")}><Copy size={16} /> Copy number</button>}
          </div>
          <div className="number-details-grid">
            <div><small>Service</small><b>{active.serviceName || active.name || "SMS service"}</b></div>
            <div><small>Number type</small><b>{active.kind === "rental" ? "Monthly rental" : "Temporary SMS"}</b></div>
            <div><small>Country</small><b>{active.countryName || "Provider assigned"}</b></div>
            <div><small>Amount</small><b>{money(active.retailPriceMinor)}</b></div>
            <div><small>Expires</small><b>{readableActivityDate(active.expiresAt)}</b></div>
            <div><small>Reference</small><button type="button" onClick={() => void copyActivityValue(active.reference, "Reference")}><span>{active.reference}</span><Copy size={14} /></button></div>
            {active.kind === "one_time" && <div><small>Refund countdown</small><b>{activeRefunded ? "Refund completed" : activeRefundPending ? "Awaiting provider" : activeCountdown?.label}</b></div>}
          </div>
          <div className="number-message-heading"><div><p className="ui-eyebrow">Received messages</p><h3>SMS inbox</h3></div><button type="button" onClick={() => void refresh(active, active.kind)} disabled={detailsLoading}><LoaderCircle className={detailsLoading ? "animate-spin" : ""} size={15} /> Refresh</button></div>
          {detailsLoading && !messages.length ? <div className="number-message-loading"><LoaderCircle className="animate-spin" size={22} /><p>Loading the latest SMS details…</p></div> : messages.length ? <div className="number-message-list">{messages.map((message) => {
            const code = extractVerificationCode(message.text);
            return <article key={message.id || `${message.receivedAt}-${message.text}`} className="number-message-card">
              <div className="number-message-meta"><span><Inbox size={15} /> {message.from || "Message provider"}</span><time>{readableActivityDate(message.receivedAt)}</time></div>
              {code && <div className="number-message-code"><div><small>Verification code</small><strong>{code}</strong></div><button type="button" onClick={() => void copyActivityValue(code, "Verification code")} aria-label={`Copy verification code ${code}`}><Copy size={16} /> Copy code</button></div>}
              <p>{message.text}</p>
              <button type="button" className="number-message-copy" onClick={() => void copyActivityValue(message.text, "SMS message")}><Copy size={14} /> Copy full message</button>
            </article>;
          })}</div> : <div className="number-message-empty"><span><Inbox size={21} /></span><div><h4>Waiting for SMS</h4><p>No message has been received yet. Refresh this inbox after the sender delivers the code.</p></div></div>}
          {active.kind === "one_time" && <section className={`sms-refund-panel ${activeCountdown?.expired ? "is-ready" : ""}`}>
            <div className="sms-refund-panel-icon"><Clock3 size={19} /></div>
            <div className="sms-refund-panel-copy"><small>No-code protection</small><h4>{activeRefunded ? "Refund completed" : activeRefundPending ? "Refund under provider review" : activeHasSms ? "SMS received" : activeCountdown?.expired ? "You can apply for a refund" : "Waiting period in progress"}</h4><p>{activeRefunded ? "The confirmed refund has been returned to your wallet." : activeRefundPending ? "Your request is recorded. Wallet credit will happen only after the provider confirms cancellation." : activeHasSms ? "This order received an SMS and is not eligible for a no-code refund." : activeCountdown?.expired ? "No SMS was received before the timer ended. Submit a request for provider verification." : `You can apply if no SMS arrives before the countdown ends. Time remaining: ${activeCountdown?.label}.`}</p></div>
            {!activeRefunded && !activeRefundPending && !activeHasSms && activeCountdown?.expired && <button type="button" disabled={refundBusy} onClick={() => void requestRefund()}>{refundBusy ? <LoaderCircle className="animate-spin" size={15} /> : <RotateCcw size={15} />} Apply for refund</button>}
          </section>}
        </div>
        <footer className="number-details-footer"><p>Only genuine provider messages are displayed.</p><button type="button" onClick={() => setDetailsOpen(false)}>Done</button></footer>
      </section>
    </div>}
    {confirming && currentOffer && <ConfirmModal title={isRental ? "Confirm monthly rental" : "Confirm temporary number"} busy={buying} onClose={() => !buying && setConfirming(false)} onConfirm={purchase}>
      <p><span>Service</span><b>{isRental ? selectedRental?.name : service?.name}</b></p>
      <p><span>{isRental ? "Rental period" : "Country"}</span><b>{isRental ? `${selectedRental?.days} days` : country?.name}</b></p>
      <p><span>Wallet debit</span><b>{money(currentOffer.retailPriceMinor)}</b></p>
      <p><span>Number assignment</span><b>After provider approval</b></p>
    </ConfirmModal>}
  </>;
}

function SmsWorkspace() {
  const [experience, setExperience] = useState<"temporary" | "monthly">("temporary");
  const choices = [
    { id: "temporary" as const, icon: Bolt, title: "Temporary number", copy: "Short-term, provider-assigned number for one permitted verification." },
    { id: "monthly" as const, icon: Clock3, title: "Monthly rental", copy: "Renewable number rental for supported receive-only messaging use cases." },
  ];

  return <>
    <section className="sms-experience-picker" aria-label="Choose number type">
      <div className="sms-experience-heading"><p className="ui-eyebrow">Choose a number type</p><h2>Short-term or long-term SMS access</h2><p>Select the option that matches your permitted messaging use case.</p></div>
      <div className="sms-experience-grid">
        {choices.map(({ id, icon: Icon, title, copy }) => <button type="button" key={id} onClick={() => setExperience(id)} className={experience === id ? "is-selected" : ""} aria-pressed={experience === id}>
          <span><Icon size={19} /></span><div><b>{title}</b><small>{copy}</small></div>{experience === id && <Check size={16} />}
        </button>)}
      </div>
    </section>
    <div className="mt-5">
      {experience === "temporary" && <ProviderAssignedNumberWorkspace key="temporary" mode="one_time" />}
      {experience === "monthly" && <ProviderAssignedNumberWorkspace key="monthly" mode="rental" />}
    </div>
  </>;
}

function VtuWorkspace({ type }: { type: "airtime" | "data" | "electricity" }) {
  const [network, setNetwork] = useState("mtn"); const [phone, setPhone] = useState(""); const [amount, setAmount] = useState(""); const [plans, setPlans] = useState<DataPlan[]>([]); const [plan, setPlan] = useState<DataPlan | null>(null); const [provider, setProvider] = useState(discos[0]); const [meterType, setMeterType] = useState("prepaid"); const [meterNumber, setMeterNumber] = useState(""); const [meterName, setMeterName] = useState(""); const [loading, setLoading] = useState(false); const [confirm, setConfirm] = useState(false);
  useEffect(() => { if (type !== "data") return; setPlan(null); setPlans([]); api<{ plans: DataPlan[] }>(`/api/data/plans?network=${network}`).then(data => setPlans(data.plans)).catch(error => toast.error(error instanceof Error ? error.message : "Unable to load live plans")); }, [network, type]);
  async function validateMeter() { setLoading(true); try { const result = await api<{ customerName: string }>("/api/orders/electricity/validate", { method: "POST", body: JSON.stringify({ provider, meterType, meterNumber }) }); setMeterName(result.customerName); toast.success("Meter details verified."); } catch (error) { toast.error(error instanceof Error ? error.message : "Unable to validate meter"); } finally { setLoading(false); } }
  function review(event: FormEvent) { event.preventDefault(); if (type === "data" && !plan) { toast.error("Select a data bundle first."); return; } if (type === "electricity" && !meterName) { toast.error("Validate the meter before payment."); return; } setConfirm(true); }
  async function purchase() { const amountMinor = type === "data" ? plan?.costMinor || 0 : Math.round(Number(amount) * 100); setLoading(true); try { const body = type === "electricity" ? { provider, meterType, meterNumber, amountMinor } : { network, phone: phone.replace(/\s/g, ""), ...(type === "data" ? { planId: plan?.id } : {}), amountMinor }; const result = await api<{ reference: string; status: string; token?: string }>(`/api/orders/${type}`, { method: "POST", body: JSON.stringify(body) }); setConfirm(false); toast[result.status === "failed" ? "error" : "success"](`Transaction ${result.status}. Reference: ${result.reference}${result.token ? ` Token: ${result.token}` : ""}`); } catch (error) { toast.error(error instanceof Error ? error.message : "Transaction could not be completed"); } finally { setLoading(false); } }
  const title = type === "airtime" ? "Buy airtime" : type === "data" ? "Buy mobile data" : "Pay electricity bill";
  const copy = type === "airtime" ? "Recharge any supported Nigerian network in a few clear steps." : type === "data" ? "Select from live bundles returned by your configured provider." : "Validate the meter owner before making a secure payment.";
  return <><PageHeader eyebrow="Digital services" title={title} copy={copy} action={<Link href="/dashboard/transactions" className="ui-button-secondary"><History size={15} /> View history</Link>} /><form onSubmit={review} className="purchase-layout"><section className="ui-card p-5 sm:p-7">{type !== "electricity" ? <><div className="workspace-card-title"><span>01</span><div><h2>Choose network</h2><p>Select the recipient&apos;s mobile network.</p></div></div><NetworkPicker value={network} onChange={setNetwork} /><div className="workspace-divider" /><div className="workspace-card-title"><span>02</span><div><h2>{type === "data" ? "Choose a bundle" : "Enter recharge details"}</h2><p>We&apos;ll confirm everything before payment.</p></div></div>{type === "data" ? plans.length ? <div className="plan-grid">{plans.map(item => <button type="button" key={item.id} onClick={() => setPlan(item)} className={plan?.id === item.id ? "is-selected" : ""}><Wifi size={17} /><div><b>{item.name}</b><small>{money(item.costMinor)}</small></div>{plan?.id === item.id && <Check size={14} />}</button>)}</div> : <EmptyState icon={Wifi} title="No live bundles loaded" copy="Configure the VTU provider to retrieve real data plans." /> : <div className="amount-options">{[500, 1000, 2000, 5000].map(value => <button type="button" onClick={() => setAmount(String(value))} className={amount === String(value) ? "is-selected" : ""} key={value}>₦{value.toLocaleString()}</button>)}</div>}<div className="mt-5 grid gap-4 sm:grid-cols-2"><label className="ui-label">Phone number<input required value={phone} onChange={event => setPhone(event.target.value)} className="ui-input" inputMode="tel" placeholder="080 0000 0000" /></label>{type === "airtime" && <label className="ui-label">Custom amount<div className="relative"><span className="input-prefix">₦</span><input required min="100" type="number" value={amount} onChange={event => setAmount(event.target.value)} className="ui-input pl-8" placeholder="0.00" /></div></label>}</div></> : <><div className="workspace-card-title"><span>01</span><div><h2>Electricity provider</h2><p>Choose your distribution company.</p></div></div><div className="grid gap-4 sm:grid-cols-2"><label className="ui-label">Distribution company<select value={provider} onChange={event => { setProvider(event.target.value); setMeterName(""); }} className="ui-input">{discos.map(item => <option key={item}>{item}</option>)}</select></label><label className="ui-label">Meter type<select value={meterType} onChange={event => { setMeterType(event.target.value); setMeterName(""); }} className="ui-input"><option value="prepaid">Prepaid meter</option><option value="postpaid">Postpaid meter</option></select></label></div><div className="workspace-divider" /><div className="workspace-card-title"><span>02</span><div><h2>Validate meter</h2><p>Confirm the customer before payment.</p></div></div><div className="grid gap-4 sm:grid-cols-[1fr_auto]"><label className="ui-label">Meter number<input required value={meterNumber} onChange={event => { setMeterNumber(event.target.value); setMeterName(""); }} className="ui-input" inputMode="numeric" placeholder="Enter meter number" /></label><button type="button" onClick={validateMeter} disabled={loading || meterNumber.length < 5} className="ui-button-secondary self-end disabled:opacity-50">{loading ? <LoaderCircle className="animate-spin" size={15} /> : <ShieldCheck size={15} />} Validate meter</button></div>{meterName && <div className="verified-customer"><BadgeCheck size={18} /><div><small>Verified customer</small><b>{meterName}</b></div></div>}<label className="ui-label mt-5">Payment amount<div className="relative"><span className="input-prefix">₦</span><input required min="100" type="number" value={amount} onChange={event => setAmount(event.target.value)} className="ui-input pl-8" placeholder="0.00" /></div></label></>}<button className="ui-button-primary mt-7 w-full">Review purchase <ArrowRight size={15} /></button></section><aside className="purchase-aside"><div className="purchase-aside-icon">{type === "airtime" ? <PhoneCall /> : type === "data" ? <Wifi /> : <Zap />}</div><p className="ui-eyebrow text-[#ffb6c8]">Order summary</p><h2>{title}</h2><div className="purchase-summary-lines"><p><span>{type === "electricity" ? "Provider" : "Network"}</span><b className="capitalize">{type === "electricity" ? provider : network}</b></p><p><span>{type === "electricity" ? "Meter" : "Recipient"}</span><b>{type === "electricity" ? meterNumber || "—" : phone || "—"}</b></p>{type === "data" && <p><span>Plan</span><b>{plan?.name || "—"}</b></p>}<p><span>Total</span><b>{type === "data" ? plan ? money(plan.costMinor) : "—" : amount ? `₦${Number(amount).toLocaleString()}` : "—"}</b></p></div><div className="purchase-safety"><ShieldCheck size={16} /><p>Prices and balance are revalidated securely on the server.</p></div></aside></form>{confirm && <ConfirmModal title={title} busy={loading} onClose={() => setConfirm(false)} onConfirm={purchase}><p><span>Service</span><b>{title}</b></p><p><span>Recipient</span><b>{type === "electricity" ? meterNumber : phone}</b></p><p><span>Amount</span><b>{type === "data" ? money(plan?.costMinor) : `₦${Number(amount).toLocaleString()}`}</b></p></ConfirmModal>}</>;
}

type ManualFundingSettings = { enabled: boolean; bankName?: string; accountName?: string; accountNumber?: string; instructions?: string; minimumAmountMinor?: number };
type ManualFundingRequest = { reference: string; amountMinor: number; status: string; depositorName: string; transferReference?: string | null; proofFileName: string; createdAt?: string | null; reviewedAt?: string | null; rejectionReason?: string | null };

function ManualFundingPanel() {
  const [settings, setSettings] = useState<ManualFundingSettings>({ enabled: false });
  const [requests, setRequests] = useState<ManualFundingRequest[]>([]);
  const [amount, setAmount] = useState(""); const [depositorName, setDepositorName] = useState(""); const [transferReference, setTransferReference] = useState("");
  const [proof, setProof] = useState<File | null>(null); const [loading, setLoading] = useState(true); const [submitting, setSubmitting] = useState(false);
  const load = () => api<{ settings: ManualFundingSettings; requests: ManualFundingRequest[] }>("/api/wallet/manual-funding").then((data) => { setSettings(data.settings); setRequests(data.requests); }).catch(() => {}).finally(() => setLoading(false));
  useEffect(() => { api<{ settings: ManualFundingSettings; requests: ManualFundingRequest[] }>("/api/wallet/manual-funding").then((data) => { setSettings(data.settings); setRequests(data.requests); }).catch(() => {}).finally(() => setLoading(false)); }, []);
  async function submit(event: FormEvent) {
    event.preventDefault(); if (!proof) return toast.error("Upload a payment screenshot first."); setSubmitting(true);
    try {
      const form = new FormData(); form.set("amountMinor", String(Math.round(Number(amount) * 100))); form.set("depositorName", depositorName); form.set("transferReference", transferReference); form.set("idempotencyKey", crypto.randomUUID()); form.set("proof", proof);
      const result = await api<{ reference: string; status: string }>("/api/wallet/manual-funding", { method: "POST", body: form });
      toast.success(`Payment proof submitted. Reference: ${result.reference}`); setAmount(""); setDepositorName(""); setTransferReference(""); setProof(null); await load();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Unable to submit payment proof"); } finally { setSubmitting(false); }
  }
  if (loading) return <section className="ui-card manual-funding-unavailable"><LoaderCircle className="animate-spin" size={22} /><div><p className="ui-eyebrow">Bank transfer</p><h2>Loading payment account</h2><p>Checking the available wallet-funding methods.</p></div></section>;
  if (!settings.enabled) return <section className="ui-card manual-funding-unavailable"><span><Building2 size={22} /></span><div><p className="ui-eyebrow">Bank transfer</p><h2>Bank-transfer funding</h2><p>The manual payment account is being configured. Secure online funding remains available above.</p></div></section>;
  return <section className="manual-funding-section">
    <div className="manual-bank-card"><div className="manual-bank-head"><span><Building2 size={20} /></span><div><p className="ui-eyebrow">Bank transfer</p><h2>Transfer to Nextlogs</h2></div></div><div className="manual-bank-details"><p><span>Bank</span><b>{settings.bankName}</b></p><p><span>Account name</span><b>{settings.accountName}</b></p><p><span>Account number</span><b>{settings.accountNumber}</b><button type="button" onClick={() => { void navigator.clipboard.writeText(settings.accountNumber || ""); toast.success("Account number copied"); }}><Copy size={14} /> Copy</button></p></div><div className="manual-bank-note"><ShieldCheck size={16} /><p>{settings.instructions}</p></div></div>
    <form onSubmit={submit} className="ui-card manual-proof-form"><div className="workspace-card-title"><span><FileCheck2 size={16} /></span><div><h2>Submit payment proof</h2><p>Wallet credit happens only after an administrator verifies the transfer.</p></div></div><div className="manual-proof-grid"><label className="ui-label">Amount transferred<div className="wallet-amount-input"><span>₦</span><input required min={(settings.minimumAmountMinor || 10000) / 100} type="number" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" /></div></label><label className="ui-label">Depositor name<input required className="ui-input" value={depositorName} onChange={(event) => setDepositorName(event.target.value)} placeholder="Name used for the transfer" /></label><label className="ui-label">Bank reference (optional)<input className="ui-input" value={transferReference} onChange={(event) => setTransferReference(event.target.value)} placeholder="Transaction reference" /></label><label className="manual-proof-upload"><UploadCloud size={20} /><b>{proof ? proof.name : "Upload payment screenshot"}</b><small>PNG, JPEG or WebP · maximum 5 MB</small><input required type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => setProof(event.target.files?.[0] || null)} /></label></div><button disabled={submitting} className="ui-button-primary mt-5 w-full">{submitting ? <LoaderCircle className="animate-spin" size={16} /> : <UploadCloud size={16} />} Submit for verification</button></form>
    {requests.length > 0 && <div className="ui-card manual-funding-history"><div><p className="ui-eyebrow">Transfer requests</p><h2>Review status</h2></div>{requests.map((item) => <article key={item.reference}><span className={`manual-status ${item.status}`}>{item.status}</span><div><b>{money(item.amountMinor)}</b><small>{item.reference}</small><small>{item.createdAt ? new Date(item.createdAt).toLocaleString() : "Submitted recently"}{item.rejectionReason ? ` · ${item.rejectionReason}` : ""}</small></div></article>)}</div>}
  </section>;
}

type DynamicFundingAccount = { reference: string; amountMinor: number; account: { bankName: string; accountName: string; accountNumber: string } };

function WalletWorkspace() {
  const [balance, setBalance] = useState(0); const [amount, setAmount] = useState(""); const [phone, setPhone] = useState(""); const [loading, setLoading] = useState(false); const [dynamicAccount, setDynamicAccount] = useState<DynamicFundingAccount | null>(null); const [checkingPayment, setCheckingPayment] = useState(false); const [transactionRefreshKey, setTransactionRefreshKey] = useState(0);
  useEffect(() => {
    const reference = new URLSearchParams(window.location.search).get("reference");
    api<{ status: string; credited?: number; reviewRequired?: number }>("/api/wallet/fund/verify", { method: "POST", body: JSON.stringify(reference ? { reference } : {}) })
      .then(async (result) => {
        if (result.status === "successful" || (result.credited || 0) > 0) {
          toast.success(reference ? "Payment confirmed. Your wallet has been credited." : "A confirmed deposit was recovered and credited to your wallet.");
        } else if (reference && result.status === "pending") toast.info("Your payment is still being confirmed.");
        else if (reference && (result.reviewRequired || 0) > 0) toast.info("Your payment is being reviewed securely.");
      })
      .catch((error) => { if (reference) toast.error(error instanceof Error ? error.message : "Unable to confirm payment"); })
      .finally(async () => {
        try { const wallet = await api<{ balanceMinor: number }>("/api/wallet"); setBalance(wallet.balanceMinor); setTransactionRefreshKey(key => key + 1); } catch {}
        if (reference) window.history.replaceState({}, "", window.location.pathname);
      });
  }, []);
  async function copy(value: string) { try { await navigator.clipboard.writeText(value); toast.success("Copied to clipboard"); } catch { toast.error("Unable to copy"); } }
  async function refreshWallet() { try { const wallet = await api<{ balanceMinor: number }>("/api/wallet"); setBalance(wallet.balanceMinor); setTransactionRefreshKey(key => key + 1); return wallet.balanceMinor; } catch { return null; } }
  async function checkPayment() {
    if (checkingPayment) return;
    setCheckingPayment(true);
    const startingBalance = balance;
    try {
      for (let attempt = 0; attempt < 6; attempt += 1) {
        const result = await api<{ status: string; credited?: number }>("/api/wallet/fund/verify", { method: "POST", body: JSON.stringify({}) });
        const refreshedBalance = await refreshWallet();
        if (result.status === "successful" || (result.credited || 0) > 0 || (refreshedBalance !== null && refreshedBalance > startingBalance)) { setDynamicAccount(null); toast.success("Payment confirmed. Your wallet has been credited."); return; }
        if (attempt < 5) await new Promise(resolve => window.setTimeout(resolve, 5000));
      }
      toast.info("Payment is still being confirmed. You can check again shortly.");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Unable to check transaction status"); }
    finally { setCheckingPayment(false); }
  }
  async function fund(event: FormEvent) { event.preventDefault(); setLoading(true); try { const result = await api<DynamicFundingAccount>("/api/wallet/fund", { method: "POST", body: JSON.stringify({ amountMinor: Math.round(Number(amount) * 100), phone }) }); setDynamicAccount(result); toast.success("Temporary transfer account created"); } catch (error) { toast.error(error instanceof Error ? error.message : "Unable to create funding account"); } finally { setLoading(false); } }
  return <><PageHeader eyebrow="Digital wallet" title="Your wallet" copy="Fund securely through a PocketFi temporary account or submit a bank transfer for review." /><section className="wallet-grid"><div className="premium-wallet"><div className="flex items-start justify-between"><div><p>Available balance</p><h2>{money(balance)}</h2></div><WalletCards /></div><div className="mt-auto flex items-end justify-between"><div><small>ACCOUNT HOLDER</small><b>{auth.currentUser?.displayName || "Nextlogs user"}</b></div><span>•••• {auth.currentUser?.uid.slice(-4).toUpperCase() || "0000"}</span></div></div><form onSubmit={fund} className="ui-card p-5 sm:p-6"><p className="ui-eyebrow">Instant funding</p><h2 className="mt-2 text-xl font-black">Pay by bank transfer</h2><p className="mt-2 text-xs text-[var(--muted)]">We will generate a temporary PocketFi account for this exact deposit amount.</p><label className="ui-label mt-6">Amount<div className="wallet-amount-input"><span>₦</span><input required min="100" type="number" value={amount} onChange={event => setAmount(event.target.value)} placeholder="0.00" /></div></label><label className="ui-label mt-5">Phone number<input required value={phone} onChange={event => setPhone(event.target.value)} className="ui-input" inputMode="tel" autoComplete="tel" placeholder="080 0000 0000" /><small className="mt-1 block text-xs text-[var(--muted)]">Required by PocketFi to create the temporary account.</small></label><div className="amount-options mt-3">{[2000, 5000, 10000, 20000].map(value => <button type="button" key={value} onClick={() => setAmount(String(value))} className={amount === String(value) ? "is-selected" : ""}>₦{value.toLocaleString()}</button>)}</div><button disabled={loading} className="ui-button-primary mt-5 w-full">{loading ? <LoaderCircle className="animate-spin" size={16} /> : <Building2 size={16} />} Generate transfer account</button></form></section><ManualFundingPanel /><div className="mt-5"><TransactionsTable kind="all" refreshKey={transactionRefreshKey} /></div>{dynamicAccount && <div className="modal-layer" role="dialog" aria-modal="true" aria-labelledby="dynamic-account-title"><button className="modal-backdrop" onClick={() => !checkingPayment && setDynamicAccount(null)} aria-label="Close transfer instructions" /><div className="modal-card dynamic-account-modal">{checkingPayment ? <div className="py-8 text-center"><LoaderCircle className="mx-auto animate-spin" size={28} /><h2 id="dynamic-account-title" className="mt-4 text-lg font-black">Checking transaction status</h2><p className="mt-2 text-sm leading-6 text-[var(--muted)]">We are waiting for PocketFi to confirm your transfer. This can take a few moments.</p></div> : <><div className="flex items-start justify-between gap-4"><div><p className="ui-eyebrow">PocketFi virtual account</p><h2 id="dynamic-account-title" className="mt-2 text-lg font-black">Transfer exactly {money(dynamicAccount.amountMinor)}</h2></div><button type="button" onClick={() => setDynamicAccount(null)} className="table-filter" aria-label="Close transfer instructions"><X size={16} /></button></div><p className="mt-3 text-sm leading-6 text-[var(--muted)]">Use the details below for this deposit only. Your wallet will be credited automatically after PocketFi confirms the transfer.</p><div className="mt-4 space-y-2"><div className="rounded-xl border border-[var(--line)] p-3"><small className="block text-[var(--muted)]">Bank</small><div className="mt-1 flex items-center justify-between gap-3"><b className="text-base capitalize">{dynamicAccount.account.bankName}</b><button type="button" onClick={() => void copy(dynamicAccount.account.bankName)} className="table-filter" aria-label="Copy bank name"><Copy size={15} /></button></div></div><div className="rounded-xl border border-[var(--line)] p-3"><small className="block text-[var(--muted)]">Account name</small><div className="mt-1 flex items-center justify-between gap-3"><b className="text-base">{dynamicAccount.account.accountName}</b><button type="button" onClick={() => void copy(dynamicAccount.account.accountName)} className="table-filter" aria-label="Copy account name"><Copy size={15} /></button></div></div><div className="rounded-xl border border-[var(--line)] p-3"><small className="block text-[var(--muted)]">Account number</small><div className="mt-1 flex items-center justify-between gap-3"><b className="font-mono text-lg tracking-wide">{dynamicAccount.account.accountNumber}</b><button type="button" onClick={() => void copy(dynamicAccount.account.accountNumber)} className="table-filter" aria-label="Copy account number"><Copy size={15} /></button></div></div></div><div className="compliance-note mt-5"><ShieldCheck size={18} /><div><b>Transfer the exact amount</b><p>Do not reuse this account for another deposit. Reference: {dynamicAccount.reference}</p></div></div><button type="button" onClick={() => void checkPayment()} className="ui-button-primary mt-5 w-full">I have sent the money</button></>}</div></div>}</>;
}

function ServicesWorkspace() {
  const items = [{ title: "Digital marketplace", copy: "Preview numbers, creative assets, templates, and approved digital products.", href: "/dashboard/marketplace", icon: Store }, { title: "AI Video Call · Coming soon", copy: "Connect with an intelligent video assistant from one focused workspace.", href: "/dashboard/ai-video-call", icon: Video }, { title: "Email Flashing · Coming soon", copy: "A verified-sender email workspace is currently in development.", href: "/dashboard/email-flashing", icon: Mail }, { title: "SMS verification", copy: "Rent provider-supported numbers and receive real messages.", href: "/dashboard/sms", icon: MessageSquareText }, { title: "Airtime recharge", copy: "Top up MTN, Airtel, Glo and 9mobile numbers.", href: "/dashboard/airtime", icon: PhoneCall }, { title: "Mobile data", copy: "Browse live network bundles and complete checkout.", href: "/dashboard/data", icon: Wifi }, { title: "Electricity bills", copy: "Validate meters and pay supported Nigerian DISCOs.", href: "/dashboard/electricity", icon: Bolt }, { title: "Cable TV", copy: "Verify a smartcard and choose an available subscription.", href: "/dashboard/cable", icon: Tv }, { title: "Wallet funding", copy: "Add money securely using PocketFi verification.", href: "/dashboard/wallet", icon: WalletCards }];
  return <><PageHeader eyebrow="Service centre" title="Everything in one place" copy="Choose a service and complete it through a focused, secure flow." /><div className="services-gallery">{items.map(({ title, copy, href, icon: Icon }, index) => <Link href={href} key={title} className="service-gallery-card"><span className={index % 2 ? "rose" : "blue"}><Icon size={22} /></span><div><h2>{title}</h2><p>{copy}</p></div><ChevronRight size={18} /></Link>)}</div></>;
}

function ProfileOrSupport({ type }: { type: "profile" | "support" }) {
  const support = type === "support";
  return <><PageHeader eyebrow={support ? "Help centre" : "Account settings"} title={support ? "How can we help?" : "Profile & security"} copy={support ? "Tell us what happened and include a transaction reference when available." : "Keep your personal details and account security current."} /><div className="grid items-start gap-5 xl:grid-cols-[1fr_320px]"><section className="ui-card p-5 sm:p-7"><div className="workspace-card-title"><span>{support ? <LifeBuoy size={16} /> : <UserRound size={16} />}</span><div><h2>{support ? "Submit a support request" : "Personal information"}</h2><p>{support ? "Our team will use these details to investigate." : "Details connected to your Firebase account."}</p></div></div><div className="mt-6 grid gap-5 sm:grid-cols-2"><label className="ui-label">{support ? "Subject" : "Full name"}<input className="ui-input" defaultValue={support ? "" : auth.currentUser?.displayName || ""} placeholder={support ? "What can we help with?" : "Your full name"} /></label><label className="ui-label">{support ? "Transaction reference (optional)" : "Email address"}<input className="ui-input" defaultValue={support ? "" : auth.currentUser?.email || ""} disabled={!support} placeholder={support ? "NVR-..." : "you@example.com"} /></label></div>{support && <label className="ui-label mt-5">Message<textarea className="ui-input min-h-36" placeholder="Describe the issue in detail…" /></label>} {!support && <label className="ui-label mt-5">Phone number<input className="ui-input" placeholder="080 0000 0000" /></label>}<button onClick={() => toast.success(support ? "Support form is ready for backend ticket integration." : "Profile form is ready for Firestore profile updates.")} className="ui-button-primary mt-6">{support ? <Send size={15} /> : <ShieldCheck size={15} />}{support ? "Submit request" : "Save changes"}</button></section><aside className="space-y-4"><div className="ui-card p-5"><span className="dash-icon-blue"><ShieldCheck size={18} /></span><h3 className="mt-5 text-sm font-black">Account security</h3><p className="mt-2 text-xs leading-5 text-[var(--muted)]">Authentication is protected by Firebase and server-verified session tokens.</p></div><div className="ui-card p-5"><span className="dash-icon-blue"><Mail size={18} /></span><h3 className="mt-5 text-sm font-black">Email support</h3><p className="mt-2 text-xs leading-5 text-[var(--muted)]">Include the exact transaction reference for faster investigation.</p></div></aside></div></>;
}

export function CustomerWorkspace({ section = "services" }: { section?: string }) {
  if (section === "sms") return <SmsWorkspace />;
  if (section === "airtime" || section === "data" || section === "electricity" || section === "cable") return <VtuServiceWorkspace type={section} />;
  if (section === "wallet") return <WalletWorkspace />;
  if (section === "transactions") return <><PageHeader eyebrow="Account activity" title="Transactions" copy="Every wallet credit, purchase, provider outcome, and refund in one searchable ledger." /><TransactionsTable kind="all" /></>;
  if (section === "notifications") return <><PageHeader eyebrow="Notification centre" title="Updates that matter" copy="Payment confirmations, service updates, and security notices will appear here." /><section className="ui-card"><EmptyState icon={Bell} title="You're all caught up" copy="There are no new notifications for your account." /></section></>;
  if (section === "profile" || section === "support") return <ProfileOrSupport type={section} />;
  return <ServicesWorkspace />;
}
