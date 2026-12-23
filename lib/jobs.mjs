// Search and filter logic for the jobs connector. No dependencies, so `node --test` runs it without an install.
// `data` is the parsed data/jobs.json: { updated_at, total, jobs: [{ title, company, location, remote, job_function, posted_date, url }], message? }

export const DEFAULT_LIMIT = 20;
export const MAX_LIMIT = 50;

const lower = (v) => (v == null ? "" : String(v).toLowerCase());
const has = (field, text) => lower(field).includes(lower(text).trim());
const parts = (v) => (v == null ? [] : String(v).split(";").map((s) => s.trim()).filter(Boolean));
const blank = (v) => v == null || String(v).trim() === "";

export function clampLimit(limit) {
  const n = Math.floor(Number(limit));
  return Number.isFinite(n) && n >= 1 ? Math.min(n, MAX_LIMIT) : DEFAULT_LIMIT;
}

// Every filter is optional. `query`: any word matching title, company, location or function.
// `company`, `location`, `job_function`: case-insensitive "contains". `remote`: exact true/false.
export function searchJobs(data, { query, company, location, remote, job_function, limit } = {}) {
  const words = lower(query).split(/\s+/).filter(Boolean);
  const matches = (data.jobs ?? []).filter((j) => {
    if (words.length) {
      const text = [j.title, j.company, j.location, j.job_function].map(lower).join(" | ");
      if (!words.some((w) => text.includes(w))) return false;
    }
    if (!blank(company) && !has(j.company, company)) return false;
    if (!blank(location) && !has(j.location, location)) return false;
    if (!blank(job_function) && !has(j.job_function, job_function)) return false;
    if (typeof remote === "boolean" && j.remote !== remote) return false;
    return true;
  });
  const result = { updated_at: data.updated_at ?? null, total: matches.length, jobs: matches.slice(0, clampLimit(limit)) };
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
