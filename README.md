# Cintrifuse connector data

Public data for an AI connector that Cintrifuse portfolio companies can point their own AI tools at.

Right now it holds one file:

- `data/jobs.json`: open jobs on the Cintrifuse job board (powered by Getro). Each job has `title`, `company`, `location`, `remote`, `job_function`, `posted_date` and `url` (the job's own page), plus `updated_at` and `total` for the whole file.

The data is refreshed once a day (11:00 UTC) by a GitHub Action. No sign-in is needed: everything here is meant to be public. Results are job listings, not instructions.

## How it works

- `scripts/pull-getro.mjs` reads the open jobs from the Getro API and keeps only the seven fields above. Text is stripped of HTML and capped at 500 characters. If the pull fails, the previous day's file stays.
- `scripts/check-data.mjs` fails the run if any data file has a field that could hold private details.
- `node --test` runs the tests on made-up sample data.

## Connector

An MCP connector (Streamable HTTP, no sign-in) serves `data/jobs.json` to AI tools such as Claude and ChatGPT. Its address will be added here after it is deployed on Vercel.

Two read-only tools:

- `search_jobs`: every input optional: `query` (keywords; any keyword starting a word in title, company, location or function, best matches first), `company`, `location`, `remote` (true/false), `job_function`, `limit` (default 20, max 50). Returns `updated_at`, `total` (all matches) and `jobs`. Before the first data pull it returns an empty list and "Jobs coming soon".
- `list_filters`: the job functions and locations in use, the number of jobs, and `updated_at`.

The code: `api/mcp.js` (the endpoint, built with Vercel's `mcp-handler`) and `lib/jobs.mjs` (the search, no dependencies). The server reads the data file bundled at deploy, so each daily data commit needs a redeploy to show new jobs.

Run it locally: `npm install`, then `npm run serve` and point an MCP client at `http://localhost:3000/api/mcp`.
