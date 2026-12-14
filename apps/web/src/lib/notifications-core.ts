// Pure helpers for notifications (step 2.8): the text of each kind, shared by the in-app list and
// the emails, and the email bodies. No I/O here.
import { formatDate, type Locale } from "@esg/i18n";
import bg from "@esg/i18n/messages/bg.json";
import en from "@esg/i18n/messages/en.json";
import { createTranslator } from "next-intl";

export const NOTIFICATION_KINDS = [
  "share_link_viewed",
  "report_issued",
  "passport_expiring",
  "passport_expired",
  "trial_ending",
  "action_due",
  "action_overdue",
  "data_stale",
  "approval_requested",
  "approval_decided",
  "support_access_requested",
  "break_glass_opened",
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];
export const EMAIL_MODES = ["instant", "daily", "off"] as const;
export type EmailMode = (typeof EMAIL_MODES)[number];

export interface NotificationRow {
  kind: NotificationKind;
  payload: Record<string, unknown>;
}

export interface NotificationView {
  title: string;
  body: string;
  /** Path inside the app, without the locale. */
  href: string;
}

const MESSAGES = { bg, en } as const;

/** A translator for one language, usable outside a request (emails, cron jobs). */
export function translator(locale: Locale) {
  return createTranslator({ locale, messages: MESSAGES[locale] });
}

const str = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v) : "");
const date = (v: unknown, locale: Locale) => {
  try {
    return formatDate(str(v), locale);
  } catch {
    return str(v);
  }
};

/** Title, text and link of one notification, in the reader's language. */
export function notificationView(n: NotificationRow, locale: Locale): NotificationView {
  const t = translator(locale);
  const p = n.payload;
  const k = (part: "title" | "body", values: Record<string, string | number> = {}) =>
    t(`notifications.kinds.${n.kind}.${part}` as never, values as never);
  switch (n.kind) {
    case "share_link_viewed":
      return {
        title: k("title"),
        body: k("body", { label: str(p.label), date: date(p.day, locale) }),
        href: "/reports#share",
      };
    case "report_issued": {
      const vsme = p.kind === "vsme_basic";
      return {
        title: k("title", { kind: vsme ? "vsme" : "passport" }),
        body: k("body", {
          kind: vsme ? "vsme" : "passport",
          year: str(p.year),
          version: str(p.version),
          code: str(p.verifyCode),
        }),
        href: vsme ? "/reports/vsme" : "/reports",
      };
    }
    case "passport_expiring":
      return {
        title: k("title", { days: Number(p.days ?? 0) }),
        body: k("body", { year: str(p.year), date: date(p.validUntil, locale) }),
        href: "/reports",
      };
    case "passport_expired":
      return {
        title: k("title"),
        body: k("body", { year: str(p.year), date: date(p.validUntil, locale) }),
        href: "/reports",
      };
    case "trial_ending":
      return {
        title: k("title", { date: date(p.endsAt, locale) }),
        body: k("body"),
        href: "/billing",
      };
    case "action_due":
    case "action_overdue":
      return {
        title: k("title", { title: str(p.title) }),
        body: k("body", { date: date(p.dueDate, locale) }),
        href: "/plan",
      };
    case "data_stale":
      return {
        title: k("title"),
        body: k("body", { date: date(p.lastImportAt, locale) }),
        href: "/imports",
      };
    case "approval_requested":
    case "approval_decided": {
      const vsme = p.kind === "vsme_basic";
      const note = str(p.note);
      const values = { kind: vsme ? "vsme" : "passport", year: str(p.year) };
      const body =
        n.kind === "approval_requested"
          ? k("body", values)
          : k("body", { ...values, approved: p.approved === true ? "yes" : "no" });
      return {
        title:
          n.kind === "approval_requested"
            ? k("title", values)
            : k("title", { ...values, approved: p.approved === true ? "yes" : "no" }),
        body: note ? `${body} ${t("notifications.note", { note })}` : body,
        href: `${vsme ? "/reports/vsme" : "/reports"}?year=${str(p.year)}#approval`,
      };
    }
    case "support_access_requested":
    case "break_glass_opened":
      return {
        title: k("title"),
        body: k("body", { name: str(p.staff), reason: str(p.reason) }),
        href: "/team#support",
      };
  }
}

// ── Emails ──────────────────────────────────────────────────────────────────────

