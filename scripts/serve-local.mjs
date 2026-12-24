// Local runner for api/mcp.js, for testing only (no Vercel CLI, nothing uploaded).
// Usage: node scripts/serve-local.mjs [port]  ->  http://localhost:3000/api/mcp
// Sign-in needs MCP_RESOURCE_URL=http://localhost:3000/api/mcp and the Clerk keys in the environment; without them every request gets a 503.
import { createServer } from "node:http";
import { Readable } from "node:stream";
import mcp, { MCP_PATH, METADATA_PATH } from "../api/mcp.js";

const port = Number(process.argv[2] ?? 3000);
createServer(async (req, res) => {
  if (![MCP_PATH, METADATA_PATH].includes(new URL(req.url, "http://x").pathname)) return res.writeHead(404).end();
  const body = req.method === "GET" || req.method === "HEAD" ? undefined : Readable.toWeb(req);
  const response = await mcp.fetch(new Request(`http://localhost:${port}${req.url}`, { method: req.method, headers: req.headers, body, duplex: "half" }));
  res.writeHead(response.status, Object.fromEntries(response.headers));
  if (response.body) Readable.fromWeb(response.body).pipe(res);
  else res.end();
}).listen(port, () => console.log(`MCP server on http://localhost:${port}/api/mcp`));
