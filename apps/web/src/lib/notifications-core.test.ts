import { describe, expect, it } from "vitest";
import {
  escapeHtml,
  groupForEmail,
  inviteEmail,
  NOTIFICATION_KINDS,
  notificationEmail,
  notificationView,
} from "./notifications-core";

const SAMPLE: Record<string, Record<string, unknown>> = {
  share_link_viewed: { label: "Банка ДСК", day: "2026-12-13" },
  report_issued: { kind: "esg_passport", year: 2025, version: 2, verifyCode: "7K3M-Q9TX-4HDE" },
  passport_expiring: { year: 2025, validUntil: "2027-01-10", days: 1 },
  passport_expired: { year: 2024, validUntil: "2026-12-10" },
  trial_ending: { endsAt: "2026-12-15T10:00:00Z" },
  action_due: { title: "LED", dueDate: "2026-12-20" },
  action_overdue: { title: "LED", dueDate: "2026-12-01" },
  data_stale: { lastImportAt: "2026-10-01T08:00:00Z" },
  support_access_requested: { accessId: "s1", staff: "Мария Поддръжкова", reason: "Липсват данни" },
  break_glass_opened: { accessId: "s2", staff: "Иван Админов", reason: "Спешна проверка" },
  approval_requested: { approvalId: "a1", kind: "vsme_basic", year: 2025, note: "Моля, вижте B3" },
  approval_decided: {
    approvalId: "a1",
    kind: "esg_passport",
    year: 2025,
    approved: false,
    note: "Липсва ЕИК",
  },
};

describe("notification texts", () => {
  it("has a title, text and link for every kind in both languages", () => {
    for (const kind of NOTIFICATION_KINDS) {
      for (const locale of ["bg", "en"] as const) {
        const v = notificationView({ kind, payload: SAMPLE[kind]! }, locale);
        expect(v.title.length, `${kind} ${locale}`).toBeGreaterThan(5);
        expect(v.body).not.toMatch(/\{|\}/u);
        expect(v.href).toMatch(/^\//u);
      }
    }
  });

  it("names the report and its decision in approval notifications", () => {
    const asked = notificationView(
      { kind: "approval_requested", payload: SAMPLE.approval_requested! },
      "bg",
    );
    expect(asked.title).toBe("VSME отчетът за 2025 чака вашето одобрение");
    expect(asked.body).toContain("„Моля, вижте B3“");
    expect(asked.href).toBe("/reports/vsme?year=2025#approval");
    const back = notificationView(
      { kind: "approval_decided", payload: SAMPLE.approval_decided! },
      "en",
    );
    expect(back.title).toBe("Sent back: ESG Passport for 2025");
    expect(back.href).toBe("/reports?year=2025#approval");
    const ok = notificationView(
      {
        kind: "approval_decided",
        payload: { ...SAMPLE.approval_decided!, approved: true, note: null },
      },
      "en",
    );
    expect(ok.title).toBe("Approved: ESG Passport for 2025");
    expect(ok.body).toBe("It can now be issued.");
  });

  it("fills in the facts and plurals", () => {
    const en = notificationView(
      { kind: "passport_expiring", payload: SAMPLE.passport_expiring! },
      "en",
    );
    expect(en.title).toBe("Your ESG Passport expires in 1 day");
    expect(en.body).toContain("10/01/2027");
    const bg = notificationView(
      { kind: "share_link_viewed", payload: SAMPLE.share_link_viewed! },
      "bg",
    );
    expect(bg.body).toBe("Линкът за „Банка ДСК“ беше отворен на 13.12.2026.");
    const vsme = notificationView(
      { kind: "report_issued", payload: { ...SAMPLE.report_issued!, kind: "vsme_basic" } },
      "en",
    );
    expect(vsme.title).toBe("A new VSME report was issued");
    expect(vsme.href).toBe("/reports/vsme");
  });
});

describe("emails", () => {
  it("escapes what people typed and links into the app", () => {
    const mail = notificationEmail({
      locale: "en",
      organizationName: "A & B <Ltd>",
      items: [
        { kind: "share_link_viewed", payload: { label: "<script>x</script>", day: "2026-12-13" } },
      ],
      siteUrl: "https://app.example",
      digest: false,
    });
    expect(mail.subject).toBe("Your shared passport was opened");
    expect(mail.html).not.toContain("<script>");
    expect(mail.html).toContain("&lt;script&gt;");
    expect(mail.html).toContain("A &amp; B &lt;Ltd&gt;");
    expect(mail.html).toContain('href="https://app.example/en/reports#share"');
    expect(mail.text).toContain("https://app.example/en/notifications#settings");
  });

  it("summarises several notifications, and the daily digest", () => {
    const items = [
      { kind: "action_due" as const, payload: SAMPLE.action_due! },
      { kind: "data_stale" as const, payload: SAMPLE.data_stale! },
    ];
    const many = notificationEmail({
      locale: "bg",
      organizationName: "Фирма",
      items,
      siteUrl: "https://x",
      digest: false,
    });
    expect(many.subject).toBe("2 нови известия от Фирма");
    const digest = notificationEmail({
      locale: "en",
      organizationName: "Co",
      items: items.slice(0, 1),
      siteUrl: "https://x",
      digest: true,
    });
    expect(digest.subject).toBe("Your daily summary for Co: 1 notification");
  });

  it("writes the invitation in the chosen language", () => {
    const mail = inviteEmail({
      locale: "bg",
      organizationName: "Бързи Пратки ЕООД",
      inviterName: null,
      role: "contributor",
      link: "https://app.example/bg/invite/abc",
    });
    expect(mail.subject).toBe("Колега Ви кани в Бързи Пратки ЕООД в ESG CRM");
    expect(mail.text).toContain("като Сътрудник");
    expect(mail.html).toContain('href="https://app.example/bg/invite/abc"');
  });

  it("groups per person and company", () => {
    const g = groupForEmail([
      { user_id: "a", organization_id: "1", id: "x" },
      { user_id: "b", organization_id: "1", id: "y" },
      { user_id: "a", organization_id: "1", id: "z" },
    ]);
    expect(g.map((x) => x.map((r) => r.id))).toEqual([["x", "z"], ["y"]]);
    expect(escapeHtml(`"'&`)).toBe("&quot;&#39;&amp;");
  });
});
