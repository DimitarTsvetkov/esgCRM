---
name: report-certificate-pdf
description: How to generate the ESG Passport and VSME reports - immutable snapshots, PDF rendering with Playwright, QR verification codes, the public verify page, share links, report wording and disclaimers. Use when working on packages/pdf, report issuing/revoking, share links, or the /v/{code} verification page.
---

# Reports, ESG Passport & verification

## Issuing flow

```
user clicks "Issue" → preflight checks (completeness ≥ threshold, no unfactored lines > 5% of spend,
required B3 values present) → build snapshot JSON from calculation_run + score + datapoints
→ sha256(snapshot canonical JSON) → generate verify_code → render PDF (Playwright job)
→ attach snapshot JSON inside PDF (pdf-lib) → store → status=issued → emit report.issued
```

## Rules

1. **Immutable.** Issued reports are never edited. Corrections → a new version, and the old one becomes `superseded`. Revoke → `revoked` with a reason. The verify page shows the status.
2. **Canonical snapshot.** The JSON has sorted keys and decimals as strings, so the hash is stable. The snapshot holds everything the PDF shows. The PDF is rendered from the snapshot only, never from live tables.
3. **Verify code:** 10–12 characters, base32 Crockford, no ambiguous characters, grouped like `GP-7K3M-Q9TX`. Generate it with a crypto RNG and a unique constraint. QR URL: `https://<domain>/{locale}/v/{code}`.
4. **Public verify page** shows *only*: legal name, ЕИК, period, report type, headline totals (Scope 1, 2, 3 if included, intensity), score band, issue date, valid-until date, status, snapshot hash, and an "Assured by" line if present. Rate-limit it, set `noindex`, and log views without raw IPs.
5. **Rendering:** a dedicated route `/print/reports/[id]` uses the same React chart wrappers in `mode="print"`. Playwright `page.pdf({ format: 'A4', printBackground: true })`. Fonts are self-hosted (Inter with Cyrillic). Wait for a `data-ready` attribute before printing.
6. **Bilingual:** generate one PDF per chosen locale. Every label comes from i18n. Numbers use locale formatting. Never mix languages in one PDF, except the official names of standards.
7. **Required content of the ESG Passport:**
   - company block, period
   - KPI band
   - scope chart
   - score band + E/S/G
   - policies and certifications
   - actions
   - methodology summary (GHG Protocol, factor sources + years, Scope 2 method, data-quality mix)
   - QR + code + dates
   - disclaimer
8. **Disclaimer (adapt; legal review pending):**
   - BG: „Този отчет е изготвен от дружеството на база предоставени от него данни, по методологията на VSME и GHG Protocol, с използване на посочените емисионни фактори. Отчетът не представлява одит или изразяване на сигурност, освен ако изрично не е посочено."
   - EN: "This report was prepared by the company from data it provided, following the VSME standard and the GHG Protocol methodology, using the emission factors listed. It is not an audit or assurance engagement unless explicitly stated."
9. **Naming:** never use "certificate", "certified" or "verified" unless an assurer has signed off. See `docs/plan/08-security-compliance-quality.md` §4.
10. **Share links:** a random 32-byte token, optional recipient email, an expiry (default 30 days), a view counter, revocable. They show the PDF viewer and the snapshot summary.
11. **White-label (partner):** the partner logo goes in the footer ("Prepared with the support of …"). Our verification block always stays.

## Tests

- Snapshot hash stability (the same input gives the same hash)
- Supersede and revoke status shown on the verify page
- PDF visual regression for BG and EN (Playwright screenshot of each page)
- No overflow with long BG company names
