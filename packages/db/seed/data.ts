// Fictional mock data for local development, previews and tests.
// Every company and person here is invented. Emails use example.com (reserved, never delivered).
// EIKs are left empty on purpose so a mock company can never match a real registered one.
// IDs are fixed so the seed can run again without creating duplicates.

export const MOCK_PASSWORD = "Demo-Password-2026";

export const users = [
  {
    id: "00000000-0000-4000-a000-000000000001",
    email: "ivana.petrova@example.com",
    fullName: "Ивана Петрова",
    locale: "bg",
  },
  {
    id: "00000000-0000-4000-a000-000000000002",
    email: "georgi.dimitrov@example.com",
    fullName: "Георги Димитров",
    locale: "bg",
  },
  {
    id: "00000000-0000-4000-a000-000000000003",
    email: "maria.ivanova@example.com",
    fullName: "Мария Иванова",
    locale: "bg",
  },
  {
    id: "00000000-0000-4000-a000-000000000004",
    email: "nikolay.stoyanov@example.com",
    fullName: "Николай Стоянов",
    locale: "bg",
  },
  {
    id: "00000000-0000-4000-a000-000000000005",
    email: "elena.koleva@example.com",
    fullName: "Елена Колева",
    locale: "bg",
  },
  {
    id: "00000000-0000-4000-a000-000000000006",
    email: "anna.smith@example.com",
    fullName: "Anna Smith",
    locale: "en",
  },
  {
    id: "00000000-0000-4000-a000-000000000007",
    email: "petar.georgiev@example.com",
    fullName: "Петър Георгиев",
    locale: "bg",
  },
] as const;

type OrgType = "sme" | "partner" | "bank" | "buyer";
type SizeBand = "micro" | "small" | "medium" | "large";

export const organizations: ReadonlyArray<{
  id: string;
  type: OrgType;
  legalName: string;
  naceCode: string | null;
  sizeBand: SizeBand | null;
  employeesFte: string | null;
  revenueEur: string | null;
  defaultLocale: "bg" | "en";
}> = [
  // SMEs: the companies that produce ESG reports.
  {
    id: "00000000-0000-4000-b000-000000000001",
    type: "sme",
    legalName: "Бързи Пратки Демо ЕООД",
    naceCode: "49.41",
    sizeBand: "small",
    employeesFte: "24",
    revenueEur: "3100000",
    defaultLocale: "bg",
  },
  {
    id: "00000000-0000-4000-b000-000000000002",
    type: "sme",
    legalName: "Код и Облак Демо ООД",
    naceCode: "62.01",
    sizeBand: "small",
    employeesFte: "38",
    revenueEur: "2400000",
    defaultLocale: "en",
  },
  {
    id: "00000000-0000-4000-b000-000000000003",
    type: "sme",
    legalName: "Пекарна Изгрев Демо ЕООД",
    naceCode: "10.71",
    sizeBand: "micro",
    employeesFte: "8",
    revenueEur: "420000",
    defaultLocale: "bg",
  },
  // Accounting firm (partner) that manages several SMEs.
  {
    id: "00000000-0000-4000-b000-000000000004",
    type: "partner",
    legalName: "Счетоводна кантора Баланс Демо ООД",
    naceCode: "69.20",
    sizeBand: "micro",
    employeesFte: "6",
    revenueEur: "310000",
    defaultLocale: "bg",
  },
  // Bank that collects ESG data from borrowers.
  {
    id: "00000000-0000-4000-b000-000000000005",
    type: "bank",
    legalName: "Демо Банк АД",
    naceCode: "64.19",
    sizeBand: "large",
    employeesFte: null,
    revenueEur: null,
    defaultLocale: "bg",
  },
  // Corporate buyer that collects supplier data.
  {
    id: "00000000-0000-4000-b000-000000000006",
    type: "buyer",
    legalName: "Пример Ритейл АД",
    naceCode: "47.11",
    sizeBand: "large",
    employeesFte: null,
    revenueEur: null,
    defaultLocale: "en",
  },
];

const [logistics, it, bakery, accountant, bank, buyer] = organizations.map((o) => o.id) as [
  string,
  string,
  string,
  string,
  string,
  string,
];
const [ivana, georgi, maria, nikolay, elena, anna, petar] = users.map((u) => u.id) as [
  string,
  string,
  string,
  string,
  string,
  string,
  string,
];