export interface Email {
  subject: string;
  html: string;
  text: string;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** A plain, accessible email layout: one column, real text, a single button. */
function layout(locale: Locale, inner: string, footer: string): string {
  return `<!DOCTYPE html>
<html lang="${locale}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>ESG CRM</title></head>
<body style="margin:0;padding:0;background:#f4f5f4;font-family:Arial,Helvetica,sans-serif;color:#1a1a1a;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5f4;padding:24px 0;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e2e4e2;border-radius:8px;">
<tr><td style="padding:24px 28px 8px;font-size:14px;font-weight:bold;color:#0f6b4f;">ESG CRM</td></tr>
<tr><td style="padding:8px 28px 24px;font-size:15px;line-height:1.5;">${inner}</td></tr>
<tr><td style="padding:16px 28px 24px;border-top:1px solid #e2e4e2;font-size:12px;line-height:1.5;color:#595959;">${footer}</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

function button(href: string, label: string): string {
  return `<p style="margin:24px 0 8px;"><a href="${escapeHtml(href)}" style="display:inline-block;background:#0f6b4f;color:#ffffff;text-decoration:none;font-weight:bold;padding:10px 18px;border-radius:6px;">${escapeHtml(label)}</a></p>`;
}

/**
 * One email for one person and one company: a single notification, or a list (several at once,
 * or the daily digest).
 */
export function notificationEmail(input: {
  locale: Locale;
  organizationName: string;
  items: NotificationRow[];
  siteUrl: string;
  digest: boolean;
}): Email {
  const { locale, organizationName: org, items, siteUrl, digest } = input;
  const t = translator(locale);
  const views = items.map((n) => notificationView(n, locale));
  const url = (path: string) => `${siteUrl}/${locale}${path}`;
  const values = { count: views.length, organization: org };
  const subject =
    views.length === 1 && !digest
      ? views[0]!.title
      : digest
        ? t("emails.notification.digestSubject", values)
        : t("emails.notification.subject", values);
  const intro = digest
    ? t("emails.notification.digestIntro", { organization: org })
    : t("emails.notification.intro", { organization: org });
  const footer = t("emails.notification.footer", { organization: org });
  const settings = t("emails.notification.settings");
  const list = views
    .map(
      (v) =>
        `<li style="margin:0 0 14px;"><a href="${escapeHtml(url(v.href))}" style="color:#0f6b4f;font-weight:bold;">${escapeHtml(v.title)}</a><br>${escapeHtml(v.body)}</li>`,
    )
    .join("");
  const html = layout(
    locale,
    `<p style="margin:0 0 12px;">${escapeHtml(t("emails.greeting"))}</p>
<p style="margin:0 0 16px;">${escapeHtml(intro)}</p>
<ul style="margin:0;padding-left:20px;">${list}</ul>
${button(url("/notifications"), t("emails.notification.cta"))}`,
    `${escapeHtml(footer)} <a href="${escapeHtml(url("/notifications#settings"))}" style="color:#595959;">${escapeHtml(settings)}</a>`,
  );
  const text = [
    t("emails.greeting"),
    "",
    intro,
    "",
    ...views.flatMap((v) => [`• ${v.title}`, `  ${v.body}`, `  ${url(v.href)}`]),
    "",
    `${t("emails.notification.cta")}: ${url("/notifications")}`,
    "",
    `${footer} ${settings}: ${url("/notifications#settings")}`,
  ].join("\n");
  return { subject, html, text };
}

export function inviteEmail(input: {
  locale: Locale;
  organizationName: string;
  inviterName: string | null;
  role: string;
  link: string;
}): Email {
  const t = translator(input.locale);
  const role = t(`roles.${input.role}` as never);
  const values = {
    organization: input.organizationName,
    inviter: input.inviterName ?? t("emails.invite.someone"),
    role,
  };
  const subject = t("emails.invite.subject", values);
  const body = t("emails.invite.body", values);
  const validity = t("emails.invite.validity");
  const ignore = t("emails.invite.ignore");
  const html = layout(
    input.locale,
    `<p style="margin:0 0 12px;">${escapeHtml(t("emails.greeting"))}</p>
<p style="margin:0 0 12px;">${escapeHtml(body)}</p>
<p style="margin:0 0 12px;">${escapeHtml(validity)}</p>
${button(input.link, t("emails.invite.cta"))}
<p style="margin:16px 0 0;font-size:13px;color:#595959;">${escapeHtml(t("emails.invite.linkText"))}<br><span style="word-break:break-all;">${escapeHtml(input.link)}</span></p>`,
    escapeHtml(ignore),
  );
  const text = [
    t("emails.greeting"),
    "",
    body,
    validity,
    "",
    `${t("emails.invite.cta")}: ${input.link}`,
    "",
    ignore,
  ].join("\n");
  return { subject, html, text };
}

/** Groups pending email rows per person and company, keeping their order. */
export function groupForEmail<T extends { user_id: string; organization_id: string }>(
  rows: readonly T[],
): T[][] {
  const groups = new Map<string, T[]>();
  for (const r of rows) {
    const key = `${r.user_id}:${r.organization_id}`;
    const g = groups.get(key);
    if (g) g.push(r);
    else groups.set(key, [r]);
  }
  return [...groups.values()];
}
