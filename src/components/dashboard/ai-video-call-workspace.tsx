"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, ChevronDown, CircleStop, Clock, ImagePlus, LoaderCircle, Maximize2, Mic, Minimize2, Play, ShieldCheck, Sparkles, Video, WalletCards, X } from "lucide-react";
import { api } from "@/lib/api-client";
import { STREAMING_PACKAGES, type StreamingPackage } from "@/lib/streaming-packages";

const money = (minor = 0) => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN" }).format(minor / 100);

type StreamingAccessState = {
  active: boolean;
  running: boolean;
  packageId: string | null;
  packageLabel: string | null;
  expiresAt: string | null;
  remainingSeconds: number;
};
type StreamingStatusResponse = { access: StreamingAccessState; balanceMinor: number; packages: StreamingPackage[] };

type XmaxRealtimeManager = {
  createLocalCameraStream: (options: { videoFormat?: unknown; camera?: unknown; microphone?: unknown }) => Promise<{ videoTrack: unknown }>;
  startGeneration: (options: { localStream: unknown; context: unknown }) => Promise<{ videoTrack: unknown }>;
  close: () => Promise<void>;
  setStateListener: (listener?: (state: { connectionState?: string; reason?: { kind?: string; error?: { code?: string; message?: string } } }) => void) => Promise<void>;
};
type XmaxVideoView = { attach: (container: HTMLElement) => void; detach: () => void; element?: HTMLDivElement; localTrack?: unknown; remoteTrack?: unknown };
type XmaxStoredFile = { url: string };

type XmaxSdk = {
  CameraPosition: { front: unknown };
  RealtimeCameraFormat: { resolution1920x1080: unknown };
  RealtimeCamera: { position: (position: unknown) => unknown };
  RealtimeConfiguration: new (options: { model: unknown }) => unknown;
  RealtimeContext: new (options: { prompt: string; referencePath?: string }) => unknown;
  RealtimeMicrophone: { systemDefault: unknown };
  RealtimeModel: { x2_2: unknown };
  XmaxClient: new (configuration: unknown) => { createRealtimeManager: (configuration: unknown) => XmaxRealtimeManager; createStorageService: () => { uploadImage: (options: { data: Blob; fileName: string; contentType?: string }) => Promise<XmaxStoredFile> } };
  XmaxConfiguration: new (options: { apiKey: string; environment: unknown }) => unknown;
  XmaxEnvironment: { global: unknown };
  XmaxRealtimeDualVideoView: new () => XmaxVideoView;
};

