// Pulls open jobs from the Getro job board API into data/jobs.json.
// Only two read endpoints are ever called: GET /networks and GET /networks/:id/jobs.
// API docs: https://developers.getro.com (Networks > Get all networks, Jobs > Search jobs)
import { readFileSync, writeFileSync, renameSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

const OUT = fileURLToPath(new URL("../data/jobs.json", import.meta.url));
const PER_PAGE = 100; // docs: per_page should not be bigger than 100
const GAP_MS = 2100; // docs: 30 requests a minute, so at most one request every 2 seconds
const MAX_PAGES = 50; // shortcut: stops at 5,000 jobs, raise if the board ever grows past that
const TEXT_MAX = 500;
const BASE = "https://api.getro.com/v2"; // fixed on purpose: the key must never be sent to any other host

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" };

// Strip HTML tags, decode the common entities, collapse whitespace, cap at 500 characters.
export function clean(value) {
  if (value == null) return null;
  const text = String(value)
    .replace(/<[^>]*>/g, " ")
    .replace(/&(amp|lt|gt|quot|apos|nbsp|#39);/g, (_, e) => ENTITIES[e])
    .replace(/<[^>]*>/g, " ") // again, in case decoding made a tag
    .replace(/\s+/g, " ")
    .trim();
  return text ? text.slice(0, TEXT_MAX) : null;
}

// Keep only an http(s) link of reasonable length; anything else becomes null.
export function cleanUrl(value) {
  try {
    const u = new URL(String(value));
    return (u.protocol === "https:" || u.protocol === "http:") && u.href.length <= 2000 ? u.href : null;
  } catch {
    return null;
  }
}

const list = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string").join("; ") : v);

// Allow-list: these seven fields and nothing else leave this function.
export function mapJob(item) {
  const mode = item?.work_mode;
  const created = typeof item?.created_at === "string" ? item.created_at.slice(0, 10) : "";
  return {
    title: clean(item?.title),
    company: clean(item?.company?.name),
    location: clean(list(item?.locations)),
    remote: typeof mode === "string" ? mode === "remote" : null,
    job_function: clean(list(item?.job_functions)),
    posted_date: /^\d{4}-\d{2}-\d{2}$/.test(created) ? created : null,
    url: cleanUrl(item?.url),
  };
}

const key = (j) => [j.company, j.title, j.url, j.location].map((v) => v ?? "").join("\u0000");
export const sortJobs = (jobs) => jobs.sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function makeGet(base, apiKey) {
  let last = 0;
  return async (path, params = {}) => {
    const wait = last + GAP_MS - Date.now();
    if (wait > 0) await sleep(wait);
    last = Date.now();
    const url = new URL(base.replace(/\/+$/, "") + path);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
    const res = await fetch(url, {
      headers: { Accept: "application/json", Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(30000),
    });
    // Only the path and status are ever printed: never the key or the request headers.
    if (!res.ok) throw new Error(`GET ${path} failed with HTTP ${res.status}`);
    return res.json();
  };
}

// The id goes into the request path, so it must be digits only: anything else could point the pull at another endpoint.
export function numericId(value, source) {
  const id = String(value ?? "").trim();
  if (!/^\d+$/.test(id)) throw new Error(`${source} must be a number`);
  return id;
}

// Refuse an empty or sharply smaller pull, so a Getro hiccup never wipes the board.
// shortcut: a real drop of more than half needs data/jobs.json edited by hand once; add an override if that ever happens.
export function checkCount(count, previous) {
  if (count === 0) throw new Error("Getro returned no jobs");
  if (count < previous / 2) throw new Error(`Getro returned ${count} jobs, under half of the ${previous} in the file`);
}

async function networkId(get) {
  const override = process.env.GETRO_NETWORK_ID?.trim();
  if (override) return numericId(override, "GETRO_NETWORK_ID");
  const items = (await get("/networks"))?.items;
  if (!Array.isArray(items) || items.length === 0) throw new Error("no network returned by /networks");
  if (items.length > 1) {
    const names = items.map((n) => `${clean(n.id)} ${clean(n.name)}`).join(", ");
    throw new Error(`more than one network (${names}); set GETRO_NETWORK_ID`);
  }
  return numericId(items[0].id, "the network id from /networks");
}

async function main() {
  const apiKey = process.env.GETRO_API_KEY?.trim();
  if (!apiKey) {
    console.log("No GETRO_API_KEY yet, skipping the Getro pull. data/jobs.json is left as it is.");
    return;
  }
  const get = makeGet(BASE, apiKey);
  const id = await networkId(get);

  const jobs = [];
  let total = null;
  for (let page = 1; page <= MAX_PAGES; page++) {
    const body = await get(`/networks/${id}/jobs`, { page, per_page: PER_PAGE });
    if (!Array.isArray(body?.items)) throw new Error(`page ${page}: response has no items list`);
    total ??= body?.meta?.total;
    jobs.push(...body.items.map(mapJob));
    if (body.items.length < PER_PAGE || (Number.isFinite(total) && jobs.length >= total)) break;
    if (page === MAX_PAGES) throw new Error(`stopped at ${MAX_PAGES} pages; raise MAX_PAGES`);
  }
  if (!Number.isFinite(total)) throw new Error("the API reported no total, so a complete pull cannot be confirmed");
  if (jobs.length !== total) throw new Error(`got ${jobs.length} jobs but the API reports ${total}`);
  let previous = 0;
  try {
    previous = JSON.parse(readFileSync(OUT, "utf8")).jobs.length;
  } catch {} // no readable old file: nothing to protect
  checkCount(jobs.length, previous);

  sortJobs(jobs);
  const out = { updated_at: new Date().toISOString(), total: jobs.length, jobs };
  // Write to a temp file, then rename, so a crash never leaves a half-written file.
  writeFileSync(OUT + ".tmp", JSON.stringify(out, null, 2) + "\n");
  renameSync(OUT + ".tmp", OUT);
  console.log(`Wrote ${jobs.length} jobs to data/jobs.json`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(`Getro pull failed: ${err.message}. data/jobs.json was not changed.`);
    process.exit(1);
  });
}
