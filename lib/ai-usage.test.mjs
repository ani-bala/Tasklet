import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { POST, maxDuration } from "../app/api/process/route.ts";
import { aiQuotaSchema, maxOutputTokens, providerTimeoutMs, reservationParameters } from "./ai-usage.ts";

const origin = "https://tasklet-ten.vercel.app";
const sampleInput = { type: "chat", date: "2026-11-29", name: "", team: "", project: "", targetDeadline: "",
  notes: "Lee: I'll confirm the venue by December 1." };
const base = { input: sampleInput, tasks: [], sources: [], clarifications: [] };
const publicEnv = {
  NODE_ENV: "production", VERCEL: "1", VERCEL_ENV: "production", TASKLET_PUBLIC_AI: "enabled",
  TASKLET_PUBLIC_ORIGIN: origin, TASKLET_AI_D1_DATABASE_ID: "00000000-0000-0000-0000-000000000001",
  TASKLET_AI_D1_TOKEN: "mock-database-only", CLOUDFLARE_API_TOKEN: "mock-inference-only", CLOUDFLARE_ACCOUNT_ID: "0".repeat(32),
};

function request(body = base, headers = {}) {
  return new Request(origin + "/api/process", {
    method: "POST",
    headers: { host: "tasklet-ten.vercel.app", origin, "x-vercel-forwarded-for": "192.0.2.10", ...headers },
    body: JSON.stringify(body),
  });
}

test("public AI fails closed and never sends malformed, duplicate, or over-budget-context requests", async (t) => {
  const saved = { ...process.env };
  t.after(() => { process.env = saved; });
  Object.assign(process.env, publicEnv);
  const outbound = t.mock.method(globalThis, "fetch", () => assert.fail("Unexpected outbound request"));
  for (const [key, value] of [["TASKLET_PUBLIC_AI", "disabled"], ["VERCEL_ENV", "preview"],
    ["TASKLET_AI_D1_TOKEN", ""], ["TASKLET_AI_D1_TOKEN", publicEnv.CLOUDFLARE_API_TOKEN]]) {
    process.env[key] = value;
    assert.equal((await POST(request())).status, 404);
    process.env[key] = publicEnv[key];
  }
  assert.equal((await POST(request(base, { origin: "https://unrelated.example" }))).status, 404);
  assert.equal((await POST(request(base, { "x-vercel-forwarded-for": "invalid" }))).status, 503);
  assert.equal((await POST(request({}))).status, 400);
  assert.equal((await POST(request({ ...base, input: { ...sampleInput, notes: "x".repeat(160_000) } }))).status, 413);
  const tasks = Array.from({ length: 60 }, (_, index) => ({
    id: String(index), title: "x".repeat(1_000), evidence: [], status: "open",
  }));
  assert.equal((await POST(request({ ...base, tasks }))).status, 413);
  assert.equal(outbound.mock.callCount(), 0);
});

