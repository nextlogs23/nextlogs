import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(path, "utf8");

test("OrcaSMM credentials stay server-only and purchases default off", async () => {
  const env = await read(".env.example");
  assert.match(env, /ORCASMM_API_KEY=/);
  assert.match(env, /ORCASMM_PURCHASES_ENABLED=false/);
  assert.doesNotMatch(env, /NEXT_PUBLIC_ORCASMM/);
});

test("OrcaSMM API host and POST form authentication are pinned", async () => {
  const source = await read("src/lib/server/orcasmm.ts");
  assert.ok(source.includes("https://orcasmm.com/api/v2"));
  assert.match(source, /method: "POST"/);
  assert.match(source, /application\/x-www-form-urlencoded/);
  assert.match(source, /key: config\.key/);
});

test("OrcaSMM catalogue filters credential and prohibited service text", async () => {
  const source = await read("src/lib/server/orcasmm.ts");
  assert.match(source, /password\|login\|cookie\|token\|credential/);
  assert.match(source, /safePublicService/);
});

test("Social Media Boosting orders validate HTTPS links and provider bounds", async () => {
  const source = await read("src/app/api/social-boosting/orders/route.ts");
  assert.ok(source.includes('url.protocol === "https:"'));
  assert.match(source, /body\.quantity < service\.min/);
  assert.match(source, /Social Media Boosting purchases are disabled/);
});

test("OrcaSMM order records remain protected and history is indexed", async () => {
  const rules = await read("firestore.rules");
  const indexes = await read("firestore.indexes.json");
  assert.match(rules, /orcaSmmIdempotency/);
  assert.match(rules, /orcaSmmOrders/);
  assert.match(indexes, /"orcaSmmOrders"/);
});

test("OrcaSMM orders reserve wallet funds and refund confirmed failures", async () => {
  const source = await read("src/app/api/social-boosting/orders/route.ts");
  const status = await read("src/app/api/social-boosting/orders/[reference]/route.ts");
  assert.match(source, /reservePurchase/);
  assert.match(source, /finalizePurchaseRefund/);
  assert.doesNotMatch(source, /orcaSmmOrders\"\)\.where\([^\n]+orderBy/);
  assert.match(status, /getOrcaOrderStatus/);
  assert.match(status, /finalizePurchaseRefund/);
  assert.match(status, /applyWalletEntry/);
});
