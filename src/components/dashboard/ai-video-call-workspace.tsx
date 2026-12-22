"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, CircleStop, LoaderCircle, Mic, Play, ShieldCheck, Sparkles, Video } from "lucide-react";
import { api } from "@/lib/api-client";

type XmaxRealtimeManager = {
  createLocalCameraStream: (options: unknown) => Promise<{ videoTrack: unknown }>;
  startGeneration: (options: { localStream: unknown; context: unknown }) => Promise<{ videoTrack: unknown }>;
  close: () => Promise<void>;
};
type XmaxVideoView = { attach: (container: HTMLElement) => void; detach: () => void; localTrack?: unknown; remoteTrack?: unknown };

type XmaxSdk = {
  CameraPosition: { front: unknown };
  RealtimeCamera: { position: (position: unknown) => unknown };
  RealtimeConfiguration: new (options: { model: unknown }) => unknown;
  RealtimeContext: new (options: { prompt: string }) => unknown;
  RealtimeMicrophone: { systemDefault: unknown };
  RealtimeModel: { x2_2: unknown };
  XmaxClient: new (configuration: unknown) => { createRealtimeManager: (configuration: unknown) => XmaxRealtimeManager };
  XmaxConfiguration: new (options: { apiKey: string; environment: unknown }) => unknown;
  XmaxEnvironment: { global: unknown };
  XmaxRealtimeDualVideoView: new () => XmaxVideoView;
};

export function AiVideoCallWorkspace() {
  const videoContainer = useRef<HTMLDivElement>(null);
  const manager = useRef<XmaxRealtimeManager | null>(null);
  const videoView = useRef<XmaxVideoView | null>(null);
  const [prompt, setPrompt] = useState("Create a polished, professional AI video-call look with a clean virtual background.");
  const [status, setStatus] = useState<"idle" | "starting" | "live" | "stopping">("idle");
  const [error, setError] = useState("");

  async function stopCall() {
    if (!manager.current) return;
    setStatus("stopping");
    try {
      await manager.current.close();
    } finally {
      videoView.current?.detach();
      manager.current = null;
      videoView.current = null;
      setStatus("idle");
    }
  }

  async function startCall() {
    if (!videoContainer.current || status !== "idle") return;
    setStatus("starting");
    setError("");
    try {
      const { temporaryApiKey } = await api<{ temporaryApiKey: string }>("/api/xmax/realtime-key", { method: "POST" });
      const sdk = await import("@xmaxai/web-sdk") as unknown as XmaxSdk;
      const client = new sdk.XmaxClient(new sdk.XmaxConfiguration({ apiKey: temporaryApiKey, environment: sdk.XmaxEnvironment.global }));
      const realtime = client.createRealtimeManager(new sdk.RealtimeConfiguration({ model: sdk.RealtimeModel.x2_2 }));
      const view = new sdk.XmaxRealtimeDualVideoView();
      view.attach(videoContainer.current);
      videoView.current = view;
      manager.current = realtime;

      const localStream = await realtime.createLocalCameraStream({
        camera: sdk.RealtimeCamera.position(sdk.CameraPosition.front),
        microphone: sdk.RealtimeMicrophone.systemDefault,
      });
      view.localTrack = localStream.videoTrack;
      setStatus("live");
      const remoteStream = await realtime.startGeneration({
        localStream,
        context: new sdk.RealtimeContext({ prompt: prompt.trim() || "Create a polished AI video-call look." }),
      });
      view.remoteTrack = remoteStream.videoTrack;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to start the XMAX AI video call.");
      await stopCall();
    }
  }

  useEffect(() => () => { void manager.current?.close(); videoView.current?.detach(); }, []);

  return (
    <main className="space-y-5">
      <header className="workspace-heading">
        <div>
          <p className="ui-eyebrow">XMAX AI · Realtime video</p>
          <h1>AI Video Call</h1>
          <p>Start a secure browser session and transform your live camera feed in real time.</p>
        </div>
        <Link href="/dashboard/services" className="ui-button-secondary"><ArrowLeft size={15} /> Services</Link>
      </header>

      <section className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="ui-card overflow-hidden p-3 sm:p-4">
          <div ref={videoContainer} className="relative min-h-[320px] overflow-hidden rounded-2xl bg-[#071a2a] sm:min-h-[500px]">
            {status === "idle" && <div className="absolute inset-0 grid place-items-center p-6 text-center text-white"><div><span className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-[#0d5d91] text-[#8fddff]"><Video size={30} /></span><h2 className="mt-5 text-xl font-black">Ready for your live session</h2><p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-[#a9c6d9]">Allow camera and microphone access when your browser asks. XMAX will render the realtime result here.</p></div></div>}
            {(status === "starting" || status === "stopping") && <div className="absolute inset-0 z-10 grid place-items-center bg-[#071a2a]/90 text-center text-white"><div><LoaderCircle className="mx-auto animate-spin" size={30} /><p className="mt-4 text-sm font-bold">{status === "starting" ? "Connecting to XMAX AI…" : "Ending session…"}</p></div></div>}
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <span className={`ui-badge ${status === "live" ? "text-emerald-600" : ""}`}><i className={`mr-1 inline-block h-2 w-2 rounded-full ${status === "live" ? "bg-emerald-500" : "bg-slate-400"}`} />{status === "live" ? "Live session" : "Not connected"}</span>
            {status === "live" ? <button type="button" onClick={() => void stopCall()} className="ui-button-secondary"><CircleStop size={15} /> End call</button> : <button type="button" onClick={() => void startCall()} disabled={status !== "idle"} className="ui-button-primary"><Play size={15} /> Start AI video call</button>}
          </div>
        </div>

        <aside className="space-y-4">
          <section className="ui-card p-5">
            <div className="workspace-card-title"><span><Sparkles size={16} /></span><div><h2>Session direction</h2><p>Describe the look you want XMAX to create.</p></div></div>
            <label className="ui-label mt-5">Prompt<textarea className="ui-input min-h-28" value={prompt} onChange={(event) => setPrompt(event.target.value)} disabled={status !== "idle"} /></label>
          </section>
          <section className="ui-card p-5"><div className="flex items-start gap-3"><ShieldCheck className="mt-0.5 shrink-0 text-emerald-600" size={18} /><div><h3 className="text-sm font-black">Private session credentials</h3><p className="mt-2 text-xs leading-5 text-[var(--muted)]">Nextlogs issues a short-lived XMAX key only after authentication. The permanent provider key stays on the server.</p></div></div><div className="mt-4 flex items-center gap-2 text-xs font-bold text-[var(--muted)]"><Mic size={14} /> Camera and microphone required</div></section>
          {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs leading-5 text-red-700">{error}</div>}
        </aside>
      </section>
    </main>
  );
}
