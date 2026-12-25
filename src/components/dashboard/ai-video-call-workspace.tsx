"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, CircleStop, ImagePlus, LoaderCircle, Mic, Play, ShieldCheck, Sparkles, Video, X } from "lucide-react";
import { api } from "@/lib/api-client";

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
    let realtime: XmaxRealtimeManager | null = null;
    let view: XmaxVideoView | null = null;
    try {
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
        view?.detach();
        setStatus("idle");
      }
    }
  }

  useEffect(() => () => {
    const activeManager = manager.current;
    const activeView = videoView.current;
    manager.current = null;
    videoView.current = null;
    void activeManager?.close().catch(() => {});
    activeView?.detach();
  }, []);
  useEffect(() => () => { if (referencePreview) URL.revokeObjectURL(referencePreview); }, [referencePreview]);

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
          <div ref={videoContainer} className="relative h-[320px] overflow-hidden rounded-2xl bg-[#071a2a] sm:h-[500px]">
            {status === "idle" && <div className="absolute inset-0 grid place-items-center p-6 text-center text-white"><div><span className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-[#0d5d91] text-[#8fddff]"><Video size={30} /></span><h2 className="mt-5 text-xl font-black">Ready for your live session</h2><p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-[#a9c6d9]">Allow camera and microphone access when your browser asks. Your realtime result will appear here.</p></div></div>}
            {(status === "starting" || status === "stopping") && <div className="absolute inset-0 z-10 grid place-items-center bg-[#071a2a]/90 text-center text-white"><div><LoaderCircle className="mx-auto animate-spin" size={30} /><p className="mt-4 text-sm font-bold">{status === "starting" ? "Connecting to the video service…" : "Ending session…"}</p></div></div>}
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <span className={`ui-badge ${status === "live" ? "text-emerald-600" : ""}`}><i className={`mr-1 inline-block h-2 w-2 rounded-full ${status === "live" ? "bg-emerald-500" : "bg-slate-400"}`} />{status === "live" ? "Live session" : "Not connected"}</span>
            {status === "live" ? <button type="button" onClick={() => void stopCall()} className="ui-button-secondary"><CircleStop size={15} /> End call</button> : <button type="button" onClick={() => void startCall()} disabled={status !== "idle"} className="ui-button-primary"><Play size={15} /> Start AI video call</button>}
          </div>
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
          {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs leading-5 text-red-700">{error}</div>}
        </aside>
      </section>
    </main>
  );
}
