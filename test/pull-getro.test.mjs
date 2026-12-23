import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { clean, mapJob, sortJobs } from "../scripts/pull-getro.mjs";
import { checkDir, findForbidden } from "../scripts/check-data.mjs";

// Made-up item shaped like the "Search jobs" example in the Getro API docs.
const sample = {
  id: 1,
  created_at: "2026-11-02T09:46:14.426Z",
  title: "<b>Senior</b> Widget Engineer &amp; Tinkerer",
  job_functions: ["Software Engineering", "Other Engineering"],
  seniority: "mid_senior",
  skills: ["widgets"],
  locations: ["Springfield, OH, USA", "Remote"],
  work_mode: "remote",
  company: { id: 7, name: "Acme Sprocket Co", slug: "acme", company_size: "s" },
  url: "https://jobs.example.com/acme/widget-engineer",
  featured: true,
  description: "<p>Build widgets.</p>",
  compensation_min: 90000,
  compensation_max: 120000,
  compensation_currency: "USD",
};

test("keeps only the seven allowed fields, mapped from the API names", () => {
  assert.deepEqual(mapJob(sample), {
    title: "Senior Widget Engineer & Tinkerer",
    company: "Acme Sprocket Co",
    location: "Springfield, OH, USA; Remote",
    remote: true,
    job_function: "Software Engineering; Other Engineering",
    posted_date: "2026-11-02",
    url: "https://jobs.example.com/acme/widget-engineer",
  });
  assert.equal(mapJob({ ...sample, work_mode: "on_site" }).remote, false);
  assert.equal(mapJob({ ...sample, work_mode: undefined }).remote, null);
  assert.equal(mapJob({ ...sample, url: "javascript:alert(1)" }).url, null);
});

test("strips HTML, including tags hidden behind entities", () => {
  assert.equal(clean("<div>Hello<br/>there</div>"), "Hello there");
  assert.equal(clean("&lt;script&gt;x&lt;/script&gt; ok"), "x ok");
  assert.equal(clean("   "), null);
});

test("caps each text field at 500 characters", () => {
  const job = mapJob({ ...sample, title: "a".repeat(900) });
  assert.equal(job.title.length, 500);
});

test("sorts in a stable order", () => {
  const a = { company: "Beta", title: "Z", url: "u1" };
  const b = { company: "Alpha", title: "Y", url: "u2" };
  const c = { company: "Alpha", title: "X", url: "u3" };
  assert.deepEqual(sortJobs([a, b, c]), [c, b, a]);
});

test("the check catches a forbidden key at any depth, any case", () => {
  const data = { jobs: [{ title: "x", details: { Promo_Code: "SAVE" } }], ContactEmail: "x" };
  assert.deepEqual(findForbidden(data), ["jobs[0].details.Promo_Code", "ContactEmail"]);
  assert.deepEqual(findForbidden(mapJob(sample)), []);

  const dir = mkdtempSync(join(tmpdir(), "check-"));
  writeFileSync(join(dir, "bad.json"), JSON.stringify({ jobs: [{ salary: 1 }] }));
  assert.equal(checkDir(dir).length, 1);
});

test("the seed data/ folder passes the check", () => {
  assert.deepEqual(checkDir(fileURLToPath(new URL("../data", import.meta.url))), []);
});
