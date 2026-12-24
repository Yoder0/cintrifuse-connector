// The whole endpoint behind Greenroom sign-in, with a made-up token checker, member lookup and Getro.
// Needs the installed packages (npm ci). Nothing here talks to Clerk or Getro.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createConnector } from "../api/mcp.js";

const BASE = "http://localhost:3000";
// Made-up publishable key: Clerk only decodes it to a host name for the metadata.
const env = { MCP_RESOURCE_URL: `${BASE}/api/mcp`, CLERK_PUBLISHABLE_KEY: "pk_test_" + Buffer.from("made-up.clerk.accounts.dev$").toString("base64"), GETRO_PEOPLE_API_KEY: "fake-getro-key-0000", GETRO_NETWORK_ID: "123" };
const MEMBERS = { user_ok: { role: "founder" }, user_pending: { role: "pending" }, user_declined: { role: "operator", declined: true }, user_blank: {} };
const verifyToken = async (token) =>
  token in MEMBERS ? { token, clientId: "made-up-client", scopes: ["profile"], expiresAt: Date.now() / 1000 + 3600, extra: { userId: token } } : undefined;
const getMember = async (userId) => MEMBERS[userId];
const fetchFn = async () =>
  Response.json({
    items: [{ full_name: "Ondine Fakerly", email: "ondine@made-up.example", linkedin_url: "https://www.linkedin.com/in/made-up", connection_of: [{ id: 1, email: "t@made-up.example" }], contact_work_experiences: [{ active: true, job_title: "Head of Kites", company_name: "Invented Air" }] }],
    meta: { total: 1 },
  });
const app = createConnector({ env, verifyToken, getMember, fetchFn });

async function call(name, args, token) {
  const headers = { "content-type": "application/json", accept: "application/json, text/event-stream" };
  if (token) headers.authorization = `Bearer ${token}`;
  const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });
  return app(new Request(`${BASE}/api/mcp`, { method: "POST", headers, body }));
}
// The answer is one SSE message (or plain JSON); return the tool result.
async function result(res) {
  const text = await res.text();
  const line = text.split("\n").find((l) => l.startsWith("data: "));
  return JSON.parse(line ? line.slice(6) : text).result;
}

test("no token gets a 401 with the sign-in pointer, for jobs and people alike", async () => {
  for (const [name, token] of [["search_jobs", undefined], ["search_people", undefined], ["search_people", "not-a-real-token"]]) {
    const res = await call(name, {}, token);
    assert.equal(res.status, 401, name);
    assert.match(res.headers.get("www-authenticate"), /^Bearer .*resource_metadata="http:\/\/localhost:3000\/\.well-known\/oauth-protected-resource\/api\/mcp"/);
  }
  const list = await app(new Request(`${BASE}/api/mcp`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) }));
  assert.equal(list.status, 401, "not even the tool list without a token");
});

test("the protected-resource metadata is served at the RFC 9728 path, also via the Vercel rewrite", async () => {
  for (const path of ["/.well-known/oauth-protected-resource/api/mcp", "/api/mcp?oauth_metadata=1"]) {
    const res = await app(new Request(BASE + path));
    assert.equal(res.status, 200, path);
    const meta = await res.json();
    assert.equal(meta.resource, `${BASE}/api/mcp`);
    assert.deepEqual(meta.authorization_servers, ["https://made-up.clerk.accounts.dev"]);
  }
});

test("pending, declined and role-less members are refused after sign-in", async () => {
  for (const who of ["user_pending", "user_declined", "user_blank"]) {
    const res = await call("search_jobs", {}, who);
    assert.equal(res.status, 403, who);
    assert.equal((await res.json()).error, "forbidden");
  }
});

test("a member lookup failure refuses instead of letting the request through", async () => {
  const broken = createConnector({ env, verifyToken, getMember: async () => { throw new Error("Clerk down"); }, fetchFn });
  const res = await broken(new Request(`${BASE}/api/mcp`, { method: "POST", headers: { authorization: "Bearer user_ok", "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) }));
  assert.equal(res.status, 503);
});

test("an approved member gets jobs and three-field people rows", async () => {
  const jobs = await result(await call("search_jobs", { limit: 2 }, "user_ok"));
  assert.ok(Array.isArray(JSON.parse(jobs.content[0].text).jobs));
  const res = await call("search_people", { keywords: "kites" }, "user_ok");
  assert.equal(res.status, 200);
  const people = JSON.parse((await result(res)).content[0].text);
  assert.deepEqual(people.people, [{ name: "Ondine Fakerly", title: "Head of Kites", company: "Invented Air" }]);
  assert.equal(people.total, 1);
  assert.match(people.note, /introduction/);
});

test("people search is read-only and has no page input", async () => {
  const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" });
  const res = await app(new Request(`${BASE}/api/mcp`, { method: "POST", headers: { authorization: "Bearer user_ok", "content-type": "application/json", accept: "application/json, text/event-stream" }, body }));
  const tool = (await result(res)).tools.find((t) => t.name === "search_people");
  assert.equal(tool.annotations.readOnlyHint, true);
  assert.deepEqual(Object.keys(tool.inputSchema.properties).sort(), ["company", "job_title", "keywords", "limit", "location"]);
});

test("without the people key the tool says not configured; without Clerk settings every request is refused", async () => {
  const noKey = createConnector({ env: { ...env, GETRO_PEOPLE_API_KEY: "" }, verifyToken, getMember, fetchFn });
  const r = await (async () => {
    const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "search_people", arguments: {} } });
    return result(await noKey(new Request(`${BASE}/api/mcp`, { method: "POST", headers: { authorization: "Bearer user_ok", "content-type": "application/json", accept: "application/json, text/event-stream" }, body })));
  })();
  assert.equal(r.isError, true);
  assert.match(r.content[0].text, /not configured/);

  for (const missing of ["MCP_RESOURCE_URL", "CLERK_PUBLISHABLE_KEY", "CLERK_SECRET_KEY"]) {
    const bare = createConnector({ env: { ...env, CLERK_SECRET_KEY: "x", [missing]: "" } }); // no fake checker: the real path
    const res = await bare(new Request(`${BASE}/api/mcp`, { method: "POST", headers: { authorization: "Bearer user_ok" }, body: "{}" }));
    assert.equal(res.status, 503, missing);
  }
});
