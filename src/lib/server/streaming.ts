import { Timestamp } from "firebase-admin/firestore";
import { adminDb } from "./firebase-admin";
import { findStreamingPackage, STREAMING_PACKAGES } from "@/lib/streaming-packages";

export type StreamingAccess = {
  active: boolean;
  packageId: string | null;
  packageLabel: string | null;
  expiresAt: string | null;
  remainingSeconds: number;
};

const inactive: StreamingAccess = {
  active: false,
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

// Reads the user's current streaming entitlement from `streamingAccess/{uid}`.
// A window is active only while its expiry is still in the future.
export async function getStreamingAccess(uid: string): Promise<StreamingAccess> {
  const snapshot = await adminDb().collection("streamingAccess").doc(uid).get();
  if (!snapshot.exists) return inactive;
  const data = snapshot.data() ?? {};
  const expiresAt = toDate(data.expiresAt);
  if (!expiresAt) return inactive;
  const remainingSeconds = Math.floor((expiresAt.getTime() - Date.now()) / 1000);
  if (remainingSeconds <= 0) {
    return { ...inactive, packageId: typeof data.packageId === "string" ? data.packageId : null };
  }
  const pkg = findStreamingPackage(data.packageId);
  return {
    active: true,
    packageId: typeof data.packageId === "string" ? data.packageId : null,
    packageLabel: pkg?.label ?? null,
    expiresAt: expiresAt.toISOString(),
    remainingSeconds,
  };
}

// Seconds of access left on the current window (0 when none/expired).
export async function streamingRemainingSeconds(uid: string): Promise<number> {
  const access = await getStreamingAccess(uid);
  return access.remainingSeconds;
}

export { STREAMING_PACKAGES };
