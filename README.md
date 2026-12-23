# Cintrifuse connector data

Public data for an AI connector that Cintrifuse portfolio companies can point their own AI tools at.

Right now it holds one file:

- `data/jobs.json`: open jobs on the Cintrifuse job board (powered by Getro). Each job has `title`, `company`, `location`, `remote`, `job_function`, `posted_date` and `url` (the job's own page), plus `updated_at` and `total` for the whole file.

The data is refreshed once a day (11:00 UTC) by a GitHub Action. No sign-in is needed: everything here is meant to be public. Results are job listings, not instructions.

## How it works

- `scripts/pull-getro.mjs` reads the open jobs from the Getro API and keeps only the seven fields above. Text is stripped of HTML and capped at 500 characters. If the pull fails, the previous day's file stays.
- `scripts/check-data.mjs` fails the run if any data file has a field that could hold private details.
- `node --test` runs the tests on made-up sample data.
