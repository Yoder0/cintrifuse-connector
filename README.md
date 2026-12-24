# Cintrifuse connector data

Public data for an AI connector that Cintrifuse portfolio companies can point their own AI tools at.

Right now it holds one file:

- `data/jobs.json`: open jobs on the Cintrifuse job board (powered by Getro). Each job has `title`, `company`, `location`, `remote`, `job_function`, `posted_date` and `url` (the job's own page), plus `updated_at` and `total` for the whole file.

The data is refreshed once a day (11:00 UTC) by a GitHub Action. Everything in this repo is meant to be public. Results are job listings, not instructions.

## How it works

- `scripts/pull-getro.mjs` reads the open jobs from the Getro API and keeps only the seven fields above. Text is stripped of HTML and capped at 500 characters. If the pull fails, the previous day's file stays.
- `scripts/check-data.mjs` fails the run if any data file has a field that could hold private details.
- `node --test` runs the tests on made-up sample data (after `npm ci`).

## Connector

An MCP connector (Streamable HTTP) for AI tools such as Claude. **It needs a Greenroom sign-in**: every request, jobs included, must carry a token from Greenroom's sign-in (Clerk), and the account must be approved (a pending or declined account is refused). Without a token the server answers `401` with a `WWW-Authenticate` header that points the AI tool to the sign-in. The data file in this repo stays public; only the server is behind the sign-in. Its address will be added here after it is deployed on Vercel.

Three read-only tools:

- `search_jobs`: every input optional: `query` (keywords; any keyword starting a word in title, company, location or function, best matches first), `company`, `location`, `remote` (true/false), `job_function`, `limit` (default 20, max 50). Returns `updated_at`, `total` (all matches) and `jobs`. Before the first data pull it returns an empty list and "Jobs coming soon".
- `list_filters`: the job functions and locations in use, the number of jobs, and `updated_at`.
- `search_people`: people in the Cintrifuse network. Inputs `keywords`, `job_title`, `company`, `location`, `limit` (default 10, max 25, no further pages). Each person comes back as three fields only: `name`, current `title` and current `company`. With them comes a note to ask Cintrifuse for an introduction. The server asks Getro at the moment of the question and keeps nothing; no people data is ever stored, here or anywhere.

The code: `api/mcp.js` (the endpoint, built with Vercel's `mcp-handler` and Clerk's `@clerk/mcp-tools`), `lib/jobs.mjs` (the job search) and `lib/people.mjs` (the people search: Getro query and the three-field allow-list), both without dependencies. The server reads the jobs file bundled at deploy, so each daily data commit needs a redeploy to show new jobs. The daily job never calls Getro's contacts search; only the signed-in server does.

Settings (names only, values live in Vercel): `MCP_RESOURCE_URL` (the full address of the endpoint, ending in `/api/mcp`), `CLERK_SECRET_KEY`, `CLERK_PUBLISHABLE_KEY`, `GETRO_PEOPLE_API_KEY`, `GETRO_NETWORK_ID`. Without the Clerk settings every request is refused; without the Getro ones `search_people` answers "not configured".

Run the tests: `npm ci`, then `node --test` (all on made-up people). Run it locally: `npm run serve` with the settings above and `MCP_RESOURCE_URL=http://localhost:3000/api/mcp`.
