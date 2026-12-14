import {
  assignableRoles,
  can,
  canManageMember,
  isSection,
  type Role,
  type Section,
} from "@esg/auth";
import { formatDate, formatDateTime, type Locale } from "@esg/i18n";
import { SUPPORT_MINUTES } from "@esg/auth";
import { getTranslations } from "next-intl/server";
import { Badge, Button, Card, CardBody, CardHeader, PageHeader, StatusBadge } from "@esg/ui";
import { FormMessage, SubmitButton } from "@/components/form";
import { loadRequireApproval } from "@/lib/approvals";
import { getActiveMembership, getMemberships, getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import {
  decideSupportAccess,
  endSupportAccess,
  revokeInvitation,
  setRequireApproval,
} from "./actions";
import { InviteForm, MemberControls, SectionControls } from "./forms";

export default async function TeamPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const locale = (await params).locale as Locale;
  const query = await searchParams;
  const user = (await getUser())!;
  const active = (await getActiveMembership(await getMemberships(user.id)))!;
  const supabase = await createClient();
  const t = await getTranslations("team");
  const tRoles = await getTranslations("roles");
  const tSections = await getTranslations("sections");
  const tAudit = await getTranslations("team.audit");

  const { data: members } = await supabase
    .from("memberships")
    .select("id, user_id, role")
    .eq("organization_id", active.organizationId)
    .eq("status", "active");
  const { data: assignments } = await supabase
    .from("section_assignments")
    .select("membership_id, section")
    .eq("organization_id", active.organizationId);
  const sectionsOf = new Map<string, Section[]>();
  for (const a of assignments ?? []) {
    if (!isSection(a.section)) continue;
    const list = sectionsOf.get(a.membership_id as string) ?? [];
    list.push(a.section);
    sectionsOf.set(a.membership_id as string, list);
  }

  const canAudit = can(active.role, "audit.view");
  const { data: audit } = canAudit
    ? await supabase
        .from("audit_log")
        .select("id, actor_id, target_user_id, action, details, created_at")
        .eq("organization_id", active.organizationId)
        .order("created_at", { ascending: false })
        .limit(50)
    : { data: [] };

  const userIds = [
    ...new Set([
      ...(members ?? []).map((m) => m.user_id as string),
      ...(audit ?? []).map((a) => a.actor_id as string | null).filter((id) => id != null),
    ]),
  ];
  const { data: profiles } = userIds.length
    ? await supabase.from("profiles").select("id, full_name").in("id", userIds)
    : { data: [] };
  const names = new Map(
    (profiles ?? []).map((p) => [p.id as string, p.full_name as string | null]),
  );

  const canInvite = can(active.role, "members.invite");
  const { data: invitations } = canInvite
    ? await supabase
        .from("invitations")
        .select("id, email, role, expires_at")
        .eq("organization_id", active.organizationId)
        .is("accepted_at", null)
        .is("revoked_at", null)
        .gt("expires_at", new Date().toISOString())
        .order("created_at", { ascending: false })
    : { data: [] };

  const requireApproval = await loadRequireApproval(supabase, active.organizationId);
  // Our support team's access requests (step 2.10): owners and admins decide.
  const decidesSupport = can(active.role, "members.manage") && !active.support;
  const { data: supportRows } = decidesSupport
    ? await supabase.rpc("org_support_access", { org: active.organizationId })
    : { data: [] };
  const support = (supportRows ?? []) as Array<{
    id: string;
    kind: "consent" | "break_glass";
    status: "requested" | "active" | "declined" | "ended";
    reason: string;
    staff: string | null;
    requested_at: string;
    decided_by: string | null;
    expires_at: string | null;
  }>;
  const tSupport = await getTranslations("team.support");
  const canSetApproval = can(active.role, "org.update");
  const roles = assignableRoles(active.role);
  const canAssign = can(active.role, "sections.assign");
  const roleName = (r: unknown) => (typeof r === "string" && isRoleKey(r) ? tRoles(r) : "");
  const describe = (action: string, d: Record<string, unknown>) => {
    const values = {
      email: String(d.email ?? ""),
      role: roleName(d.role),
      from: action === "member.role_changed" ? roleName(d.from) : String(d.from ?? ""),
      to: action === "member.role_changed" ? roleName(d.to) : String(d.to ?? ""),
      section: isSection(d.section) ? tSections(d.section) : "",
      grantor: String(d.grantor ?? ""),
      grantee: String(d.grantee ?? ""),
      reason: String(d.reason ?? ""),
      minutes: String(d.minutes ?? ""),
    };
    const key = action.replace(".", "_");
    return tAudit.has(`actions.${key}`) ? tAudit(`actions.${key}`, values) : action;
  };

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("subtitle", { organization: active.organizationName })}
      />

      <Card aria-labelledby="members-heading">
        <CardHeader titleId="members-heading" title={t("members")} />
        <ul className="divide-y divide-border">
          {(members ?? []).map((m) => {
            const role = m.role as Role;
            const isSelf = m.user_id === user.id;
            return (
              <li
                key={m.id as string}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 px-6 py-3 text-sm"
              >
                <span className="min-w-40 flex-1 font-medium">
                  {names.get(m.user_id as string) ?? t("noName")}
                  {isSelf ? (
                    <span className="font-normal text-secondary"> ({t("you")})</span>
                  ) : null}
                </span>
                <Badge>
                  <span className="sr-only">{t("role")}: </span>
                  {tRoles(role)}
                </Badge>
                {!isSelf && canManageMember(active.role, role) ? (
                  <div className="w-full sm:w-auto">
                    <MemberControls membershipId={m.id as string} role={role} roles={roles} />
                  </div>
                ) : null}
                {role === "contributor" ? (
                  <div className="w-full">
                    <p className="mb-1 text-xs text-secondary">{t("sections.title")}</p>
                    {canAssign ? (
                      <SectionControls
                        organizationId={active.organizationId}
                        membershipId={m.id as string}
                        assigned={sectionsOf.get(m.id as string) ?? []}
                        name={names.get(m.user_id as string) ?? t("noName")}
                      />
                    ) : (
                      <p className="text-sm">
                        {(sectionsOf.get(m.id as string) ?? [])
                          .map((sec) => tSections(sec))
                          .join(", ") || t("sections.none")}
                      </p>
                    )}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </Card>

      {canInvite ? (
        <>
          <Card>
            <CardHeader title={t("invite.title")} />
            <CardBody>
              <InviteForm organizationId={active.organizationId} roles={roles} />
            </CardBody>
          </Card>

          <Card>
            <CardHeader title={t("pending.title")} />
            <CardBody>
              {invitations?.length ? (
                <ul className="flex flex-col divide-y divide-border text-sm">
                  {invitations.map((inv) => (
                    <li key={inv.id as string} className="flex flex-wrap items-center gap-3 py-2">
                      <span className="font-medium">{inv.email as string}</span>
                      <Badge>{tRoles(inv.role as Role)}</Badge>
                      <span className="text-secondary">
                        {t("pending.expires", {
                          date: formatDate(inv.expires_at as string, locale),
                        })}
                      </span>
                      <form action={revokeInvitation} className="ml-auto">
                        <input type="hidden" name="invitationId" value={inv.id as string} />
                        <SubmitButton variant="danger" size="sm">
                          {t("pending.revoke")}
                        </SubmitButton>
                      </form>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-secondary">{t("pending.none")}</p>
              )}
            </CardBody>
          </Card>
        </>
      ) : null}

      <Card id="approval" aria-labelledby="approval-heading">
        <CardHeader titleId="approval-heading" title={t("approval.title")} />
        <CardBody className="flex flex-col gap-3 text-sm">
          <p className="text-secondary">{t("approval.intro")}</p>
          {query.approvalSaved ? (
            <FormMessage tone="info">{t("approval.saved")}</FormMessage>
          ) : null}
          {query.approvalError ? (
            <FormMessage tone="error">{t("approval.error")}</FormMessage>
          ) : null}
          {canSetApproval ? (
            <form action={setRequireApproval} className="flex flex-col gap-3">
              <input type="hidden" name="organizationId" value={active.organizationId} />
              <input type="hidden" name="locale" value={locale} />
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  name="requireApproval"
                  defaultChecked={requireApproval}
                  className="mt-0.5 size-4"
                />
                <span>{t("approval.label")}</span>
              </label>
              <div>
                <SubmitButton variant="secondary" size="sm">
                  {t("approval.save")}
                </SubmitButton>
              </div>
            </form>
          ) : (
            <p className="font-medium">{requireApproval ? t("approval.on") : t("approval.off")}</p>
          )}
        </CardBody>
      </Card>

      {decidesSupport ? (
        <Card id="support" aria-labelledby="support-heading">
          <CardHeader titleId="support-heading" title={tSupport("title")} />
          <CardBody className="flex flex-col gap-4 text-sm">
            <p className="text-secondary">{tSupport("intro")}</p>
            {query.support === "allowed" ||
            query.support === "declined" ||
            query.support === "ended" ? (
              <FormMessage tone="info">{tSupport(`outcome.${query.support}`)}</FormMessage>
            ) : null}
            {query.supportError ? (
              <FormMessage tone="error">{tSupport("error")}</FormMessage>
            ) : null}
            {support.length === 0 ? (
              <p className="text-secondary">{tSupport("none")}</p>
            ) : (
              <ul className="flex flex-col divide-y divide-border border-t border-border">
                {support.map((a) => (
                  <li key={a.id} className="flex flex-col gap-2 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge
                        status={
                          a.status === "active"
                            ? "warning"
                            : a.status === "requested"
                              ? "serious"
                              : "neutral"
                        }
                      >
                        {tSupport(`state.${a.status}`)}
                      </StatusBadge>
                      <span className="font-medium">
                        {a.kind === "break_glass"
                          ? tSupport("breakGlass", { name: a.staff ?? "—" })
                          : tSupport("asked", { name: a.staff ?? "—" })}
                      </span>
                      <span className="text-secondary">
                        {formatDateTime(a.requested_at, locale)}
                      </span>
                    </div>
                    <p className="break-words">{tSupport("reason", { reason: a.reason })}</p>
                    {a.status === "active" && a.expires_at ? (
                      <p className="text-secondary">
                        {tSupport("until", { time: formatDateTime(a.expires_at, locale) })}
                      </p>
                    ) : null}
                    {a.status === "requested" && a.kind === "consent" ? (
                      <form action={decideSupportAccess} className="flex flex-wrap items-end gap-2">
                        <input type="hidden" name="locale" value={locale} />
                        <input type="hidden" name="accessId" value={a.id} />
                        <label className="flex flex-col gap-1">
                          <span className="font-medium">{tSupport("duration")}</span>
                          <select
                            name="minutes"
                            defaultValue="30"
                            className="h-9 rounded-[var(--radius-input)] border border-border-strong bg-surface-1 px-2"
                          >
                            {SUPPORT_MINUTES.map((m) => (
                              <option key={m} value={m}>
                                {tSupport("minutes", { count: m })}
                              </option>
                            ))}
                          </select>
                        </label>
                        <SubmitButton size="sm" name="decision" value="allow">
                          {tSupport("allow")}
                        </SubmitButton>
                        <SubmitButton size="sm" variant="secondary" name="decision" value="decline">
                          {tSupport("decline")}
                        </SubmitButton>
                      </form>
                    ) : null}
                    {a.status === "active" ? (
                      <form action={endSupportAccess}>
                        <input type="hidden" name="locale" value={locale} />
                        <input type="hidden" name="accessId" value={a.id} />
                        <Button type="submit" variant="secondary" size="sm">
                          {tSupport("end")}
                        </Button>
                      </form>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      ) : null}

      {canAudit ? (
        <Card aria-labelledby="audit-heading">
          <CardHeader titleId="audit-heading" title={tAudit("title")} />
          <CardBody>
            <p className="mb-3 text-sm text-secondary">{tAudit("subtitle")}</p>
            {audit?.length ? (
              <div className="relative overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-xs text-secondary">
                    <tr>
                      <th scope="col" className="py-2 pr-4 font-medium">
                        {tAudit("when")}
                      </th>
                      <th scope="col" className="py-2 pr-4 font-medium">
                        {tAudit("who")}
                      </th>
                      <th scope="col" className="py-2 font-medium">
                        {tAudit("what")}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {audit.map((a) => (
                      <tr key={a.id as string}>
                        <td className="py-2 pr-4 whitespace-nowrap text-secondary">
                          {formatDateTime(a.created_at as string, locale)}
                        </td>
                        <td className="py-2 pr-4">
                          {a.actor_id
                            ? (names.get(a.actor_id as string) ??
                              (STAFF_ACTIONS.has(a.action as string)
                                ? tAudit("staffActor")
                                : t("noName")))
                            : tAudit("system")}
                        </td>
                        <td className="py-2">
                          {describe(
                            a.action === "member.added" && a.actor_id === a.target_user_id
                              ? "member.joined"
                              : (a.action as string),
                            (a.details ?? {}) as Record<string, unknown>,
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-secondary">{tAudit("none")}</p>
            )}
          </CardBody>
        </Card>
      ) : null}
    </>
  );
}

// Changes made by our own support team (step 2.10); their names are not shown to customers.
const STAFF_ACTIONS = new Set([
  "support.requested",
  "support.break_glass",
  "support.ended",
  "org.suspended",
  "org.restored",
]);

function isRoleKey(value: string): value is Role {
  return ["owner", "admin", "approver", "operator", "contributor", "viewer"].includes(value);
}
