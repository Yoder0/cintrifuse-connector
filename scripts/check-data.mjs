// Fails if any JSON file in data/ has a key, at any depth, that could hold private data.
// Matches part of a key, case-insensitive: "promo_code", "Email", "contact_name" all fail.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const FORBIDDEN = /code|promo|email|contact|phone|salary|compensation|notes/i;

// Returns the path of every forbidden key, e.g. ["jobs[0].promo_code"].
export function findForbidden(value, path = "") {
  if (Array.isArray(value)) return value.flatMap((v, i) => findForbidden(v, `${path}[${i}]`));
  if (value === null || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([k, v]) => {
    const here = path ? `${path}.${k}` : k;
    return [...(FORBIDDEN.test(k) ? [here] : []), ...findForbidden(v, here)];
  });
}

function files(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)],
  );
}

export function checkDir(dir) {
  const problems = [];
  for (const file of files(dir)) {
    let data;
    try {
      data = JSON.parse(readFileSync(file, "utf8"));
    } catch {
      problems.push(`${file}: not valid JSON`);
      continue;
    }
    for (const p of findForbidden(data)) problems.push(`${file}: forbidden key ${p}`);
  }
  return problems;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = fileURLToPath(new URL("../data", import.meta.url));
  const problems = checkDir(dir);
  if (problems.length) {
    console.error(problems.join("\n"));
    process.exit(1);
  }
  console.log("Data check passed: no forbidden keys in data/.");
}
