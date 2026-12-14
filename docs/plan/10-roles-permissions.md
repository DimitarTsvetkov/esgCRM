# 10: User roles & permissions

Who can do what, for every kind of user: our own team, SME staff, accounting partners, banks and
buyers. The rules hold in three places that must always agree:

1. **Database (the real guard):** Postgres row-level security (RLS) in `packages/db/migrations`.
2. **App logic:** `can(role, action)` in `packages/auth/src/permissions.ts` hides what a user can't do.
3. **Tests:** every rule has an RLS test and a `can()` test. A change to one needs the other two.

## 1. Principles

- **Least privilege.** New users get the smallest role that does the job; higher roles are given, not assumed.
- **Tenant isolation first.** A role only ever applies inside one organisation (or through an explicit grant). No role sees another organisation's data by default, not even our staff.
- **Grants, not shared logins.** Accountants, banks and buyers see an SME's data only through an access grant the SME owner or admin gives and can revoke at any time.
- **Everything sensitive is logged.** Role changes, grants, exports, report issuing, partner actions and any staff access are written to the audit log with the real person's identity.
- **MFA** is required for owners, admins, partner, bank/buyer users and all platform staff (see 08).
- **The last owner can't be removed** (already enforced by the `keep_one_owner` trigger).

## 2. Platform roles (our own team)

Our own team only, in the internal admin console (M14). Customer employees never get these roles. Stored apart from tenant memberships (`platform_staff` table), never as a tenant role.

| Role | BG label | Can | Cannot |
|---|---|---|---|
| `platform_owner` | Собственик на платформата | Everything below, plus manage staff roles and billing settings | Read tenant data without break-glass |
| `platform_admin` | Администратор на платформата | Manage tenants (suspend, restore), feature flags, plans, support notes | Change factor sets without a data steward's review |
| `support_agent` | Агент по поддръжка | Day-to-day support: see tenant list, users, import and job status, resend invitations, run retries; impersonate a user **only** with the customer's consent, time-limited (max 60 min) and logged | Edit ESG data or reports, change roles, export tenant data |
| `data_steward` | Отговорник за данни | Prepare and publish factor sets and the category taxonomy (draft → review → publish, see `packages/factors/UPDATING.md`) | Publish their own draft without a second reviewer; tenant access |
| `support_readonly` | Поддръжка (само преглед) | Read the same screens as an operator | Any change, impersonation |

**Break-glass:** reading a tenant's ESG data needs a recorded reason, a second staff approval and expires in 24 hours. The tenant owner is notified.

## 3. Organisation roles (inside an SME, a partner firm, a bank or a buyer)

owner, admin, contributor and viewer were built in step 0.3 (`membership_role` enum); operator and approver come in 1.10 and 2.9. One role per person per organisation; a person can belong to several organisations with different roles.

| Role | BG label | Summary |
|---|---|---|
| `owner` | Собственик | Everything, including billing, deleting the organisation and managing other owners |
| `admin` | Администратор | Everything except billing ownership, deleting the org and managing owners |
| `operator` | Оператор | The customer's employee who runs the day-to-day data work across **all** sections: uploads bank files and bills, runs imports, reviews AI categorisation, fills in the questionnaire, assigns tasks to contributors. Cannot manage members, grants or billing, and cannot approve or issue reports. |
| `contributor` | Сътрудник | Enter data and upload evidence in assigned sections only |
| `viewer` | Наблюдател | Read-only dashboards and issued reports |
| `approver` *(Phase 2)* | Одобряващ | Contributor rights plus approving questionnaire sections and issuing a report |

## 4. Permission matrix (organisation roles)

✓ = allowed, (A) = only in assigned sections, — = not allowed. Phase shows when the action arrives.

| Action | owner | admin | approver | operator | contributor | viewer | Phase |
|---|---|---|---|---|---|---|---|
| View dashboard and issued reports | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | 0 ✔ |
| Edit company profile | ✓ | ✓ | — | — | — | — | 0 ✔ |
| Invite members, change roles, remove members | ✓ | ✓ | — | — | — | — | 0 ✔ |
| Manage owners, transfer ownership | ✓ | — | — | — | — | — | 0 ✔ |
| Upload bank files, bills and evidence | ✓ | ✓ | ✓ | ✓ | (A) | — | 1 |
| Review AI categorisation, override categories | ✓ | ✓ | ✓ | ✓ | (A) | — | 1 |
| Fill in questionnaire sections | ✓ | ✓ | ✓ | ✓ | (A) | — | 2 |
| Approve sections, issue the ESG report (VS) | ✓ | ✓ | ✓ | — | — | — | 2 |
| Export data (Excel, CSV, JSON) | ✓ | ✓ | ✓ | ✓ | — | — | 2 |
| Grant or revoke partner / bank / buyer access | ✓ | ✓ | — | — | — | — | 0 ✔ (grants), 3 (UI) |
| Answer data requests from banks and buyers | ✓ | ✓ | ✓ | ✓ | — | — | 2 |
| Billing and plan | ✓ | — | — | — | — | — | 2 |
| Delete the organisation | ✓ | — | — | — | — | — | 2 |

## 5. External access (through grants)

An SME's data is shared only through `access_grants` (scope `full` or `reports_only`), created by the SME's owner or admin. The person acting is a member of the **grantee** organisation, with their own role there.

| Grantee | Grant scope | What its members can do in the SME | Phase |
|---|---|---|---|
| Accounting firm (`partner`) | `full` | Partner admins and contributors act like an SME contributor/approver on the client's behalf; every action is logged with the partner identity | 3 |
| Accounting firm | `reports_only` | See issued reports and dashboard | 3 |
| Bank / leasing (`requester`) | `reports_only` | See only what the SME shared or submitted in answer to a request (2.4); score borrowers | 2, 4 |
| Corporate buyer (`requester`) | `reports_only` | See shared reports and supplier data answers | 2, 4 |
| Assurer / consultant (later) | `reports_only` + comments | Review evidence, comment, sign off | Later |

Inside a partner, bank or buyer organisation the same owner/admin/contributor/viewer roles decide who may use the grant (for example, only bank admins and contributors may send data requests).

## 6. Implementation steps (added to the roadmap)

| Step | Deliverable | Phase |
|---|---|---|
| 0.3 ✔ | Organisation roles owner/admin/contributor/viewer, RLS, `can()`, invitations | 0 |
| 1.10 | `operator` role (added to the `membership_role` enum, a non-destructive change), section assignment for contributors (A), audit log table and viewer for role changes and grants | 1 |
| 2.9 | `approver` role, report issuing rights, export permission, billing owner checks | 2 |
| 2.10 | Platform staff roles (`platform_owner`, `platform_admin`, `support_agent`, `data_steward`, `support_readonly`), admin console access, consented and time-limited impersonation, break-glass | 2 |
| 3.8 | Partner grant UI, acting-on-behalf with partner identity in the audit log | 3 |
| 4.9 | Bank/buyer requester access, SSO/SAML for banks | 4 |

Every step ships with RLS tests (one organisation can never read another's data), `can()` tests and BG/EN labels in the glossary.
