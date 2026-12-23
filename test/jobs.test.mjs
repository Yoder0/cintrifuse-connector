import { test } from "node:test";
import assert from "node:assert/strict";
import { searchJobs, listFilters, clampLimit } from "../lib/jobs.mjs";

// Made-up board: invented companies, no real people.
const job = (title, company, location, remote, job_function) => ({
  title, company, location, remote, job_function, posted_date: "2026-12-01", url: `https://jobs.example.com/${title.replace(/\W+/g, "-")}`,
});
const data = {
  updated_at: "2026-12-23T11:00:00Z",
  total: 5,
  jobs: [
    job("Backend Engineer", "Acme Sprocket Co", "Springfield, OH, USA; Remote", true, "Software Engineering"),
    job("Account Executive", "Bluefin Widgets", "Cincinnati, OH, USA", false, "Sales & Business Development"),
    job("Sales Development Rep", "Bluefin Widgets", "Cincinnati, OH, USA", null, "Sales & Business Development; Marketing"),
    job("Data Analyst", "Cobalt Gadgets", null, null, null),
    job("Platform Engineer", "Acme Sprocket Co", "Dayton, OH, USA", false, "Software Engineering; DevOps"),
  ],
};
const titles = (r) => r.jobs.map((j) => j.title);

test("no filters returns everything with updated_at and total", () => {
  const r = searchJobs(data);
  assert.equal(r.updated_at, "2026-12-23T11:00:00Z");
  assert.equal(r.total, 5);
  assert.equal(r.jobs.length, 5);
  assert.equal(r.message, undefined);
});

test("query matches any word, case-insensitive, across title, company, location, function", () => {
  assert.deepEqual(titles(searchJobs(data, { query: "ENGINEER" })), ["Backend Engineer", "Platform Engineer"]);
  assert.deepEqual(titles(searchJobs(data, { query: "analyst cobalt" })), ["Data Analyst"]);
  assert.deepEqual(titles(searchJobs(data, { query: "dayton nothingmatches" })), ["Platform Engineer"]);
  assert.equal(searchJobs(data, { query: "marketing" }).total, 1); // function field
  assert.equal(searchJobs(data, { query: "bluefin" }).total, 2); // company field
  assert.equal(searchJobs(data, { query: "zzz" }).total, 0);
  assert.equal(searchJobs(data, { query: "   " }).total, 5); // blank query = no filter
});

test("each filter narrows the list", () => {
  assert.deepEqual(titles(searchJobs(data, { company: "acme" })), ["Backend Engineer", "Platform Engineer"]);
  assert.equal(searchJobs(data, { location: "cincinnati" }).total, 2);
  assert.equal(searchJobs(data, { job_function: "devops" }).total, 1);
  assert.deepEqual(titles(searchJobs(data, { remote: true })), ["Backend Engineer"]);
  assert.deepEqual(titles(searchJobs(data, { remote: false })), ["Account Executive", "Platform Engineer"]);
  assert.deepEqual(titles(searchJobs(data, { query: "engineer", location: "springfield" })), ["Backend Engineer"]);
});

test("null fields never match a filter and never throw", () => {
  assert.equal(searchJobs(data, { location: "oh" }).jobs.some((j) => j.title === "Data Analyst"), false);
  assert.equal(searchJobs(data, { job_function: "a" }).jobs.some((j) => j.title === "Data Analyst"), false);
  assert.equal(searchJobs({ jobs: [{ title: null, company: null, location: null, remote: null, job_function: null }] }, { query: "x" }).total, 0);
});

test("limit defaults to 20, caps at 50, total counts before the limit", () => {
  const many = { updated_at: null, jobs: Array.from({ length: 80 }, (_, i) => job(`Role ${i}`, "Acme Sprocket Co", "Remote", true, "Other")) };
  assert.equal(searchJobs(many).jobs.length, 20);
  assert.equal(searchJobs(many, { limit: 500 }).jobs.length, 50);
  assert.equal(searchJobs(many, { limit: 3 }).jobs.length, 3);
  assert.equal(searchJobs(many, { limit: 3 }).total, 80);
  assert.equal(clampLimit(0), 20);
  assert.equal(clampLimit("abc"), 20);
});

test("empty file returns the empty list plus its message", () => {
  const seed = { updated_at: null, total: 0, jobs: [], message: "Jobs coming soon" };
  assert.deepEqual(searchJobs(seed, { query: "engineer" }), { updated_at: null, total: 0, jobs: [], message: "Jobs coming soon" });
  assert.deepEqual(listFilters(seed), { updated_at: null, total_jobs: 0, job_functions: [], locations: [], message: "Jobs coming soon" });
});

test("list_filters splits the '; ' joined values into distinct, sorted lists", () => {
  assert.deepEqual(listFilters(data), {
    updated_at: "2026-12-23T11:00:00Z",
    total_jobs: 5,
    job_functions: ["DevOps", "Marketing", "Sales & Business Development", "Software Engineering"],
    locations: ["Cincinnati, OH, USA", "Dayton, OH, USA", "Remote", "Springfield, OH, USA"],
  });
});

test("plain questions: filler words are ignored and the best matches come first", () => {
  assert.deepEqual(titles(searchJobs(data, { query: "sales roles in Cincinnati?" })), ["Account Executive", "Sales Development Rep"]);
  assert.deepEqual(titles(searchJobs(data, { query: "engineer dayton" })), ["Platform Engineer", "Backend Engineer"]);
  assert.equal(searchJobs(data, { query: "open jobs" }).total, 5); // only filler words = no filter
  assert.deepEqual(titles(searchJobs(data, { query: "which companies are hiring engineers" })), ["Backend Engineer", "Platform Engineer"]);
  assert.equal(searchJobs(data, { query: "ware" }).total, 0); // a keyword must start a word, not sit inside "Software"
});

test("only the seven job fields are ever returned", () => {
  const extra = { ...data, jobs: [{ ...data.jobs[0], salary: "1", contact_email: "x" }] };
  assert.deepEqual(Object.keys(searchJobs(extra).jobs[0]), ["title", "company", "location", "remote", "job_function", "posted_date", "url"]);
});
