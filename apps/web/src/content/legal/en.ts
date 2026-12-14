// Draft legal texts (English). NOT reviewed by a lawyer yet: see docs/launch/legal-review.md.
// The Bulgarian text is the governing version; this is a translation for convenience. [to check]
// {{PLACEHOLDERS}} are filled from the environment (see lib/legal-core.ts).
import type { LegalPage } from "@/lib/legal-core";

export const LEGAL_EN: Record<LegalPage, string> = {
  terms: `
## 1. Who provides the service
ESG CRM (the "platform") is provided by {{OPERATOR_NAME}}, UIC {{OPERATOR_EIK}}, registered at {{OPERATOR_ADDRESS}} ("we"). Contact: {{CONTACT_EMAIL}}. The Bulgarian version of these terms prevails. [to check]

## 2. What the platform is
The platform helps small and medium-sized companies collect data about their operations (bank transactions, fuel and energy quantities, questionnaire answers), calculate their carbon footprint and prepare an ESG Passport and a report presented in the structure of the voluntary VSME standard.
- The ESG Passport and the report are prepared **from the data your company enters**. We do not inspect this data on site and we do not issue any certificate, label or sustainability mark.
- The ESG score is an internal indicator of completeness and progress under a published method ([Methodology](/en/methodology)). It is not a credit or any other rating.
- Calculations use public emission factors (for example from the European Environment Agency and Bulgaria's National Inventory Report). We show the source and version of every factor.

## 3. Account and company
- To use the platform you create a personal account and accept these terms and the [Privacy notice](/en/legal/privacy).
- A company is created in the platform by its representative or an authorised person. The company's owner in the platform also accepts the [Data processing agreement](/en/legal/dpa) on the company's behalf.
- You are responsible for keeping your password safe and for the actions of the people you invite to your team.

## 4. Subscription, trial and payment
- New companies get a free trial. Prices and plans are shown on the subscription page in the platform.
- We issue invoices under the Bulgarian VAT Act. Card payments are processed by a payment provider (see [Sub-processors](/en/legal/subprocessors)).
- You can cancel at any time; the subscription stays active until the end of the paid period. [to check: consumer withdrawal right does not apply because the service is for businesses only]

## 5. Your data
- The data you enter remains yours. You can download it (CSV, PDF) and delete it.
- We use it only to provide the service. We do not sell it and we do not use it to train AI models.
- Bank transaction descriptions (without account numbers, card numbers or e-mail addresses) may be sent to an AI provider only for automatic categorisation. You can review and change every category.

## 6. Access by our team
A support agent sees company data only if an owner or admin of the company allows access for a limited time (15, 30 or 60 minutes), or in an emergency with the approval of a second member of our team for at most 24 hours. Every such access is logged and the company's owners are notified.

## 7. Prohibited use
Do not enter data you have no right to process, do not try to access other companies' data and do not use the ESG Passport in a misleading way, for example as a sustainability mark or certificate.

## 8. Liability
The platform is a tool. You are responsible for the accuracy of the data you enter and for how you use the results. Our liability for damages is limited to the amount your company paid in the last 12 months, except for intent or gross negligence. [to check]

## 9. Changes and termination
We will tell you at least 30 days in advance about material changes to these terms. If you do not agree, you can stop using the platform. After termination you can download your data for 30 days. [to check]

## 10. Governing law
Bulgarian law applies. Disputes are settled by the competent court in Sofia. [to check]
`,

  privacy: `
## 1. Controller
The controller of the personal data of platform users is {{OPERATOR_NAME}}, UIC {{OPERATOR_EIK}}, {{OPERATOR_ADDRESS}}. Questions about personal data: {{CONTACT_EMAIL}}.

When your company enters data about other people (employees, counterparties in bank transactions, contacts), the company is the controller of that data and we process it on its behalf under the [Data processing agreement](/en/legal/dpa).

## 2. What we process and why
- **Account:** name, e-mail, password (stored only as a hash), preferred language. Basis: contract (Art. 6(1)(b) GDPR).
- **Company and roles:** which company you belong to and your role, invitations. Basis: contract.
- **Invoicing:** invoice and payment details. Basis: legal obligation (Art. 6(1)(c)) under the Bulgarian Accountancy Act and VAT Act.
- **Security and activity log:** who changed what and when, support access. Basis: legitimate interest (Art. 6(1)(f)) in protecting data and tracing changes.
- **E-mails and notifications:** invitations, reminders and notifications according to your settings. Basis: contract.
- **Feedback:** messages you send through the feedback form. Basis: legitimate interest in improving the service.

## 3. Artificial intelligence
For automatic categorisation we send an AI provider only the bank transaction description (with account numbers, card numbers and e-mail addresses masked), the counterparty name, the direction and the amount band. The provider does not use this data to train models and keeps it for a limited time. [to check: provider terms at launch date]

## 4. Recipients
We use sub-processors for hosting, database, e-mail, payments and AI. The list is on the [Sub-processors](/en/legal/subprocessors) page. Some are in the USA; transfers there rely on the EU–US Data Privacy Framework or standard contractual clauses. [to check]

## 5. Retention
- Account: while the account is active; deleted within 30 days after closure. [to check]
- Invoices and accounting documents: 10 years under the Accountancy Act. [to check]
- Activity log and support access log: while the company exists in the platform. [to check]
- Issued ESG Passports: until the company deletes them or closes its account, because recipients check them by code.

## 6. Cookies
We use only necessary cookies: for signing in, the chosen language and the chosen company. We use no advertising or analytics cookies.

## 7. Your rights
You have the right of access, rectification, erasure, restriction, portability and objection (Art. 15–21 GDPR). Write to {{CONTACT_EMAIL}}. You may complain to the Bulgarian Commission for Personal Data Protection (www.cpdp.bg).

## 8. Security
Data is stored in the European Union. Access is separated per company at database level, connections are encrypted, and access by our team is limited and logged.
`,

  dpa: `
## 1. Parties and subject
This agreement is between the company using the platform ("Controller") and {{OPERATOR_NAME}}, UIC {{OPERATOR_EIK}} ("Processor"). It governs the processing of personal data by the Processor on behalf of the Controller under Art. 28 of Regulation (EU) 2016/679 (GDPR). An owner or admin of the company accepts it when creating the company in the platform.

## 2. Description of the processing
- **Purpose:** carbon footprint calculation, ESG questionnaire, ESG Passport and report, action plan and related platform features.
- **Data subjects:** employees and collaborators of the Controller invited to the platform; counterparties named in bank transactions; contact persons entered by the Controller.
- **Data categories:** names, e-mails, roles; counterparty names and payment descriptions; questionnaire data (for example headcount by gender, training), usually aggregated. The platform is not intended for special categories of data under Art. 9 GDPR.
- **Duration:** while the platform is used and up to 30 days after termination. [to check]

## 3. Processor obligations
- Processes data only on the Controller's documented instructions, including through the Controller's actions in the platform.
- People with access to the data are bound by confidentiality.
- Applies technical and organisational measures under Art. 32 GDPR: per-company separation of data at database level (row-level security), encryption in transit, an append-only activity log, support access only with the Controller's permission and for a limited time, emergency access only with a second staff member's approval and a notice to the Controller.
- Assists the Controller with data subject requests and impact assessments.
- Notifies the Controller without undue delay, and no later than 48 hours, after becoming aware of a personal data breach. [to check]
- After termination deletes the data or returns it, at the Controller's choice, unless law requires storage.
- Makes available the information needed to demonstrate compliance and allows audits with reasonable notice. [to check]

## 4. Sub-processors
The Controller gives general authorisation for the sub-processors listed on the [Sub-processors](/en/legal/subprocessors) page. The Processor gives at least 30 days' notice of a new sub-processor; the Controller may object and terminate. The Processor binds each sub-processor to the same data protection obligations.

## 5. Transfers outside the EEA
Where a sub-processor processes data outside the European Economic Area, the transfer relies on an adequacy decision (including the EU–US Data Privacy Framework) or on standard contractual clauses. [to check]

## 6. Liability and governing law
Liability is governed by the [Terms](/en/legal/terms) and Art. 82 GDPR. Bulgarian law applies.
`,

  subprocessors: `
Companies that process personal data so that the platform can work. We will tell you at least 30 days before adding a new sub-processor.

## Hosting and database
- **Supabase Inc.** — database, sign-in and file storage. Data location: EU (Frankfurt). [to check: project region at launch]
- **Vercel Inc.** — web application hosting and scheduled jobs. Processing: EU, with possible access from the USA. [to check]

## E-mail
- **Resend (Plus Five Five, Inc.)** — sending invitations, notifications and reminders. Location: USA / EU. [to check]

## Payments
- **Stripe Payments Europe, Ltd.** — card payments and subscriptions. Location: Ireland, with transfers to the USA. [to check]

## Artificial intelligence
- **Anthropic, PBC** — automatic categorisation of bank transactions (masked descriptions). Location: USA. Data is not used to train models. [to check]
`,
};