export const memberships: ReadonlyArray<{
  id: string;
  organizationId: string;
  userId: string;
  role: "owner" | "admin" | "contributor" | "viewer";
}> = [
  {
    id: "00000000-0000-4000-c000-000000000001",
    organizationId: logistics,
    userId: ivana,
    role: "owner",
  },
  {
    id: "00000000-0000-4000-c000-000000000002",
    organizationId: logistics,
    userId: petar,
    role: "contributor",
  },
  { id: "00000000-0000-4000-c000-000000000003", organizationId: it, userId: anna, role: "owner" },
  { id: "00000000-0000-4000-c000-000000000004", organizationId: it, userId: georgi, role: "admin" },
  {
    id: "00000000-0000-4000-c000-000000000005",
    organizationId: bakery,
    userId: maria,
    role: "owner",
  },
  {
    id: "00000000-0000-4000-c000-000000000006",
    organizationId: accountant,
    userId: nikolay,
    role: "owner",
  },
  {
    id: "00000000-0000-4000-c000-000000000007",
    organizationId: bank,
    userId: elena,
    role: "owner",
  },
  {
    id: "00000000-0000-4000-c000-000000000008",
    organizationId: buyer,
    userId: georgi,
    role: "viewer",
  },
];

export const accessGrants: ReadonlyArray<{
  id: string;
  grantorOrgId: string;
  granteeOrgId: string;
  scope: "full" | "reports_only";
  grantedBy: string;
  expiresAt: string | null;
  revokedAt: string | null;
}> = [
  // The accounting firm works inside two client SMEs.
  {
    id: "00000000-0000-4000-d000-000000000001",
    grantorOrgId: logistics,
    granteeOrgId: accountant,
    scope: "full",
    grantedBy: ivana,
    expiresAt: null,
    revokedAt: null,
  },
  {
    id: "00000000-0000-4000-d000-000000000002",
    grantorOrgId: bakery,
    granteeOrgId: accountant,
    scope: "full",
    grantedBy: maria,
    expiresAt: null,
    revokedAt: null,
  },
  // The logistics SME shares its reports with its bank.
  {
    id: "00000000-0000-4000-d000-000000000003",
    grantorOrgId: logistics,
    granteeOrgId: bank,
    scope: "reports_only",
    grantedBy: ivana,
    expiresAt: "2027-12-31T23:59:59Z",
    revokedAt: null,
  },
  // Examples of inactive grants: one expired, one revoked.
  {
    id: "00000000-0000-4000-d000-000000000004",
    grantorOrgId: it,
    granteeOrgId: buyer,
    scope: "reports_only",
    grantedBy: anna,
    expiresAt: "2025-06-30T23:59:59Z",
    revokedAt: null,
  },
  {
    id: "00000000-0000-4000-d000-000000000005",
    grantorOrgId: it,
    granteeOrgId: accountant,
    scope: "full",
    grantedBy: anna,
    expiresAt: null,
    revokedAt: "2026-03-01T09:00:00Z",
  },
];

// CRM (step 2.3): the companies in the accounting firm's and the bank's portfolios.
// Names only; no ЕИК, so no real company's number is used by accident.
export const crmAccounts: ReadonlyArray<{
  id: string;
  ownerOrgId: string;
  name: string;
  city: string;
  stageKey: string;
  managerId: string;
  tags: string[];
  contact: { id: string; fullName: string; email: string; role: string } | null;
}> = [
  {
    id: "00000000-0000-4000-e000-000000000001",
    ownerOrgId: accountant,
    name: "Бързи Пратки Демо ЕООД",
    city: "София",
    stageKey: "collecting",
    managerId: nikolay,
    tags: ["транспорт", "ключов клиент"],
    contact: {
      id: "00000000-0000-4000-e100-000000000001",
      fullName: "Ивана Петрова",
      email: "ivana.petrova@example.com",
      role: "Управител",
    },
  },
  {
    id: "00000000-0000-4000-e000-000000000002",
    ownerOrgId: accountant,
    name: "Пекарна Изгрев Демо ЕООД",
    city: "Пловдив",
    stageKey: "invited",
    managerId: nikolay,
    tags: ["храни"],
    contact: {
      id: "00000000-0000-4000-e100-000000000002",
      fullName: "Мария Иванова",
      email: "maria.ivanova@example.com",
      role: "Собственик",
    },
  },
  {
    id: "00000000-0000-4000-e000-000000000003",
    ownerOrgId: accountant,
    name: "Код и Облак Демо ООД",
    city: "София",
    stageKey: "report_issued",
    managerId: nikolay,
    tags: ["ИТ"],
    contact: null,
  },
  {
    id: "00000000-0000-4000-e000-000000000004",
    ownerOrgId: bank,
    name: "Бързи Пратки Демо ЕООД",
    city: "София",
    stageKey: "in_review",
    managerId: elena,
    tags: ["лизинг"],
    contact: null,
  },
];
