# 11: EU & Bulgarian legal baseline (status 12 December 2026)

The platform's trust rests on EU law, not on our own claims. This page lists the rules that apply,
what each means for the product, and where the plan or the code had to change. It replaces the
**[verify]** notes in 01 for these topics. Re-check it every quarter and before launch, with a
Bulgarian lawyer for the wording rules (section 3).

## 1. What applies, at a glance

| Instrument | Status | What it means for us |
|---|---|---|
| **Voluntary Standard (VS)**, Commission Delegated Regulation (EU) 2026/1560 | Adopted 3 Jul 2026, OJ 21 Sep 2026, in force 24 Sep 2026. Annex I = the standard (Basic + Comprehensive modules, based on EFRAG's VSME). Annex II = the value-chain cap datapoints. | **Our report backbone.** It is now law, not a recommendation, and is open to any undertaking with up to 1,000 employees. No assurance is required. |
| **Value-chain cap** (CSRD as amended by Omnibus I + VS Annex II) | Applies to financial years from 1 Jan 2027. | A CSRD reporter may not require more than Annex II from suppliers with ≤ 1,000 employees for its own reporting. It does **not** cover bank questionnaires, tender criteria or other legal duties. |
| **CSRD after Omnibus I**, Directive (EU) 2026/470 | OJ 26 Feb 2026, in force 18 Mar 2026. Scope: > 1,000 employees **and** > €450M turnover. First reports for FY 2027 (published 2028). Transposition by 19 Mar 2027. Limited assurance only; EU assurance standard due by 1 Jul 2027. | Our SME users are out of scope; our buyers and the largest banks' clients are in. Taxonomy Art. 8 reporting only for CSRD companies. |
| **Revised ESRS**, Delegated Regulation (EU) 2026/1563 | OJ 21 Sep 2026, in force 10 Nov 2026, mandatory for FY from 1 Jan 2027 (choice of old/revised for FY 2026). Over 60% fewer mandatory datapoints. | Buyers report under ESRS. Our supplier exports should map VS datapoints to ESRS E1 (Scope 3 inputs) in Phase 4. |
| **Empowering Consumers for the Green Transition**, Directive (EU) 2024/825 (amends the UCPD) | Applies from 27 Sep 2026. Bulgaria transposed it in the Consumer Protection Act (Закон за защита на потребителите), adopted 10 Sep 2026, State Gazette No. 87/2026. | Bans in consumer-facing communication: a **sustainability label** not based on a third-party certification scheme or set by a public authority; **generic environmental claims** ("green", "eco-friendly") without recognised excellent performance; product neutrality claims based on offsets. Future-performance claims need a plan and independent verification. |
| **Green Claims Directive** (proposal) | The Commission moved to withdraw it in 2025. | No EU pre-approval regime for claims. The 2024/825 rules above are what applies. |
| **EU Taxonomy** | SMEs have no obligation. | Keep as an optional later module (green loans). |
| **EBA Guidelines on the management of ESG risks** | Apply to large banks from 11 Jan 2026, to small and non-complex banks from 11 Jan 2027. | Banks must collect ESG data from borrowers, including SMEs. This drives the bank module, and the value-chain cap does not limit it. |
| **Bulgarian CSRD law** (Закон за счетоводството) | Original CSRD transposed August 2024; first reporting year postponed one year in early 2026; Omnibus I not yet transposed (deadline 19 Mar 2027). | Watch for the Omnibus amendment to the Accountancy Act in 2027. |

## 2. Voluntary Standard: what changes in our plan

- **Rename internally from VSME to VS.** The catalogue file becomes `packages/esg-catalogue/vs-2026.yaml`, built from Annex I, with an `annexII` flag per datapoint (inside the value-chain cap) and a `small` flag (voluntary for ≤ 10 employees).
- **B3 Energy and GHG:** required are total energy in MWh (renewable / non-renewable split where available), absolute gross **Scope 1** and **location-based Scope 2** in tCO₂e, GHG Protocol Corporate Standard. Market-based Scope 2 is supplementary only and never replaces location-based. Offsets are never deducted. GHG intensity per turnover is **no longer required** in the old form: keep it as an optional KPI, not a VS datapoint. Undertakings with ≤ 10 employees may treat these as voluntary.
- **Other changes vs VSME 2024:** employee turnover moved from B8 to C5; B8 is employees by contract, gender and country; gender pay gap (B10) only where already required by law; training as average hours without gender split; B5 biodiversity as an if-applicable list of sites; C8 focuses on prohibited weapons, tobacco, fossil fuels and specified chemicals. **[verify each code against Annex I text on EUR-Lex before step 2.1]**
- **Data requests (2.4):** label each requested datapoint as *inside the cap* or *beyond the cap*, so an SME can see what a CSRD customer may require and what it may decline. Do not tell SMEs they may decline bank questions: the cap does not cover banks.

## 3. Consumer law: wording and the "Green Passport"

Our output is a company-level ESG data report. Under Directive 2024/825 a company-level claim used in consumer marketing is covered, and a mark or seal that promotes a business by environmental characteristics is a **sustainability label**.

Required changes:

1. **No seal, badge or trust mark** that an SME can put on its website, products or shop as a label, unless we later run a real certification scheme with an independent, accredited third party monitoring it (ISO/IEC 17065-type). The public verify page shows that a report exists and is unchanged; it must not look like a label.
2. **Product name without generic green words.** "Green Passport" invites "green" claims in consumer marketing. Recommended: "ESG Passport" / „ESG паспорт" (decision for Dimitar).
3. **Terms of use** forbid presenting the report as a certificate or label to consumers, and give a short safe-wording guide.
4. **"Assured" only** when a named independent assurer (auditor) signed a limited-assurance statement in the system. Even then it is an assurance statement, not a label.
5. **Targets and action plans** (2.7) are shown as plans. A consumer-facing "we will be net zero by…" claim needs a public plan and regular independent verification, so the PDF must not phrase targets as claims.
6. Glossary forbidden list extended (`packages/i18n/glossary.yaml`): "ESG certificate", "eco-friendly", "environmentally friendly", "climate friendly", "green company" and BG equivalents.

## 4. What is already in line

- Calculations: location-based Scope 2 is the primary figure and market-based is kept apart and never added (`packages/calc`); no offsets; GHG Protocol method; every factor traced to an official EU/BG source.
- Claim rules in CLAUDE.md rule 7 and the glossary check.
- Tenant isolation and audit-friendly data model (RLS).

## Sources

- Directive (EU) 2026/470 (Omnibus I): Covington summary, Feb 2026, https://www.cov.com/en/news-and-insights/insights/2026/02/eu-csddd-csrd-omnibus-published-in-official-journal-transposition-delegated-acts-and-guidelines-are-next
- Commission press release, revised ESRS and voluntary standard, 3 Jul 2026: https://finance.ec.europa.eu/news/commission-adopts-revised-sustainability-reporting-standards-reduce-administrative-burdens-eu-2026-07-03_en
- Delegated Regulation (EU) 2026/1560: https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=OJ%3AL_202601560 ; summaries: https://esgdo.com/news/vsme-voluntary-standard-published-official-journal , https://csr-tools.com/en/blog-en/final-esrs-and-vs-standard-2026/ , https://reporting.academy/en/knowledge-hub/disclosure-guides/eu-voluntary/eu-voluntary-preparing-the-report/eu-voluntary-standard-2026-vs-vsme/
- Commission Q&A on Directive (EU) 2024/825: https://commission.europa.eu/document/download/3c257883-bb2a-4dd9-a6dc-501d587bb34f_en?filename=faq-empowerting-consumers-gtd.pdf
- Bulgarian transposition of 2024/825: https://www.unitmode.com/ecgt-transposition-tracker
- Bulgaria after Omnibus (DPC, 19 Oct 2026): https://www.dpc.bg/bg-insights/esg-in-bulgaria-after-the-omnibus-a-lighter-reporting-landscape
- EBA Guidelines on ESG risks: https://www.eba.europa.eu/publications-and-media/press-releases/eba-publishes-its-final-guidelines-management-esg-risks
