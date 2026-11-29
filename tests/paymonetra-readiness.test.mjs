import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("Squadco credentials remain server-only and environments are explicit", () => {
  const env = read(".env.example");
  const provider = read("src/lib/server/squadco.ts");
  const workspace = read("src/components/dashboard/workspace.tsx");
  assert.match(env, /SQUAD_SECRET_KEY=/);
  assert.match(env, /SQUAD_API_URL=https:\/\/sandbox-api-d\.squadco\.com/);
  assert.match(provider, /import "server-only"/);
  assert.match(provider, /https:\/\/api-d\.squadco\.com/);
  assert.match(provider, /https:\/\/sandbox-api-d\.squadco\.com/);
  assert.match(provider, /Authorization: `Bearer \$\{secretKey\(\)\}`/);
  assert.doesNotMatch(workspace, /SQUAD_SECRET_KEY/);
});

test("new wallet checkout uses authenticated Squadco initialization and protected intents", () => {
  const route = read("src/app/api/wallet/fund/route.ts");
  const provider = read("src/lib/server/squadco.ts");
  assert.match(route, /requireUser\(request\)/);
  assert.match(route, /walletFundingIntents/);
  assert.match(route, /createSquadPayment/);
  assert.match(route, /provider: "squadco"/);
  assert.match(route, /providerReference: payment\.transactionReference/);
  assert.doesNotMatch(route, /phone/);
  assert.match(provider, /\/transaction\/initiate/);
  assert.match(provider, /transaction_ref: input\.reference/);
  assert.match(provider, /callback_url: input\.redirectUrl/);
  assert.match(provider, /amount: input\.amountMinor/);
  assert.match(route, /https:\/\/www\.nextlogs\.online/);
});

test("Squadco confirmation verifies amount and currency before idempotent wallet credit", () => {
  const verify = read("src/app/api/wallet/fund/verify/route.ts");
  const settlement = read("src/lib/server/squadco-funding.ts");
  assert.match(verify, /intent\.provider === "squadco"/);
  assert.match(verify, /expectedUserId: user\.uid/);
  assert.match(settlement, /verifySquadPayment/);
  assert.match(settlement, /actualAmount === intent\.amountMinor/);
  assert.match(settlement, /currency === "NGN"/);
  assert.match(settlement, /reference: `credit_\$\{intent\.reference\}`/);
  assert.match(settlement, /applyWalletEntry/);
});

test("Squadco webhook verifies raw-body HMAC-SHA512 and settles duplicate-safely", () => {
  const webhook = read("src/app/api/webhooks/squadco/route.ts");
  const settlement = read("src/lib/server/squadco-funding.ts");
  assert.match(webhook, /request\.arrayBuffer\(\)/);
  assert.match(webhook, /createHmac\("sha512", secret\)\.update\(raw\)/);
  assert.match(webhook, /timingSafeEqual/);
  assert.match(webhook, /x-squad-encrypted-body/);
  assert.match(webhook, /SQUAD_SECRET_KEY/);
  assert.match(webhook, /settleSquadFunding/);
  assert.match(settlement, /if \(intent\.status === "successful"\)/);
  assert.match(settlement, /status: "successful"/);
});

test("legacy PocketFi and Paymonetra reconciliation remains available only for existing intents", () => {
  const verify = read("src/app/api/wallet/fund/verify/route.ts");
  const pocketfi = read("src/lib/server/pocketfi-funding.ts");
  const paymonetra = read("src/lib/server/paymonetra-funding.ts");
  const env = read(".env.example");
  assert.match(verify, /settlePocketFiFunding/);
  assert.match(verify, /reconcilePocketFiFundingsForUser/);
  assert.match(pocketfi, /provider !== "pocketfi"/);
  assert.match(verify, /settlePaymonetraFunding/);
  assert.match(verify, /reconcilePaymonetraFundingsForUser/);
  assert.match(paymonetra, /provider === "paymonetra"/);
  assert.match(env, /Legacy Paymonetra values are read only/);
});

test("wallet funding UI identifies Squadco without exposing provider credentials or requiring a phone", () => {
  const workspace = read("src/components/dashboard/workspace.tsx");
  const dashboard = read("src/components/dashboard/dashboard-home.tsx");
  assert.match(workspace, /Squadco/);
  assert.match(dashboard, /Add funds through Squadco/);
  assert.doesNotMatch(workspace, /POCKETFI_API_TOKEN|SQUAD_SECRET_KEY/);
  assert.doesNotMatch(workspace, /Phone number for PocketFi/);
});
