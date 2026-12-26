// Streaming (AI Video Call) packages. Prices are stored as wallet minor
// units (kobo): ₦1 = 100 minor units, matching the rest of the wallet.
// Duration is the access window a purchase grants, in minutes.
export type StreamingPackage = {
  id: string;
  label: string;
  minutes: number;
  priceMinor: number;
};

export const STREAMING_PACKAGES: StreamingPackage[] = [
  { id: "stream-15m", label: "15 minutes", minutes: 15, priceMinor: 500000 },
  { id: "stream-30m", label: "30 minutes", minutes: 30, priceMinor: 1000000 },
  { id: "stream-80m", label: "50–80 minutes", minutes: 80, priceMinor: 1500000 },
  { id: "stream-2h", label: "1–2 hours", minutes: 120, priceMinor: 3500000 },
  { id: "stream-3h", label: "3 hours", minutes: 180, priceMinor: 5000000 },
  { id: "stream-4h", label: "4 hours", minutes: 240, priceMinor: 6500000 },
  { id: "stream-5h", label: "5 hours", minutes: 300, priceMinor: 8000000 },
  { id: "stream-6h", label: "6 hours", minutes: 360, priceMinor: 10000000 },
];

export function findStreamingPackage(id: unknown): StreamingPackage | null {
  if (typeof id !== "string") return null;
  return STREAMING_PACKAGES.find((pkg) => pkg.id === id) ?? null;
}