export function AiVideoCallWorkspace() {
  const videoContainer = useRef<HTMLDivElement>(null);
  const manager = useRef<XmaxRealtimeManager | null>(null);
  const videoView = useRef<XmaxVideoView | null>(null);
  const [prompt, setPrompt] = useState("Create a polished, professional AI video-call look with a clean virtual background.");
  const [referenceImage, setReferenceImage] = useState<File | null>(null);
  const [referencePreview, setReferencePreview] = useState("");
  const [imageError, setImageError] = useState("");
  const [status, setStatus] = useState<"idle" | "starting" | "live" | "stopping">("idle");
  const [error, setError] = useState("");
  const [access, setAccess] = useState<StreamingAccessState | null>(null);
  const [balanceMinor, setBalanceMinor] = useState(0);
  const [accessLoading, setAccessLoading] = useState(true);
  const [buyingId, setBuyingId] = useState("");
  const [notice, setNotice] = useState("");
  const [nowTick, setNowTick] = useState(() => new Date().getTime());
  const [packagesOpen, setPackagesOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const accessActive = access?.active ?? false;
  const remainingSeconds = access?.running && access.expiresAt
    ? Math.max(0, Math.floor((new Date(access.expiresAt).getTime() - nowTick) / 1000))
    : access?.remainingSeconds ?? 0;
  const hasAccess = accessActive && remainingSeconds > 0;

  function formatRemaining(totalSeconds: number) {
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    const mm = String(minutes).padStart(2, "0");
    const ss = String(seconds).padStart(2, "0");
    return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  async function refreshAccess() {
    try {
      const data = await api<StreamingStatusResponse>("/api/xmax/streaming-access");
      setAccess(data.access);
      setBalanceMinor(data.balanceMinor);
      setNowTick(new Date().getTime());
      return data;
    } catch {
      return null;
    } finally {
      setAccessLoading(false);
    }
  }

  async function buyPackage(pkg: StreamingPackage) {
    if (buyingId) return;
    setBuyingId(pkg.id);
    setError("");
    setNotice("");
    try {
      const data = await api<{ access: StreamingAccessState; balanceMinor: number }>("/api/xmax/streaming-access/purchase", {
        method: "POST",
        body: JSON.stringify({ packageId: pkg.id }),
      });
      setAccess(data.access);
      setBalanceMinor(data.balanceMinor);
      setNowTick(new Date().getTime());
      // Re-read the no-store endpoint so the Start button immediately reflects
      // the transaction committed by the server, even if the purchase response
      // raced with another access refresh.
      await refreshAccess();
      setNotice(`Streaming package activated: ${pkg.label}. You can start your AI video call now.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to complete the purchase.");
      void refreshAccess();
    } finally {
      setBuyingId("");
    }
  }

  function chooseReferenceImage(file?: File) {
    setImageError("");
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setImageError("Please choose an image file.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setImageError("Please choose an image smaller than 10 MB.");
      return;
    }
    setReferenceImage(file);
    setReferencePreview(URL.createObjectURL(file));
  }

  function clearReferenceImage() {
    setReferenceImage(null);
    setReferencePreview("");
    setImageError("");
  }

  async function stopCall() {
    const activeManager = manager.current;
    const activeView = videoView.current;
    manager.current = null;
    videoView.current = null;
    if (!activeManager && !activeView) {
      setStatus("idle");
      return;
    }
    if (activeManager) setStatus("stopping");
    try {
      await activeManager?.close();
      const data = await api<{ access: StreamingAccessState }>("/api/xmax/streaming-access/stop", { method: "POST" });
      setAccess(data.access);
    } catch {
      // The session may already be closed; always detach the view below.
    } finally {
      activeView?.detach();
      setStatus("idle");
    }
  }

  async function startCall() {
    if (!videoContainer.current || status !== "idle") return;
    setStatus("starting");
    setError("");
    setNotice("");
    let sessionStarted = false;
    let realtime: XmaxRealtimeManager | null = null;
    let view: XmaxVideoView | null = null;
    let permissionStream: MediaStream | null = null;
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Camera and microphone access is unavailable. Open Nextlogs in a secure, up-to-date browser.");
      }
      try {
        // Ask for browser permission before starting the paid timer. The SDK
        // will request/use the same granted devices during session setup.
        permissionStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      } catch (caught) {
        const mediaError = caught as { name?: string };
        if (mediaError.name === "NotAllowedError" || mediaError.name === "PermissionDeniedError") {
          throw new Error("Camera and microphone access was blocked. Allow both permissions in your browser settings, then try again.");
        }
        if (mediaError.name === "NotFoundError") {
          throw new Error("No camera or microphone was found. Connect both devices and try again.");
        }
        throw new Error("Unable to access your camera and microphone. Check your browser permissions and try again.");
      } finally {
        permissionStream?.getTracks().forEach((track) => track.stop());
        permissionStream = null;
      }
      // The server transaction is the source of truth: it validates the paid
      // balance and starts the countdown atomically. Avoid a separate client
      // refresh here, which can be stale or fail while the entitlement exists.
      const started = await api<{ access: StreamingAccessState }>("/api/xmax/streaming-access/start", { method: "POST" });
      if (!started.access.active || started.access.remainingSeconds <= 0) {
        throw new Error("Please buy a streaming package with your wallet balance to start an AI video call.");
      }
      setAccess(started.access);
      sessionStarted = true;
      const { temporaryApiKey } = await api<{ temporaryApiKey: string }>("/api/xmax/realtime-key", { method: "POST" });
      if (!temporaryApiKey) throw new Error("Unable to obtain a session key. Please try again.");
      const sdk = await import("@xmaxai/web-sdk") as unknown as XmaxSdk;
      const client = new sdk.XmaxClient(new sdk.XmaxConfiguration({ apiKey: temporaryApiKey, environment: sdk.XmaxEnvironment.global }));
      const referencePath = referenceImage ? (await client.createStorageService().uploadImage({ data: referenceImage, fileName: referenceImage.name, contentType: referenceImage.type })).url : undefined;
      realtime = client.createRealtimeManager(new sdk.RealtimeConfiguration({ model: sdk.RealtimeModel.x2_2 }));
      view = new sdk.XmaxRealtimeDualVideoView();
      view.attach(videoContainer.current);
      // The SDK root element has no width/height (its local/remote children are
      // absolutely positioned), so it collapses to 0 height and the video is
      // invisible. Stretch it to fill the stage.
      if (view.element) {
        view.element.style.width = "100%";
        view.element.style.height = "100%";
        view.element.style.display = "block";
      }
      videoView.current = view;
      manager.current = realtime;
      await realtime.setStateListener((state) => {
        if (manager.current !== realtime) return;
        if (state.reason?.kind === "failure") {
          const failure = state.reason.error;
          setError(failure?.message ? `${failure.code ? `${failure.code}: ` : ""}${failure.message}` : "The video session failed. Please try again.");
          void stopCall();
        } else if (state.connectionState === "Generating" || state.connectionState === "Starting") {
          setStatus("live");
        }
      });

      const localStream = await realtime.createLocalCameraStream({
        // Explicit landscape preset supported by x2_2 (see SDK README/quickstart).
        // Omitting it fell back to a portrait default that mismatched this landscape stage.
        videoFormat: sdk.RealtimeCameraFormat.resolution1920x1080,
        camera: sdk.RealtimeCamera.position(sdk.CameraPosition.front),
        microphone: sdk.RealtimeMicrophone.systemDefault,
      });
      view.localTrack = localStream.videoTrack;
      const remoteStream = await realtime.startGeneration({
        localStream,
        context: new sdk.RealtimeContext({ prompt: prompt.trim() || "Create a polished AI video-call look.", referencePath }),
      });
      view.remoteTrack = remoteStream.videoTrack;
      setStatus("live");
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Unable to start the AI video call.";
      console.error("[ai-video-call] start failed", caught);
      setError(message);
      // Always reset refs/status, even when the failure happened before a
      // manager existed (key request or upload). Previously stopCall()
      // returned early in that case, leaving the page stuck on
      // "Connecting…" with Start disabled forever.
      if (manager.current === realtime) manager.current = null;
      if (videoView.current === view) videoView.current = null;
      try {
        await realtime?.close();
      } catch {
        // Ignore: cleanup below still resets the UI.
      } finally {
        if (sessionStarted) {
          try {
            const stopped = await api<{ access: StreamingAccessState }>("/api/xmax/streaming-access/stop", { method: "POST" });
            setAccess(stopped.access);
          } catch {
            void refreshAccess();
          }
        }
        view?.detach();
        setStatus("idle");
        void refreshAccess();
      }
    }
  }

  async function toggleFullscreen() {
    const container = videoContainer.current;
    if (!container) return;
    try {
      if (document.fullscreenElement === container) {
        await document.exitFullscreen();
      } else {
        await container.requestFullscreen();
      }
    } catch {
      setError("Fullscreen mode is not available in this browser.");
    }
  }

  useEffect(() => () => {
    const activeManager = manager.current;
    const activeView = videoView.current;
    manager.current = null;
    videoView.current = null;
    void activeManager?.close().catch(() => {});
    if (activeManager) void api("/api/xmax/streaming-access/stop", { method: "POST" }).catch(() => {});
    activeView?.detach();
  }, []);
  useEffect(() => () => { if (referencePreview) URL.revokeObjectURL(referencePreview); }, [referencePreview]);
  useEffect(() => { void refreshAccess(); }, []);
  useEffect(() => {
    const syncFullscreen = () => setIsFullscreen(document.fullscreenElement === videoContainer.current);
    document.addEventListener("fullscreenchange", syncFullscreen);
    return () => document.removeEventListener("fullscreenchange", syncFullscreen);
  }, []);
  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(new Date().getTime()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  // When the paid window runs out mid-call, end the session.
  useEffect(() => {
    if (status === "live" && access?.expiresAt && remainingSeconds <= 0) {
      setError("Your streaming package has expired. Please buy another package to continue.");
      void stopCall();
    }
  }, [status, remainingSeconds, access?.expiresAt]);

  return (
    <main className="space-y-5">
      <header className="workspace-heading">
        <div>
          <p className="ui-eyebrow">Realtime video</p>
          <h1>AI Video Call</h1>
          <p>Start a secure browser session and transform your live camera feed in real time.</p>
        </div>
        <Link href="/dashboard/services" className="ui-button-secondary"><ArrowLeft size={15} /> Services</Link>
      </header>

      <section className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="ui-card overflow-hidden p-3 sm:p-4">
          <div ref={videoContainer} className="relative h-[320px] overflow-hidden rounded-2xl bg-[#071a2a] sm:h-[500px] fullscreen:h-screen fullscreen:w-screen fullscreen:rounded-none">
            <button type="button" onClick={() => void toggleFullscreen()} className="absolute right-3 top-3 z-20 grid h-10 w-10 place-items-center rounded-xl border border-white/20 bg-black/45 text-white backdrop-blur transition hover:bg-black/70" aria-label={isFullscreen ? "Exit fullscreen" : "View video fullscreen"} title={isFullscreen ? "Exit fullscreen" : "View video fullscreen"}>
              {isFullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
            </button>
            {isFullscreen && <button type="button" onClick={() => void document.exitFullscreen()} className="absolute right-16 top-3 z-20 grid h-10 w-10 place-items-center rounded-xl border border-white/20 bg-black/45 text-white backdrop-blur transition hover:bg-black/70" aria-label="Close fullscreen" title="Close fullscreen"><X size={19} /></button>}
            {status === "idle" && <div className="absolute inset-0 grid place-items-center p-6 text-center text-white"><div><span className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-[#0d5d91] text-[#8fddff]"><Video size={30} /></span><h2 className="mt-5 text-xl font-black">Ready for your live session</h2><p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-[#a9c6d9]">Allow camera and microphone access when your browser asks. Your realtime result will appear here.</p>{error && <p className="mx-auto mt-4 max-w-md rounded-xl border border-red-300/40 bg-red-950/50 px-4 py-3 text-left text-xs font-bold leading-5 text-red-100">{error}</p>}</div></div>}
            {(status === "starting" || status === "stopping") && <div className="absolute inset-0 z-10 grid place-items-center bg-[#071a2a]/90 text-center text-white"><div><LoaderCircle className="mx-auto animate-spin" size={30} /><p className="mt-4 text-sm font-bold">{status === "starting" ? "Connecting to the video service…" : "Ending session…"}</p></div></div>}
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <span className={`ui-badge ${status === "live" ? "text-emerald-600" : ""}`}><i className={`mr-1 inline-block h-2 w-2 rounded-full ${status === "live" ? "bg-emerald-500" : "bg-slate-400"}`} />{status === "live" ? "Live session" : "Not connected"}</span>
            {status === "live" ? <button type="button" onClick={() => void stopCall()} className="ui-button-secondary"><CircleStop size={15} /> End call</button> : <button type="button" onClick={() => void startCall()} disabled={status !== "idle"} className="ui-button-primary"><Play size={15} />{hasAccess ? "Start AI video call" : "Check package and start"}</button>}
          </div>
          {hasAccess && (
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-700">
              <Clock size={14} /> {access?.packageLabel ? `${access.packageLabel} active · ` : ""}Time remaining: {formatRemaining(remainingSeconds)}
            </div>
          )}
          {notice && <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-700"><Check size={14} /> {notice}</div>}
        </div>

        <aside className="space-y-4">
          <section className="ui-card p-5">
            <div className="workspace-card-title"><span><Sparkles size={16} /></span><div><h2>Session direction</h2><p>Describe the look you want the video service to create.</p></div></div>
            <label className="ui-label mt-5">Prompt<textarea className="ui-input min-h-28" value={prompt} onChange={(event) => setPrompt(event.target.value)} disabled={status !== "idle"} /></label>
            <div className="ui-label mt-5">Reference picture
              {referencePreview ? <div className="relative mt-2 overflow-hidden rounded-xl border border-[var(--line)]"><img src={referencePreview} alt="Selected reference" className="h-40 w-full object-cover" /><button type="button" onClick={clearReferenceImage} disabled={status !== "idle"} className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-lg bg-black/65 text-white" aria-label="Remove reference picture"><X size={15} /></button></div> : <label className="mt-2 flex min-h-28 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--line)] bg-[var(--surface-soft)] p-4 text-center text-[var(--muted)] transition hover:border-[var(--brand)]"><ImagePlus size={24} /><span className="text-xs font-bold">Upload a reference picture</span><small className="text-[10px]">PNG, JPG or WEBP · up to 10 MB</small><input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(event) => chooseReferenceImage(event.target.files?.[0])} disabled={status !== "idle"} /></label>}
              {imageError && <small className="mt-2 block text-xs text-red-600">{imageError}</small>}
            </div>
          </section>
          <section className="ui-card p-5"><div className="flex items-start gap-3"><ShieldCheck className="mt-0.5 shrink-0 text-emerald-600" size={18} /><div><h3 className="text-sm font-black">Private session credentials</h3><p className="mt-2 text-xs leading-5 text-[var(--muted)]">Nextlogs issues a short-lived session key only after authentication. The permanent provider key stays on the server.</p></div></div><div className="mt-4 flex items-center gap-2 text-xs font-bold text-[var(--muted)]"><Mic size={14} /> Camera and microphone required</div></section>
          <button type="button" onClick={() => setPackagesOpen((open) => !open)} className="ui-card flex w-full items-center justify-between gap-4 p-5 text-left transition hover:border-[var(--brand)]">
            <span className="flex min-w-0 items-center gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[color-mix(in_srgb,var(--brand)_11%,var(--surface))] text-[var(--brand)]"><WalletCards size={17} /></span><span className="min-w-0"><b className="block text-sm font-black">Streaming packages</b><small className="mt-1 block text-xs font-normal leading-5 text-[var(--muted)]">View prices and unlock more call time.</small></span></span>
            <span className="flex shrink-0 items-center gap-2 rounded-lg border border-[var(--line)] px-3 py-2 text-xs font-black text-[var(--brand)]">{packagesOpen ? "Hide prices" : "View prices"}<ChevronDown size={16} className={packagesOpen ? "rotate-180 transition-transform" : "transition-transform"} /></span>
          </button>
          {packagesOpen && <section className="ui-card p-5">
            <div className="flex items-center justify-between rounded-xl bg-[var(--surface-soft)] px-4 py-3 text-xs font-bold"><span className="text-[var(--muted)]">Wallet balance</span><span>{money(balanceMinor)}</span></div>
            {accessLoading ? <p className="mt-4 flex items-center gap-2 text-xs font-bold text-[var(--muted)]"><LoaderCircle className="animate-spin" size={14} /> Checking your packages…</p> : <div className="mt-4 grid gap-3">{STREAMING_PACKAGES.map((pkg) => { const affordable = balanceMinor >= pkg.priceMinor; const isCurrent = access?.packageId === pkg.id && hasAccess; return <div key={pkg.id} className={`rounded-xl border p-4 ${isCurrent ? "border-emerald-300 bg-emerald-50" : "border-[var(--line)]"}`}><div className="flex items-start justify-between gap-3"><div><p className="text-sm font-black">{pkg.label}</p><p className="mt-1 text-xs font-bold text-[var(--muted)]">{money(pkg.priceMinor)}{isCurrent ? " · Active" : ""}</p></div><button type="button" onClick={() => void buyPackage(pkg)} disabled={Boolean(buyingId) || status === "live"} className="ui-button-primary shrink-0 px-3 py-2 text-xs">{buyingId === pkg.id ? <LoaderCircle className="animate-spin" size={14} /> : isCurrent ? "Buy more time" : "Buy"}</button></div>{!affordable && !isCurrent && <p className="mt-2 text-[10px] text-[var(--muted)]">Top up your wallet to buy this package.</p>}</div>; })}</div>}
            <p className="mt-4 text-xs leading-5 text-[var(--muted)]">Not enough balance? <Link href="/dashboard/wallet" className="font-bold text-[var(--brand)]">Fund your wallet</Link> first, then come back to buy a package.</p>
          </section>}
          {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs leading-5 text-red-700">{error}</div>}
        </aside>
      </section>
    </main>
  );
}
