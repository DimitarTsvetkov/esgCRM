---
name: data-ingestion
description: Conventions for importing financial and activity data - bank CSV/XLSX statements from Bulgarian banks, CAMT.053, MT940, accounting software exports, utility bills, Open Banking (AIS) sync. Use when writing parsers, import templates, column mapping, dedupe, encoding handling, or import background jobs (packages/ingest).
---

# Data ingestion

## Pipeline

```
upload/sync → store raw file (private bucket, sha256) → detect format & encoding → pick template
→ parse rows → normalise → validate (Zod) → dedupe → insert transactions (batch) → emit transaction.imported
→ trigger categorisation job → import summary
```

## Rules

1. **Detect the encoding first.** Many BG exports are **Windows-1251**. Use `chardet` + `iconv-lite` → UTF-8. Test with Cyrillic fixtures.
2. **Number and date parsing is locale-aware.** BG uses `1 234,56` and dates like `31.12.2025`. Never use `parseFloat` on raw strings; go through `parseAmount(str, {decimal, thousands})` into a `Decimal`.
3. **Sign convention:** store `amount` as positive plus `direction` (`in` / `out`). Many banks use separate debit and credit columns. The template defines which.
4. **Templates:** each `import_templates` row has `detection` (header signature / filename regex), `column_map`, `date_format`, `decimal_sep` and `encoding`. Global templates cover the major BG banks; the org can save its own **[verify each bank's current export format with real anonymised samples]**.
5. **Unknown format:** show a column mapper with a preview of the first 10 rows. Optionally ask Claude to suggest a mapping from the header + 5 sample rows (structured output). The user always confirms.
6. **Dedupe hash:** `sha256(org_id | account_ref | booked_at | amount | direction | normalised_description)`, with a unique constraint. Overlapping re-imports are safe.
7. **Currency:** store the original currency. Compute `amount_eur` (BGN fixed 1.95583, others at the ECB daily rate on the booking date).
8. **Partial failure:** valid rows are imported. Invalid rows go to `error_report` with a row number and reason, and can be downloaded as CSV.
9. **Jobs:** parsing runs in Trigger.dev. Report progress every 500 rows. Make jobs idempotent and resumable.
10. **Security:** max file 20 MB, MIME sniffing, virus scan, CSV formula-injection protection on any re-export, and raw files are deleted after the retention period.
11. **Open Banking (Phase 3):** go through the `BankDataProvider` interface (`listAccounts`, `fetchTransactions(since)`, `consentStatus`). Tokens are encrypted. Sync daily. Remind users 14 days and 3 days before consent expiry.
12. **Accounting exports:** map ledger accounts (the Bulgarian chart of accounts: 60x expense accounts such as 601 materials and 602 external services) to categories as a strong signal **[verify with partner accountants]**.

## Supported formats roadmap

| Format | Phase |
|---|---|
| CSV / XLSX (bank templates + generic mapper) | 1 |
| CAMT.053 XML (ISO 20022) | 1 |
| MT940 | 1 |
| Accounting exports (Microinvest, Ajur, Plus Minus, Business Navigator...) | 3 |
| PDF statements and utility bills (text extraction → Claude vision fallback) | 3 |
| Open Banking AIS | 3 |

## Tests

Put a fixture per template in `packages/ingest/__fixtures__/` (anonymised): encoding, separators, debit/credit columns, a multi-currency case, duplicates and a malformed row. Each fixture has an expected JSON output.