test("shared SQL enforces daily ceilings and two lifetime requests per IP across sessions and midnight", async (t) => {
  const saved = { ...process.env };
  t.after(() => { process.env = saved; });
  Object.assign(process.env, publicEnv);
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(aiQuotaSchema);
  let now = new Date("2026-11-29T18:00:00Z").getTime();
  let inferenceCalls = 0;
  let providerBytes = 0;
  let visitedQuery;
  let simulateFailure = false;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (url.includes("/d1/database/")) {
      assert.equal(options.headers.Authorization, `Bearer ${publicEnv.TASKLET_AI_D1_TOKEN}`);
      const { sql, params } = JSON.parse(options.body);
      assert.match(params[1], /^v2:[a-f0-9]{64}$/);
      assert.equal(options.cache, "no-store");
      const query = db.prepare(sql);
      if (sql.startsWith("\nINSERT")) visitedQuery = query;
      const rows = query.all(new Date(now).toISOString().slice(0, 10), params[1], params[2], now, ...params.slice(4));
      return Response.json({ success: true, result: [{ success: true, results: rows }] });
    }
    assert.match(url, /\/ai\/run\//);
    assert.equal(options.headers.Authorization, `Bearer ${publicEnv.CLOUDFLARE_API_TOKEN}`);
    assert.ok(options.signal);
    assert.equal(options.redirect, "error");
    const { messages, max_tokens } = JSON.parse(options.body);
    assert.equal(max_tokens, maxOutputTokens);
    providerBytes = Buffer.byteLength(options.body);
    assert.ok(Buffer.byteLength(messages[0].content) < 5_494);
    inferenceCalls++;
    if (simulateFailure) throw new DOMException("test", "TimeoutError");
    return Response.json({ result: { response: { proposals: [], questions: [] } } });
  });

  const simultaneous = await Promise.all(Array.from({ length: 5 }, () => POST(request())));
  assert.deepEqual(simultaneous.map(({ status }) => status).sort(), [200, 429, 429, 429, 429]);
  for (const rejected of simultaneous.filter(({ status }) => status === 429)) {
    assert.match((await rejected.json()).error, /10 seconds/);
  }
  assert.equal(inferenceCalls, 1);
  const allowed = db.prepare("SELECT visitor, neurons FROM tasklet_ai_quota").get();
  assert.equal(allowed.neurons, reservationParameters("192.0.2.10", publicEnv.TASKLET_AI_D1_TOKEN, providerBytes, new Date(now))[2]);

  now += 10_000;
  simulateFailure = true;
  const timeout = await POST(request(base, { cookie: "session=second-browser" }));
  assert.equal(timeout.status, 504);
  assert.match((await timeout.json()).error, /board is unchanged/);
  assert.equal(db.prepare("SELECT requests FROM tasklet_ai_visitor_quota").get().requests, 2);
  simulateFailure = false;

  const exhausted = "You've used your two complimentary AI requests. You can still explore Tasklet using the guided demo.";
  now += 10_000;
  const third = await POST(request());
  assert.equal(third.status, 429);
  assert.deepEqual(await third.json(), { error: exhausted });
  assert.equal(inferenceCalls, 2);

  let stopped = false;
  const larger = { ...base, input: { ...sampleInput, notes: sampleInput.notes + " Background item.".repeat(200) } };
  for (let index = 11; index < 60; index++) {
    const response = await POST(request(larger, { "x-vercel-forwarded-for": `192.0.2.${index}` }));
    if (response.status === 429) {
      assert.match((await response.json()).error, /shared daily AI limit/);
      stopped = true;
      break;
    }
    assert.equal(response.status, 200);
  }
  const balance = db.prepare("SELECT SUM(neurons) AS neurons, SUM(requests) AS requests FROM tasklet_ai_quota").get();
  assert.ok(stopped);
  const [,, largerReservation,, budget] = reservationParameters("192.0.2.10", publicEnv.TASKLET_AI_D1_TOKEN, providerBytes, new Date(now));
  assert.equal(budget, 20_000);
  assert.ok(balance.neurons <= budget && balance.neurons + largerReservation > budget);
  assert.ok(balance.requests < 40);
  assert.equal(balance.requests, inferenceCalls);
  assert.equal(visitedQuery.all("2026-11-29", "test-visitor", 1, now, 100_000, balance.requests, 10_000).length, 0);
  t.diagnostic(`Sample provider JSON: ${providerBytes} bytes. Estimated reserve: ${allowed.neurons}. Global stop after ${balance.requests} sample reservations.`);

  now = new Date("2026-11-30T00:00:00Z").getTime();
  const before = inferenceCalls;
  const nextDay = await POST(request(base, { cookie: "session=fresh-incognito" }));
  assert.equal(nextDay.status, 429);
  assert.deepEqual(await nextDay.json(), { error: exhausted });
  assert.equal(inferenceCalls, before);
  assert.equal((await POST(request(base, { "x-vercel-forwarded-for": "2001:db8::1" }))).status, 200);
  assert.equal(inferenceCalls, before + 1);
  assert.equal((await POST(request(base, { "x-vercel-forwarded-for": "2001:0db8:0:0:0:0:0:1" }))).status, 429);
  assert.deepEqual(db.prepare("SELECT DISTINCT utc_day FROM tasklet_ai_quota").all().map(({ utc_day }) => utc_day), ["2026-11-30"]);
  now += 10_000;
  assert.equal((await POST(request(base, { "x-vercel-forwarded-for": "2001:db8::1" }))).status, 200);
  db.exec("DROP TRIGGER tasklet_ai_visitor_update");
  assert.equal((await POST(request(base, { "x-vercel-forwarded-for": "192.0.2.250" }))).status, 429);
  assert.equal(inferenceCalls, before + 2);
  assert.ok(providerTimeoutMs + 3_000 < maxDuration * 1_000);
});

test("quota backend refusal or malformed response prevents every inference", async (t) => {
  const saved = { ...process.env };
  t.after(() => { process.env = saved; });
  Object.assign(process.env, publicEnv);
  for (const reply of [
    new Response(null, { status: 503 }),
    Response.json({ success: true, result: [{ success: true, results: [{}] }] }),
  ]) {
    const mock = t.mock.method(globalThis, "fetch", async (url) => {
      assert.match(url, /\/d1\/database\//);
      return reply;
    });
    const response = await POST(request());
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(mock.mock.callCount(), 1);
    mock.mock.restore();
  }
});
