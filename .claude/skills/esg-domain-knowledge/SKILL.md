---
name: esg-domain-knowledge
description: ESG, VSME, CSRD/Omnibus, GHG Protocol and EU Taxonomy domain rules for the ESG CRM. Use whenever a task touches VSME datapoints (B1–B11, C1–C9), questionnaire content, ESG terminology, regulatory statements, report wording, or what SMEs are asked for by banks and buyers.
---

# ESG domain knowledge

Background: `docs/plan/01-esg-domain-primer.md`. Datapoint catalogue: `references/vsme-catalogue.md`.

## Rules

1. **VSME is the backbone.** Every questionnaire field maps to a VSME datapoint code (e.g. `B3.scope1_tco2e`). Bank- or buyer-specific questions are *extensions* mapped to a VSME code where possible, or else marked `ext.*`.
2. **The catalogue is config.** Datapoints live in `packages/esg-catalogue/vsme.v{n}.yaml` with `code, module, type, unit, required, label_bg, label_en, help_bg, help_en, source(calc|profile|manual)`. Never hard-code datapoints in components.
3. **Never invent regulation.** If a requirement, threshold or date is uncertain, write `// [verify]: <what and where>` and add it to `docs/specs/open-questions.md`. Don't present it as fact in the UI.
4. **Keep scope boundaries clear.** Scope 1 = direct fuel combustion and refrigerants. Scope 2 = purchased electricity and heat. Scope 3 = everything else in the value chain (15 categories). VSME Basic requires Scope 1 + 2 (location-based) and encourages Scope 3.
5. **"Not applicable" is not "missing".** It needs a reason and counts as complete.
6. **Wording:** follow the claim table in `docs/plan/08-security-compliance-quality.md` §4. "ESG Passport" is a self-declared report, not a certificate.
7. **Euro:** report in EUR. Convert pre-2026 BGN at 1.95583.
8. **Show the materiality hint.** For VSME, show which topics are typically relevant for the company's NACE sector, as guidance only, not as a formal double-materiality assessment.

## Checklist for an ESG-related feature

- [ ] Every field mapped to a catalogue code
- [ ] Units explicit and consistent with the calc engine
- [ ] Help text in BG and EN, written in plain language
- [ ] `[verify]` markers for any uncertain regulation
- [ ] Claim wording checked
- [ ] Datapoint source defined (calc / profile / manual) so prefill works
