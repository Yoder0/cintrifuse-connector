// Search and filter logic for the jobs connector. No dependencies, so `node --test` runs it without an install.
// `data` is the parsed data/jobs.json: { updated_at, total, jobs: [{ title, company, location, remote, job_function, posted_date, url }], message? }

export const DEFAULT_LIMIT = 20;
export const MAX_LIMIT = 50;

const lower = (v) => (v == null ? "" : String(v).toLowerCase());
const has = (field, text) => lower(field).includes(lower(text).trim());
const parts = (v) => (v == null ? [] : String(v).split(";").map((s) => s.trim()).filter(Boolean));
const blank = (v) => v == null || String(v).trim() === "";
// Filler words in plain questions ("sales roles in Cincinnati") that would otherwise match almost every job.
const STOP = new Set(
  "a all an and any are at company companies currently do does find for has have hiring in is job jobs list me now of on open or position positions right role roles show the there to what which who with".split(" "),
);
// "engineers" should find "Engineer": drop a plural s from longer words.
const stem = (w) => (w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w);
const KEYS = ["title", "company", "location", "remote", "job_function", "posted_date", "url"];
// Only these seven fields ever leave the server, whatever else the data file may hold one day.
const pick = (j) => Object.fromEntries(KEYS.map((k) => [k, j[k] ?? null]));

export function clampLimit(limit) {
  const n = Math.floor(Number(limit));
  return Number.isFinite(n) && n >= 1 ? Math.min(n, MAX_LIMIT) : DEFAULT_LIMIT;
}

// Every filter is optional. `query`: any keyword starting a word in title, company, location or function; jobs matching more keywords come first.
// `company`, `location`, `job_function`: case-insensitive "contains". `remote`: exact true/false.
export function searchJobs(data, { query, company, location, remote, job_function, limit } = {}) {
  const typed = lower(query).split(/[\s,;:?!()"']+/).map((w) => w.replace(/^\.+|\.+$/g, ""));
  const words = [...new Set(typed.filter((w) => w && !STOP.has(w)).map(stem))];
  const matches = [];
  for (const j of data.jobs ?? []) {
    let hits = 0;
    if (words.length) {
      // A keyword must start a word ("engineer" finds "Engineering"), so "are" no longer matches "Software".
      const tokens = [j.title, j.company, j.location, j.job_function].map(lower).join(" ").split(/[^a-z0-9+#]+/);
      hits = words.filter((w) => tokens.some((t) => t.startsWith(w))).length;
      if (!hits) continue;
    }
    if (!blank(company) && !has(j.company, company)) continue;
    if (!blank(location) && !has(j.location, location)) continue;
    if (!blank(job_function) && !has(j.job_function, job_function)) continue;
    if (typeof remote === "boolean" && j.remote !== remote) continue;
    matches.push({ j, hits });
  }
  matches.sort((a, b) => b.hits - a.hits); // stable sort: ties keep the file's order
  const result = { updated_at: data.updated_at ?? null, total: matches.length, jobs: matches.slice(0, clampLimit(limit)).map((m) => pick(m.j)) };
  if (!data.jobs?.length && data.message) result.message = data.message;
  return result;
}

export function listFilters(data) {
  const jobs = data.jobs ?? [];
  const distinct = (key) => [...new Set(jobs.flatMap((j) => parts(j[key])))].sort((a, b) => a.localeCompare(b));
  const result = {
    updated_at: data.updated_at ?? null,
    total_jobs: jobs.length,
    job_functions: distinct("job_function"),
    locations: distinct("location"),
  };
  if (!jobs.length && data.message) result.message = data.message;
  return result;
}
