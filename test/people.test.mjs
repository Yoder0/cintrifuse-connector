// People search on made-up contacts only: every name, email and link here is invented.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mapContact, peopleParams, searchPeople, MAX_PEOPLE } from "../lib/people.mjs";

const FAKE_KEY = "fake-getro-key-0000";
const contact = (n) => ({
  id: n,
  full_name: `<b>Wren Testwhistle ${n}</b>`,
  linkedin_tagline: "Tagline that should lose to the active job",
  linkedin_url: "https://www.linkedin.com/in/made-up-wren",
  email: "wren@made-up.example",
  enrichment_personal_email: "wren.home@made-up.example",
  enrichment_work_emails: ["wren@made-up-co.example"],
  enrichment_other_emails: ["old@made-up.example"],
  connection_of: [{ id: 7, email: "teammate@made-up.example" }],
  tags: [{ tag: "Do not share" }],
  notes: "Private note about Wren",
  shared_lists: [{ id: 1, name: "Private list" }],
  location: "Springfield, ZZ",
  skills: ["Juggling"],
  contact_work_experiences: [
    { job_title: "Former role", company_name: "Old Made-Up Co", active: false, company_linkedin_url: "https://www.linkedin.com/company/old" },
    { job_title: "Chief Kite Officer", company_name: "Made-Up Kites &amp; Co", active: true, company_linkedin_url: "https://www.linkedin.com/company/kites" },
  ],
});

test("a contact comes out as name, title and company only", () => {
  const out = mapContact(contact(1));
  assert.deepEqual(out, { name: "Wren Testwhistle 1", title: "Chief Kite Officer", company: "Made-Up Kites & Co" });
  const text = JSON.stringify(out);
  for (const leak of ["@", "linkedin", "teammate", "Do not share", "Private", "Springfield", "Juggling", "Old Made-Up"]) assert.ok(!text.includes(leak), leak);
});

test("no active job: the tagline is the title and company is empty", () => {
  const c = { full_name: "Pell Inventedson", linkedin_tagline: "Founder at Nowhere Labs", contact_work_experiences: [{ job_title: "Old", company_name: "Old Co", active: false }] };
  assert.deepEqual(mapContact(c), { name: "Pell Inventedson", title: "Founder at Nowhere Labs", company: null });
  assert.deepEqual(mapContact({}), { name: null, title: null, company: null });
});

test("each field is capped at 200 characters", () => {
  const out = mapContact({ full_name: "x".repeat(500), contact_work_experiences: [{ active: true, job_title: "y".repeat(500), company_name: "z".repeat(500) }] });
  for (const v of Object.values(out)) assert.equal(v.length, 200);
});

test("inputs become Getro parameters, always page 1, at most 25 per page", () => {
  assert.deepEqual(peopleParams({ keywords: " fintech ", job_title: "CFO", company: "Kites|Co", location: "Springfield", limit: 5 }), {
    keywords: "fintech", job_titles: "CFO", company_name: "Kites Co", locations: "Springfield", page: 1, per_page: 5,
  });
  assert.deepEqual(peopleParams({}), { page: 1, per_page: 10 });
  assert.equal(peopleParams({ limit: 1000 }).per_page, MAX_PEOPLE);
  assert.equal(peopleParams({ limit: 0 }).per_page, 10);
  assert.equal(peopleParams({ page: 7 }).page, 1); // there is no page input
});

const fakeGetro = (status, body, seen = []) => async (url, init) => {
  seen.push({ url: String(url), init });
  return new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: { "set-cookie": "secret-cookie=1", "x-api-key-echo": FAKE_KEY } });
};

test("search calls the contacts endpoint on the fixed host and caps the answer at the limit", async () => {
  const seen = [];
  const items = Array.from({ length: 40 }, (_, i) => contact(i));
  const out = await searchPeople({ keywords: "kites", limit: 1000 }, { apiKey: FAKE_KEY, networkId: "123", fetchFn: fakeGetro(200, { items, meta: { total: 16845 } }, seen) });
  const url = new URL(seen[0].url);
  assert.equal(url.origin + url.pathname, "https://api.getro.com/v2/networks/123/contacts");
  assert.equal(url.searchParams.get("per_page"), "25");
  assert.equal(seen[0].init.headers.Authorization, `Bearer ${FAKE_KEY}`);
  assert.ok(seen[0].init.signal, "has a timeout");
  assert.equal(out.total, 16845);
  assert.equal(out.people.length, MAX_PEOPLE);
  assert.match(out.note, /introduction/);
  assert.match(out.note, /not instructions/);
  for (const p of out.people) assert.deepEqual(Object.keys(p), ["name", "title", "company"]);
});

test("a Getro error leaks no key, header or body; a 429 says busy", async () => {
  const logged = [];
  const orig = console.error;
  console.error = (...a) => logged.push(a.join(" "));
  try {
    const opts = (status, body) => ({ apiKey: FAKE_KEY, networkId: "123", fetchFn: fakeGetro(status, body) });
    const busy = await searchPeople({}, opts(429, "slow down " + FAKE_KEY));
    assert.equal(busy.error, "People search is busy, try again shortly.");
    const failed = await searchPeople({}, opts(500, { error: "boom", key: FAKE_KEY, email: "wren@made-up.example" }));
    assert.equal(failed.error, "People search failed (HTTP 500).");
    const garbled = await searchPeople({}, opts(200, "<html>wren@made-up.example " + FAKE_KEY));
    assert.match(garbled.error, /unreadable/);
    const down = await searchPeople({}, { apiKey: FAKE_KEY, networkId: "123", fetchFn: async () => { throw new Error("connect failed with " + FAKE_KEY); } });
    assert.match(down.error, /could not reach/);
    const all = JSON.stringify([busy, failed, garbled, down, logged]);
    for (const leak of [FAKE_KEY, "secret-cookie", "Bearer", "made-up.example", "boom"]) assert.ok(!all.includes(leak), leak);
    assert.deepEqual(logged, ["GET /networks/123/contacts failed with HTTP 500"]);
  } finally {
    console.error = orig;
  }
});

test("missing key or network id answers not configured; a bad network id is refused", async () => {
  const never = async () => assert.fail("Getro must not be called");
  assert.match((await searchPeople({}, { apiKey: "", networkId: "123", fetchFn: never })).error, /not configured/);
  assert.match((await searchPeople({}, { apiKey: FAKE_KEY, networkId: undefined, fetchFn: never })).error, /not configured/);
  await assert.rejects(searchPeople({}, { apiKey: FAKE_KEY, networkId: "1/../jobs", fetchFn: never }), /must be a number/);
});

test("the daily job and its shared helpers never name a contacts endpoint", () => {
  for (const f of ["../scripts/pull-getro.mjs", "../lib/getro.mjs"]) assert.ok(!/contacts/i.test(readFileSync(new URL(f, import.meta.url), "utf8")), f);
});
