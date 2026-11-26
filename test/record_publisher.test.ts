import assert from "node:assert/strict";
import { publishSendingRecords } from "../src/record_publisher.ts";

const originalFetch = globalThis.fetch;
const calls: Array<{ path: string; body?: Record<string, unknown> }> = [];
globalThis.fetch = async (input, init) => {
  const url = new URL(String(input));
  const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : undefined;
  calls.push({ path: url.pathname, body });
  const data = url.pathname.endsWith("/add") ? { zone_id: "zone-game-1" } : url.pathname.endsWith("/verify") ? { verification: { status: "verified" } } : {};
  return new Response(JSON.stringify({ ok: true, data }), { status: 200, headers: { "Content-Type": "application/json" } });
};

const result = await publishSendingRecords({ domain: "example.com", spf: "v=spf1 ~all", dmarc: "v=DMARC1; p=quarantine", dkimName: "mail._domainkey.example.com", dkimContent: "selector.example.net" }, "test-key");
assert.equal(result.verification, "verified");
assert.equal(result.zoneId, "zone-game-1");
assert.equal(calls.filter((call) => call.path.endsWith("/upsert")).length, 3);
assert.equal((calls.find((call) => call.path.endsWith("/upsert"))?.body?.zone_id), "zone-game-1");
globalThis.fetch = originalFetch;
console.log("record publication decision passed");
