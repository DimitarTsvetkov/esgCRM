---
name: crm-module-patterns
description: CRM and multi-tenant SaaS patterns for the ESG CRM - organisations, roles, access grants for partners/banks/buyers, accounts, contacts, pipelines (Kanban), data requests, tasks, notes, activity timeline from domain events, notifications, list views. Use when building any CRM, partner-portal, bank/buyer portfolio, onboarding, membership or permission feature.
---

# CRM & multi-tenant patterns

Spec: `docs/plan/02-product-modules-crm.md` (M1, M11, M12). Data model: `docs/plan/04-data-model.md` §1, §8.

## Tenancy & permissions

1. **The org is the tenant.** Every tenant row has `organization_id` (or `owner_org_id` for CRM objects owned by a partner, bank or buyer workspace).
2. **RLS everywhere.** Policies check `membership(auth.uid(), org)`, or an active `access_grant` for cross-org access. Write an RLS test for each new table: org A must not read or write org B.
3. **Permissions in one place:** `can(user, action, resource)` in `packages/auth/permissions.ts`, mirrored by RLS. The UI hides what the user can't do, and the server enforces it anyway.
4. **Delegated actions** (partner acting in a client org) record both `actor_user_id` and `acting_as_org_id` in `audit_log` and on `activities`.

## CRM best practices we follow

- **The 360° account view:** profile header (name, ЕИК, NACE, stage, owner, score, completeness), tabs for Overview · Timeline · Reports · Requests · Tasks · Contacts · Notes.
- **The timeline is generated, not typed.** Domain services write to `domain_events_outbox`. A consumer turns events into `activities`, notifications, webhooks and PostHog events. Manual items are only notes and logged calls.
- **Pipelines are configurable per workspace.** The default stages come from the spec. Stage changes are events, and time-in-stage is computed for reporting.
- **Data requests are the core loop:**
  - status machine `sent → opened → in_progress → submitted → accepted | rejected`, plus `expired`
  - reminders on a schedule (default: day 7, day 14, 3 days before due)
  - the SME sees requests in its inbox and fulfils one by sharing an issued report or answering the questionnaire
- **List views:** saved filters, column chooser, sort, server pagination, CSV export, bulk actions (assign owner, change stage, send request, tag).
- **Bulk import:** CSV with a preview, validation (ЕИК checksum, email), dedupe by ЕИК, and a per-row result report.
- **Invitations:** signed tokens with a 14-day expiry, sent in the recipient's language, with partner branding when a partner sends them.
- **Notifications:** an in-app list + email. Users choose instant or daily digest per event type.
- **Search:** global ⌘K search over accounts, contacts, reports and requests (Postgres full-text with the `simple` config + `unaccent`, and transliteration for Cyrillic/Latin).

## ЕИК validation

9-digit and 13-digit checksum algorithm in `packages/validation/eik.ts`, with unit tests using known valid and invalid samples.

## State machines

Use explicit transition tables (or XState) for `data_requests.status`, `reports.status` and `imports.status`. Invalid transitions throw. Every transition emits an event.
