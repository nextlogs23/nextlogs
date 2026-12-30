import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { adminDb } from "./firebase-admin";
import { findStreamingPackage, STREAMING_PACKAGES } from "@/lib/streaming-packages";

export type StreamingAccess = {
  active: boolean;
  running: boolean;
  packageId: string | null;
  packageLabel: string | null;
  expiresAt: string | null;
  remainingSeconds: number;
};

const inactive: StreamingAccess = {
  active: false,
  running: false,
  packageId: null,
  packageLabel: null,
  expiresAt: null,
  remainingSeconds: 0,
};

function toDate(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Timestamp) return value.toDate();
  if (typeof value === "object" && "toDate" in value && typeof (value as { toDate: unknown }).toDate === "function") {
    return (value as { toDate: () => Date }).toDate();
  }
  if (typeof value === "string" || typeof value === "number") {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  return null;
}

function storedRemainingSeconds(data: Record<string, unknown>, now = Date.now()) {
  if (typeof data.remainingSeconds === "number" && Number.isFinite(data.remainingSeconds)) {
    const stored = Math.max(0, Math.floor(data.remainingSeconds));
    if (data.state === "running") {
      const startedAt = toDate(data.startedAt);
      if (startedAt) return Math.max(0, stored - Math.floor((now - startedAt.getTime()) / 1000));
    }
    return stored;
  }

  // Backward compatibility for access records created before pause/resume timing.
  const legacyExpiry = toDate(data.expiresAt);
  return legacyExpiry ? Math.max(0, Math.floor((legacyExpiry.getTime() - now) / 1000)) : 0;
}

function packageIdFrom(data: Record<string, unknown>) {
  return typeof data.packageId === "string" ? data.packageId : null;
}

function accessFromData(data: Record<string, unknown>, now = Date.now()): StreamingAccess {
  const remainingSeconds = storedRemainingSeconds(data, now);
  const packageId = packageIdFrom(data);
  if (remainingSeconds <= 0) return { ...inactive, packageId };

  const running = data.state === "running";
  const pkg = findStreamingPackage(packageId);
  return {
    active: true,
    running,
    packageId,
    packageLabel: pkg?.label ?? (typeof data.packageLabel === "string" ? data.packageLabel : null),
    expiresAt: running ? new Date(now + remainingSeconds * 1000).toISOString() : null,
    remainingSeconds,
  };
}

export async function getStreamingAccess(uid: string): Promise<StreamingAccess> {
  const snapshot = await adminDb().collection("streamingAccess").doc(uid).get();
  if (!snapshot.exists) return inactive;
  return accessFromData(snapshot.data() ?? {});
}

export async function streamingRemainingSeconds(uid: string) {
  return (await getStreamingAccess(uid)).remainingSeconds;
}

export async function startStreamingSession(uid: string) {
  const ref = adminDb().collection("streamingAccess").doc(uid);
  await adminDb().runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists) throw Object.assign(new Error("Please buy a streaming package with your wallet balance to start an AI video call."), { status: 402 });
    const data = snapshot.data() ?? {};
    const remainingSeconds = storedRemainingSeconds(data);
    if (remainingSeconds <= 0) throw Object.assign(new Error("Your streaming package has no time remaining."), { status: 402 });
    if (data.state === "running") return;
    transaction.set(ref, {
      state: "running",
      remainingSeconds,
      startedAt: FieldValue.serverTimestamp(),
      expiresAt: null,
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
  });
  return getStreamingAccess(uid);
}

export async function stopStreamingSession(uid: string) {
  const ref = adminDb().collection("streamingAccess").doc(uid);
  await adminDb().runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists) return;
    const data = snapshot.data() ?? {};
    const remainingSeconds = storedRemainingSeconds(data);
    transaction.set(ref, {
      state: "ready",
      remainingSeconds,
      startedAt: null,
      expiresAt: null,
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
  });
  return getStreamingAccess(uid);
}

export { STREAMING_PACKAGES, storedRemainingSeconds };
