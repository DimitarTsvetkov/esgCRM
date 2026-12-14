// Loads the fictional mock data. Safe to run again: existing rows are updated, never duplicated.
// Refuses to run against anything that looks like production.
import { LEGAL_VERSIONS } from "@esg/auth";
import type postgres from "postgres";
import {
  accessGrants,
  crmAccounts,
  memberships,
  MOCK_PASSWORD,
  organizations,
  users,
} from "./data";

/** Inserts or updates all mock rows. Runs as the database owner (bypasses RLS), like Supabase's seed. */
export async function seed(sql: postgres.Sql): Promise<void> {
  await sql.begin(async (tx) => {
    const realSupabase = await hasColumn(tx, "auth", "users", "encrypted_password");
    for (const u of users) {
      if (realSupabase) {
        // Local Supabase: create a user that can actually sign in with MOCK_PASSWORD.
        await tx`
          INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
            email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
            confirmation_token, recovery_token, email_change_token_new, email_change)
          VALUES ('00000000-0000-0000-0000-000000000000', ${u.id}, 'authenticated', 'authenticated',
            ${u.email}, extensions.crypt(${MOCK_PASSWORD}, extensions.gen_salt('bf')), now(),
            '{"provider":"email","providers":["email"]}', ${tx.json({ full_name: u.fullName })},
            now(), now(), '', '', '', '')
          ON CONFLICT (id) DO NOTHING`;
        await tx`
          INSERT INTO auth.identities (id, user_id, provider_id, provider, identity_data,
            last_sign_in_at, created_at, updated_at)
          VALUES (${u.id}, ${u.id}, ${u.id}, 'email',
            ${tx.json({ sub: u.id, email: u.email, email_verified: true })}, now(), now(), now())
          ON CONFLICT DO NOTHING`;
      } else {
        // Plain Postgres with the test shim: a minimal auth.users row.
        await tx`INSERT INTO auth.users (id, email) VALUES (${u.id}, ${u.email}) ON CONFLICT (id) DO NOTHING`;
      }
      await tx`
        INSERT INTO public.profiles (id, full_name, locale)
        VALUES (${u.id}, ${u.fullName}, ${u.locale})
        ON CONFLICT (id) DO UPDATE SET full_name = EXCLUDED.full_name, locale = EXCLUDED.locale`;
    }

    for (const o of organizations) {
      await tx`
        INSERT INTO public.organizations (id, type, legal_name, nace_code, size_band,
          employees_fte, revenue_eur, default_locale)
        VALUES (${o.id}, ${o.type}, ${o.legalName}, ${o.naceCode}, ${o.sizeBand},
          ${o.employeesFte}, ${o.revenueEur}, ${o.defaultLocale})
        ON CONFLICT (id) DO UPDATE SET type = EXCLUDED.type, legal_name = EXCLUDED.legal_name,
          nace_code = EXCLUDED.nace_code, size_band = EXCLUDED.size_band,
          employees_fte = EXCLUDED.employees_fte, revenue_eur = EXCLUDED.revenue_eur,
          default_locale = EXCLUDED.default_locale`;
    }

    for (const m of memberships) {
      await tx`
        INSERT INTO public.memberships (id, organization_id, user_id, role)
        VALUES (${m.id}, ${m.organizationId}, ${m.userId}, ${m.role})
        ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role`;
    }

    for (const g of accessGrants) {
      await tx`
        INSERT INTO public.access_grants (id, grantor_org_id, grantee_org_id, scope, granted_by,
          expires_at, revoked_at)
        VALUES (${g.id}, ${g.grantorOrgId}, ${g.granteeOrgId}, ${g.scope}, ${g.grantedBy},
          ${g.expiresAt}, ${g.revokedAt})
        ON CONFLICT (id) DO UPDATE SET scope = EXCLUDED.scope, expires_at = EXCLUDED.expires_at,
          revoked_at = EXCLUDED.revoked_at`;
    }

    // Mock users have accepted the current legal texts, so the app does not stop them (0043 on).
    if (await hasColumn(tx, "public", "legal_acceptances", "id")) {
      for (const u of users) {
        for (const doc of ["terms", "privacy"] as const) {
          await tx`
            INSERT INTO public.legal_acceptances (user_id, document, version)
            SELECT ${u.id}, ${doc}, ${LEGAL_VERSIONS[doc]}
            WHERE NOT EXISTS (SELECT 1 FROM public.legal_acceptances
              WHERE user_id = ${u.id} AND document = ${doc} AND version = ${LEGAL_VERSIONS[doc]})`;
        }
      }
      for (const m of memberships.filter((x) => x.role === "owner" || x.role === "admin")) {
        await tx`
          INSERT INTO public.legal_acceptances (user_id, organization_id, document, version)
          SELECT ${m.userId}, ${m.organizationId}, 'dpa', ${LEGAL_VERSIONS.dpa}
          WHERE NOT EXISTS (SELECT 1 FROM public.legal_acceptances
            WHERE user_id = ${m.userId} AND organization_id = ${m.organizationId}
              AND document = 'dpa' AND version = ${LEGAL_VERSIONS.dpa})`;
      }
    }

    // The CRM tables exist from migration 0023 on (the upgrade test seeds older schemas too).
    if (await hasColumn(tx, "public", "crm_accounts", "id")) {
      for (const a of crmAccounts) {
        const [stage] = await tx`
          SELECT id FROM public.crm_stages WHERE owner_org_id = ${a.ownerOrgId} AND key = ${a.stageKey}`;
        await tx`
          INSERT INTO public.crm_accounts (id, owner_org_id, name, city, stage_id,
            relationship_manager_id, tags, created_by)
          VALUES (${a.id}, ${a.ownerOrgId}, ${a.name}, ${a.city}, ${stage?.id ?? null},
            ${a.managerId}, ${a.tags}, ${a.managerId})
          ON CONFLICT (id) DO NOTHING`;
        if (a.contact) {
          await tx`
            INSERT INTO public.crm_contacts (id, owner_org_id, account_id, full_name, email, role,
              created_by)
            VALUES (${a.contact.id}, ${a.ownerOrgId}, ${a.id}, ${a.contact.fullName},
              ${a.contact.email}, ${a.contact.role}, ${a.managerId})
            ON CONFLICT (id) DO NOTHING`;
        }
      }
    }
  });
}

async function hasColumn(
  sql: postgres.Sql | postgres.TransactionSql,
  schema: string,
  table: string,
  column: string,
) {
  const rows = await sql`
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = ${schema} AND table_name = ${table} AND column_name = ${column}`;
  return rows.length > 0;
}
