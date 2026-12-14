# Changing the database without breaking existing data

Three automatic checks protect data that is already in the database. They run in `pnpm lint`,
`pnpm test` and CI, so a breaking change cannot be merged by accident.

| Check                        | What it stops                                                                                                                                                                                                                    | Where                                   |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| **Append-only lock**         | Editing or deleting a migration that has already been applied somewhere. Databases that ran the old version would never see the edit.                                                                                            | `migrations/lock.json`, `pnpm db:check` |
| **Destructive change check** | Dropping or renaming a table or column, changing a column type, making a column required, adding a required column without a default, deleting or truncating rows.                                                               | `scripts/migration-guard.ts`            |
| **Upgrade test**             | Any migration that loses or changes existing rows. For every migration, the test builds the database as it was before it, loads the mock data, applies the migration and checks that every earlier row and value is still there. | `test/seed-and-upgrade.test.ts`         |

## How to change the schema

1. Edit `src/schema.ts`.
2. `pnpm db:generate` creates a new migration in `migrations/`. Never edit an old one.
3. Read the new SQL. Then `pnpm db:lock` locks it.
4. `pnpm test` runs the upgrade test against your change.

## Expand and contract: the safe way to make breaking changes

Never rename or remove in one step. Split it so old and new code both keep working:

1. **Expand:** add the new column or table (nullable, or with a default). Ship code that writes to both old and new.
2. **Migrate:** copy existing data from old to new in a migration.
3. **Switch:** ship code that reads only the new column.
4. **Contract (later, after review):** remove the old column in its own migration, marked with
   `-- destructive-ok: <reason>` on that statement. Take a backup first.

Example, renaming `eik` to `uic`: add `uic`, copy `eik` into it, switch code to `uic`, and only later drop `eik`.

## Rules for new columns

- New columns are nullable or have a default, so existing rows and inserts keep working.
- Money and emissions use `numeric(20,6)`, never `real`, `float` or `integer`.
- Enum values can be added (`ALTER TYPE ... ADD VALUE`), never removed or renamed.
- Every new tenant table needs `organization_id`, RLS enabled, policies and a cross-tenant test.

## Mock data

`pnpm db:seed` loads fictional companies, users, memberships and access grants from `seed/data.ts`
into the local database. It is safe to run repeatedly and refuses to run against a non-local host.
On local Supabase every mock user can sign in with the password in `seed/data.ts`.
Keep the mock data up to date with the schema: the upgrade test uses it.

## Reference tables

Some tables hold reference data that migrations themselves fill, such as `esg_categories`
(the ESG category list from `packages/factors/src/taxonomy.ts`). The upgrade test lets these
tables gain rows; they are listed in `REFERENCE_TABLES` in `test/seed-and-upgrade.test.ts`.
Rows in them are never deleted or renamed, because past categorisations point at them: add a
new code and stop offering the old one instead.
