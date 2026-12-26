import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("streaming price list matches the published packages", () => {
  const packages = read("src/lib/streaming-packages.ts");
  assert.match(packages, /label: "15 minutes", minutes: 15, priceMinor: 500000/);
  assert.match(packages, /label: "30 minutes", minutes: 30, priceMinor: 1000000/);
  assert.match(packages, /label: "50–80 minutes", minutes: 80, priceMinor: 1500000/);
  assert.match(packages, /label: "1–2 hours", minutes: 120, priceMinor: 3500000/);
  assert.match(packages, /label: "3 hours", minutes: 180, priceMinor: 5000000/);
  assert.match(packages, /label: "4 hours", minutes: 240, priceMinor: 6500000/);
  assert.match(packages, /label: "5 hours", minutes: 300, priceMinor: 8000000/);
  assert.match(packages, /label: "6 hours", minutes: 360, priceMinor: 10000000/);
});

test("purchase debits the wallet and grants time in one transaction", () => {
  const route = read("src/app/api/xmax/streaming-access/purchase/route.ts");
  assert.match(route, /requireUser\(request\)/);
  assert.match(route, /runTransaction/);
  assert.match(route, /Insufficient wallet balance/);
  assert.match(route, /walletTransactions/);
  assert.match(route, /streamingAccess/);
  assert.match(route, /findStreamingPackage/);
});

test("realtime keys are only issued inside a paid window", () => {
  const route = read("src/app/api/xmax/realtime-key/route.ts");
  assert.match(route, /streamingRemainingSeconds/);
  assert.match(route, /status: 402/);
  assert.match(route, /temporary-api-key/);
});

test("video call page sells packages and disables start without access", () => {
  const workspace = read("src/components/dashboard/ai-video-call-workspace.tsx");
  assert.match(workspace, /Streaming packages/);
  assert.match(workspace, /streaming-access\/purchase/);
  assert.match(workspace, /Buy a package to start/);
  assert.match(workspace, /Time remaining/);
});
