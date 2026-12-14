# 02: Product modules & CRM specification

Each module lists user stories (US) and acceptance criteria (AC). IDs are stable, so you can reference them in specs, commits and tests.

---

## M1. Accounts, organisations & roles

**Entities:** Organization (tenant), Membership, Role, Site, PartnerGrant.

Full roles and permission matrix, including the operator role and our platform staff: [10: User roles & permissions](10-roles-permissions.md).

| Role | Scope |
|---|---|
| `owner` | Everything, including billing and deleting the org |
| `admin` | Everything except billing ownership |
| `contributor` | Enter data and upload evidence in assigned sections only |
| `viewer` | Read-only dashboard and reports |
| `partner_accountant` | Granted by the client org. Acts on its behalf, and every action is logged with the partner identity. |
| `requester` (bank or buyer user) | Sees only what the SME shared with it |

- **US-1.1** As an SME owner, I sign up with email or Google and create my company by entering my ЕИК (UIC), so that the company name and address prefill.
  - AC: the ЕИК is validated (9 or 13 digits plus checksum). Optional lookup in the Commercial Register („Търговски регистър") **[verify API/data availability]**. Otherwise manual entry.
- **US-1.2** As an owner, I invite colleagues with a role and assign them questionnaire sections.
- **US-1.3** As an owner, I grant my accountant's firm access and can revoke it at any time.
- **US-1.4** As a user, I switch between the organisations I belong to (an org switcher in the top bar).

## M2. Onboarding wizard ("10 minutes to your first numbers")

The steps are a progress stepper with 5 steps, saved as you go:

1. **Company:** ЕИК, legal name, NACE code (searchable in BG/EN), size band, reporting year, currency (EUR).
2. **Operations:** number of sites (address, type: office/warehouse/plant/shop), own vehicles (count, fuel type), heating type.
3. **People:** headcount (FTE), gender split (optional now).
4. **Data source:** upload a bank statement, connect a bank (Phase 3), import an accounting export, or "enter manually".
5. **Goal:** why you are here (bank asked / customer asked / tender / own initiative). This sets defaults for which report to create first.

- **AC:** median completion < 10 minutes (measured). Every step has "skip for now". The company profile completeness shows in the dashboard.

## M3. Data inbox & ingestion

- **US-3.1** I upload one or more files (CSV, XLSX, XML CAMT.053, MT940, PDF statements in Phase 3). The system detects the bank template or asks me to map columns once, then remembers the mapping.
- **US-3.2** I see an import summary: rows read, duplicates skipped, period covered, total in/out, and errors with the reason.
- **US-3.3** I connect my bank through Open Banking (Phase 3). I see the consent expiry date and get a reminder before renewal.
- **US-3.4** I upload utility bills as PDF or photo. The system extracts supplier, period, kWh or m³ and amount, and asks me to confirm (Phase 3).
- **AC:** idempotent imports (each transaction gets a hash of date + amount + normalised description + account). Imports run as background jobs with a progress indicator. Partial failures don't block the rest.

## M4. Transaction review (AI categorisation)

- **US-4.1** I see my transactions grouped as **Auto-categorised** / **Needs review** / **Excluded (not emission-relevant)**: salaries, taxes, loans, internal transfers.
- **US-4.2** For each item I see the suggested ESG category, the GHG scope, a confidence badge and a one-line reason. I can accept or change it, in bulk too.
- **US-4.3** When I correct a counterparty's category, I'm offered "apply to all past and future transactions from this counterparty" (a learned rule).
- **US-4.4** For fuel and energy lines, I can add the quantity (litres or kWh) to upgrade from spend-based to activity-based.
- **AC:** confidence < 0.85 → Needs review. Rules always win over AI. Every override is logged and feeds the eval set.

## M5. Activity data & questionnaires (VSME)

- Section-by-section forms that mirror VSME B1–B11 (later C1–C9). Each field has: help text (BG/EN), unit, validation, the evidence attachment, the owner, and a status (empty / draft / complete / approved).
- Smart prefill: B3 comes from the calc engine, B1 from the profile, and B8 headcount from onboarding.
- "Not applicable" with a mandatory reason, so it counts as complete for completeness.
- **AC:** autosave, offline-safe drafts, a comment thread per field, a change history per field.

## M6. Calculation engine (deterministic)

- Input: categorised transactions + activity data + factor set version.
- Output: emission line items (kg CO₂e) with scope, category, method, factor ID and quality tier, aggregated by month, site, scope and category.
- Recalculation is triggered by new data or a factor update. Old reports keep their snapshot (immutable).
- **AC:** golden dataset tests pass. A recalculation for 10k transactions takes < 10 s. Each total can be drilled down to its line items.

## M7. Dashboard & analytics

See `05-design-system-dashboards.md` for the layout. Key widgets:

- KPI tiles: total tCO₂e, intensity (tCO₂e / €M revenue), per employee, YoY change, ESG score, data completeness
- Scope breakdown (donut or 100% bar), monthly emissions (stacked bars by scope), top 10 emission categories (horizontal bars), category → scope flow (Sankey), energy mix (renewable vs non-renewable), data-quality mix, target pathway (actual vs target line), benchmark vs sector (bullet chart), E/S/G sub-score bars, VSME section progress list
- Filters: reporting period, site, scope. One filter row at the top, shared by all widgets.

## M8. ESG score & completeness

- E, S and G sub-scores from 0 to 100 and an overall score with an A–E band, plus completeness from 0 to 100%.
- A methodology page linked from every score shows the questions or metrics and the points each one gives.
- "How to improve" lists the top 5 actions ranked by score gain and effort.

## M9. Targets & action plan

- Set a base year and a target, for example −42% Scope 1+2 by 2030 (a 1.5°C-aligned linear path as the default suggestion).
- An action library (BG/EN) with tagged estimated reduction and cost band: switch to a green electricity tariff, LED retrofit, eco-driving training, EV or hybrid vehicles, heat pump, solar PV on the roof, rail instead of truck for long haul, remote-work policy, a waste separation contract.
- Each action has an owner, a due date and a status. Completed actions show on the passport.

## M10. Reports & ESG Passport

| Output | Content | Formats |
|---|---|---|
| **ESG Passport** (1–2 pages) | Company, period, headline emissions by scope, intensity, energy mix, ESG score band, key policies, top actions, methodology summary, QR code + verification code, disclaimer | PDF (BG and EN versions) |
| **VSME report** | Full Basic (later Comprehensive) Module disclosures with tables and narrative | PDF, DOCX (later), XLSX datapoint export |
| **Data export** | All line items with factors | XLSX, CSV, JSON |

- Each issued report is an **immutable snapshot**: version, hash, issue date, valid-until date (default 12 months), status (active / superseded / revoked).
- Public verification page `/{locale}/v/{code}`: company name, period, headline figures, issue and expiry dates, status, and a hash check. No other data is shown.
- **AC:** the PDF renders identically in BG and EN with no text overflow, works with Cyrillic fonts, and has an accessible PDF/UA structure where feasible.

## M11. CRM core

This is a CRM in the B2B-relationship sense. The SMEs are the "accounts" managed by partners, banks and buyers. Each workspace type sees its own CRM.

| Object | Fields | Used by |
|---|---|---|
| **Account** (a company in my portfolio) | Name, ЕИК, NACE, size, owner (relationship manager), stage, tags, ESG score, completeness, last activity, linked org (if on the platform) | Partner, bank, buyer |
| **Contact** | Name, email, phone, role, language preference, consent flags | All |
| **Pipeline / stage** | Configurable Kanban, default: Invited → Onboarding → Collecting data → In review → Report issued → Renewal due | Partner, bank, buyer |
| **Data request** | Requester, recipient account, template (VSME Basic / Carbon snapshot / custom), due date, status (sent / opened / in progress / submitted / accepted / rejected), reminders | Bank, buyer → SME |
| **Task** | Title, assignee, due, related object, status | All |
| **Activity** (timeline) | Type (email sent, request opened, data uploaded, report issued, note, call), actor, timestamp, related objects | All, auto-generated |
| **Note** | Rich text, mentions, related object | All |
| **Document / evidence** | File, type, linked datapoint(s), uploaded by, hash | SME, assurer |

- **US-11.1** As an accountant, I see all my clients on a Kanban board by stage, with their score and completeness on each card.
- **US-11.2** As an accountant, I bulk-invite 50 clients from a CSV (name, ЕИК, email). Each one gets a BG invitation email with my firm's branding.
- **US-11.3** As a bank analyst, I send a "VSME Basic" data request to 30 borrowers. I track who has opened, started and submitted it, and send automatic reminders on day 7 and 14.
- **US-11.4** As a buyer, I export all submitted supplier data to XLSX in one standard schema for my own Scope 3 reporting.
- **US-11.5** As any CRM user, I see an account's 360° view: profile, timeline, reports, open requests, tasks and score trend.
- **AC:** list views have saved filters, column chooser, sort, CSV export and server-side pagination (TanStack Table). Every timeline event is generated by domain events, not by hand.

## M12. Notifications

- In-app bell + email (Resend + React Email templates in BG/EN), with a digest option.
- Events: data request received or due soon, import finished, review needed, report issued or expiring, consent expiring, partner access granted.

## M13. Billing

- Stripe Billing: plans, seats, trial (14 days), annual discount, VAT handling (Stripe Tax), invoices in EUR in BG/EN.
- Partner wholesale: one invoice per partner for N client orgs.
- Plan limits are enforced server-side (feature flags per plan).

## M14. Admin console (internal)

- Tenants, users, impersonation (logged, time-limited), factor dataset management (upload a new version, diff it, publish), category taxonomy editor, AI eval dashboard, feature flags, support notes.

## M15. Free "ESG Check" (marketing funnel)

- A public 10-question check in BG/EN, no login. Gives a teaser score band and three tips. An email gate unlocks a PDF summary and starts the trial.
