// Shared by the daily jobs pull and the signed-in server. No dependencies.
export const GETRO_BASE = "https://api.getro.com/v2"; // fixed on purpose: a Getro key must never be sent to any other host

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" };

// Strip HTML tags, decode the common entities, collapse whitespace, cap at `max` characters.
export function clean(value, max = 500) {
  if (value == null) return null;
  const text = String(value)
    .replace(/<[^>]*>/g, " ")
    .replace(/&(amp|lt|gt|quot|apos|nbsp|#39);/g, (_, e) => ENTITIES[e])
    .replace(/<[^>]*>/g, " ") // again, in case decoding made a tag
    .replace(/\s+/g, " ")
    .trim();
  return text ? text.slice(0, max) : null;
}

// The id goes into the request path, so it must be digits only: anything else could point a request at another endpoint.
export function numericId(value, source) {
  const id = String(value ?? "").trim();
  if (!/^\d+$/.test(id)) throw new Error(`${source} must be a number`);
  return id;
}
