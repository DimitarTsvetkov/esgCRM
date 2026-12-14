# 01: ESG domain primer (for the team and for Claude)

> **Update 12 Dec 2026:** the legal status below has moved on. VSME is now the EU Voluntary Standard (Delegated Regulation (EU) 2026/1560) and several **[verify]** notes are resolved. See [11: EU & Bulgarian legal baseline](11-eu-legal-baseline.md), which takes precedence.

> Status: written December 2026. Anything marked **[verify]** must be checked against the official source (EUR-Lex, EFRAG, the European Commission, GHG Protocol, the Bulgarian Ministry of Finance) before it ships in product copy or logic.

## 1. ESG in one paragraph

**ESG** stands for Environmental, Social and Governance: the non-financial performance of a company. In the EU, ESG reporting is shaped by:

- **CSRD**, the directive on sustainability reporting
- **ESRS**, the detailed reporting standards for large companies
- **VSME**, the voluntary standard for SMEs
- **the EU Taxonomy**, which classifies green economic activities
- **SFDR**, sustainability disclosure for the financial sector, which drives banks' data needs

Carbon accounting follows the **GHG Protocol**.

## 2. The regulatory picture for an SME

| Instrument | Applies to | What it means for our users |
|---|---|---|
| **CSRD** (Dir. 2022/2464), amended by **Omnibus I** (2026) | After Omnibus: very large companies only, roughly > 1,000 employees and > €450M turnover **[verify final thresholds and dates]** | SMEs are *not* obliged directly, but they get data requests from obliged customers and banks |
| **Value-chain cap** (part of Omnibus) | Protects companies below the threshold | Obliged companies should not ask small suppliers for more than the VSME standard covers **[verify]**. **This makes VSME the format SMEs are asked for**, which is our core positioning. |
| **VSME** (EFRAG voluntary standard for SMEs, endorsed by a Commission Recommendation in 2025) **[verify]** | Any non-listed SME, voluntarily | Our report structure: a Basic Module plus an optional Comprehensive Module |
| **ESRS** | CSRD-obliged companies | Out of scope for our MVP. Large-company tools (e.g. esg-platform.com) cover it. |
| **EU Taxonomy** | Obliged companies; banks for the Green Asset Ratio | Later module: screening of eligible activities, mainly for green loans |
| **SFDR / EBA Pillar 3** | Banks and investors | The reason banks ask borrowers for ESG data and emissions |
| **EUDR** (deforestation regulation) | Operators and traders of cattle, cocoa, coffee, oil palm, rubber, soya and wood | Niche optional module (geolocation and due diligence). Application dates have been postponed and simplified more than once **[verify current dates]**. |
| **Green-claims / consumer rules** (Dir. 2024/825, the "ECGT") | Environmental claims to consumers | Shapes how we name our output: no "certified green" without a certification scheme |
| **Bulgarian transposition** | BG companies | CSRD is transposed through the Accountancy Act („Закон за счетоводството") **[verify current article references]** |

**Euro note:** Bulgaria adopted the euro on 1 January 2026. Reports use EUR. Statements and ledgers from before 2026 in BGN are converted at the fixed rate **1.95583 BGN = 1 EUR**.

## 3. The VSME standard: our report backbone

VSME has two modules. The SME declares which one it uses.

### Basic Module (B): the MVP target (Phase 2)

| Code | Disclosure | Data we collect | Source in our platform |
|---|---|---|---|
| B1 | Basis for preparation | Module chosen, entity, period, sites, NACE, size, turnover, employees, certifications | Onboarding profile |
| B2 | Practices, policies and future initiatives for the transition to a sustainable economy | Yes/no + description per topic (climate, pollution, water, biodiversity, circularity, own workforce, value-chain workers, communities, consumers, business conduct) | Questionnaire |
| B3 | Energy and greenhouse gas emissions | Total energy (MWh) split renewable/non-renewable; Scope 1, Scope 2 (location-based), GHG intensity per turnover; Scope 3 encouraged | **Calc engine** |
| B4 | Pollution of air, water and soil | Pollutants, if already reported under law | Questionnaire |
| B5 | Biodiversity | Sites in or near biodiversity-sensitive areas; land use | Questionnaire (later: map lookup) |
| B6 | Water | Water withdrawal; consumption at sites in water-stress areas | Utility bills / questionnaire |
| B7 | Resource use, circular economy and waste | Circular-economy principles; total waste, hazardous/non-hazardous, recycled | Questionnaire / waste contractor data |
| B8 | Workforce: general characteristics | Employees by contract type, gender, country; turnover rate | HR input / payroll export |
| B9 | Workforce: health and safety | Recordable work accidents, rate, fatalities | HR input |
| B10 | Workforce: remuneration, collective bargaining and training | Minimum wage compliance, gender pay gap, collective-agreement coverage, average training hours | HR input |
| B11 | Convictions and fines for corruption and bribery | Count and amount | Questionnaire |

### Comprehensive Module (C): Phase 4

| Code | Disclosure |
|---|---|
| C1 | Strategy: business model and sustainability initiatives |
| C2 | Description of practices, policies and future initiatives |
| C3 | GHG reduction targets and climate transition |
| C4 | Climate risks |
| C5 | Additional (general) workforce characteristics |
| C6 | Additional own-workforce information: human rights policies and processes |
| C7 | Severe negative human rights incidents |
| C8 | Revenues from certain sectors and exclusion from EU reference benchmarks |
| C9 | Gender diversity ratio in the governance body |

> **[verify]** the final datapoint list and numbering against the latest EFRAG VSME publication. Store the catalogue in `packages/esg-catalogue/vsme.v1.yaml` so updates are config changes, not code changes.

## 4. GHG Protocol essentials

| Scope | Definition | Typical SME sources | How we get data |
|---|---|---|---|
| **Scope 1** | Direct emissions from owned or controlled sources | Company vehicles (diesel, petrol, LPG), gas or oil boilers, generators, refrigerant leaks | Fuel transactions (spend → litres via average price), fuel cards, manual litres, gas bills (m³/kWh) |
| **Scope 2** | Purchased electricity, heat and steam | Electricity, district heating (e.g. „Топлофикация") | Bills in kWh (preferred) or spend → kWh via tariff |
| **Scope 3** | All other indirect emissions in the value chain (15 categories) | Cat 1 purchased goods and services, Cat 2 capital goods, Cat 4 upstream transport, Cat 5 waste, Cat 6 business travel, Cat 7 employee commuting | Spend-based from transactions; activity-based where known |

**Scope 2 methods:**

- **Location-based**: uses the national grid average factor (Bulgaria). Required by VSME B3.
- **Market-based**: uses supplier-specific factors or guarantees of origin, otherwise the residual mix (AIB). Show it as an optional second figure.

### Calculation methods (data-quality ladder, best to worst)

1. **Supplier-specific**: the supplier provides its own product footprint.
2. **Activity-based**: physical quantity × emission factor (e.g. 1,200 L diesel × kg CO₂e/L).
3. **Hybrid**: spend converted to quantity via an average price, then × activity factor.
4. **Spend-based**: € spent × EEIO factor (kg CO₂e/€) for the sector.

Every line stores its method. The dashboard shows a **data-quality mix** (the share of emissions by method) so users can see how to improve.

### Emission factor sources

| Source | Use | Licence notes |
|---|---|---|
| **UK DESNZ (formerly DEFRA) GHG conversion factors** (annual) | Fuels, vehicles, travel, waste, materials | Open Government Licence: attribution needed |
| **EEA / national grid intensity for Bulgaria** | Scope 2 location-based | Public. Pick one source, use it consistently and document it. **[verify latest year]** |
| **AIB European Residual Mix** | Scope 2 market-based | Public, annual |
| **EXIOBASE** (multi-regional EEIO) | Spend-based Scope 3 by sector and country | Open licence (check terms). Needs price-year/inflation adjustment. |
| **Climatiq API** (optional, commercial) | Aggregated, maintained factor database with an API | Paid. Speeds up coverage; keep our own fallback. |
| **IPCC AR6 GWP100** | CO₂, CH₄, N₂O and refrigerant conversion to CO₂e | Public |

## 5. What banks and buyers actually ask SMEs (the minimum)

1. Scope 1 + 2 emissions (tCO₂e) and intensity (per €M revenue, per employee)
2. Energy use and renewable share
3. Headcount, gender split, accidents
4. Existence of policies: environmental, H&S, anti-corruption, code of conduct
5. Certifications: ISO 14001, ISO 45001, ISO 9001, ISO 50001; EcoVadis rating if any
6. Reduction targets and actions
7. Fines or convictions

→ This is our **MVP data minimum**, and the free "ESG check" funnel asks a light version of it.

## 6. ESG score: the principles (detail in the `esg-scoring` skill)

- It's transparent and explainable. Every point can be traced to an answer or a metric.
- It's relative to the sector (NACE) and size band where benchmarks exist.
- It's kept separate from **data completeness**. A company with little data shouldn't score "bad"; it should score "incomplete".
- It's never presented as a rating-agency rating or a credit score.

## 7. Positioning vs the reference tools (ideas only, nothing copied)

| Reference | Idea we take | How we differ |
|---|---|---|
| esg-platform.com | Step-by-step reporting flow, every value linked to evidence, owners and approvals, multi-client view for consultants | We're SME-first and VSME-only at the start, with automated input from bank data, self-service pricing and a Bulgarian-first UX |
| Coolset | Supplier data requests, automatic validation with an explanation of why a check failed, versioned history, ERP/CSV and AI-assistant connectivity | Lighter and cheaper. Focused on SME reporting *to* banks and buyers rather than enterprise supply-chain compliance. |
| Erway Check (EUDR) | Credit-based pay-per-use, a PDF with a public verification code, risk bands, an evidence image per result | We use the verification-code concept for the ESG Passport. EUDR is an optional add-on. |
| Consejo / Balkan Services (consultancies) | Double materiality, ISO-based evidence, local-language education | We automate what they do by hand. Consultancies become partners (partner portal), not competitors. |
