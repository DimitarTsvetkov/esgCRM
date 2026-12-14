# @esg/pdf

The ESG Passport: snapshot, verification codes, print template and PDF renderer.

- `@esg/pdf`: `PassportSnapshot`, `snapshotHash` (SHA-256 of canonical JSON), `generateVerifyCode`
  / `formatVerifyCode` (12 Crockford base32 characters, `XXXX-XXXX-XXXX`), `validUntil`.
  Safe to import from any server code.
- `@esg/pdf/render`: `renderPassportHtml` (two A4 pages, fonts inlined, no network), `qrSvg`,
  `htmlToPdf` (headless Chromium via `playwright-core`, then `pdf-lib` adds metadata and attaches
  the snapshot JSON). Import only from route handlers or background jobs.

VSME Basic report (step 2.6): `VsmeSnapshot` (every datapoint of the catalogue version it names,
with state and reason), `renderVsmeHtml` (flowing A4 pages, Chromium running footer from
`vsmeFooterHtml`) and `vsmeXlsx` (sheets "Report", "Datapoints" one value per row with code,
row key and column key, "Emissions" when calculated). Passport snapshots are schema 2 since
step 2.6 (ESG score and E/S/G highlights on a third page); schema 1 passports print as issued.

The template uses a tiny JSX-to-string runtime (`src/html.ts`) instead of `react-dom/server`,
which Next.js does not allow in app code. Rules: `.claude/skills/report-certificate-pdf`.

Chromium: set `CHROMIUM_PATH`, or install Playwright's build with
`pnpm --filter @esg/pdf exec playwright-core install chromium`. Tests that print a PDF are
skipped when no browser is found.
