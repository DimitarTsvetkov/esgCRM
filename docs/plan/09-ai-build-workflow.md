# 09: AI-assisted build workflow (skills + agents)

## 1. How the pieces fit

| Piece | What it is | Where |
|---|---|---|
| **CLAUDE.md** | Rules loaded into every Claude Code session | `/CLAUDE.md` |
| **Skills** | Packaged knowledge and conventions that Claude loads *on demand* when a task matches the skill's description | `.claude/skills/<name>/SKILL.md` (+ `references/`) |
| **Agents (sub-agents)** | Specialised workers with their own prompt, tool permissions and fresh context, called for focused jobs (spec, build, review) | `.claude/agents/<name>.md` |
| **Plan docs** | The source of truth for *what* to build | `docs/plan/*.md` |
| **Specs** | Per-feature technical specs written before coding | `docs/specs/<module>-<feature>.md` |

### Best practices we follow

- **Skills are short and specific.** `SKILL.md` holds the rules and the checklist. Long material goes in `references/` and is loaded only when needed (progressive disclosure). The `description` frontmatter says *when* to use the skill, which is what triggers loading.
- **Agents have one job each and least privilege.** Reviewers are **read-only** (Read, Grep, Glob, plus test commands). Builders get edit rights. Each agent ends with a clear output format.
- **Plan → build → verify.** No feature goes from idea straight to code.
- **Humans approve domain decisions.** Agents flag regulatory uncertainty and never invent factors or rules.

## 2. Feature loop (repeat for every roadmap step)

```
1. SPEC     product-architect   → docs/specs/<feature>.md (scope, data, API, UI, tests, open questions)
2. DOMAIN   esg-domain-expert   → reviews spec for ESG correctness & claim wording
3. BUILD    backend-engineer / frontend-engineer / dataviz-designer (skills auto-load)
4. TEST     qa-engineer         → unit/integration/E2E/a11y tests; runs them
5. REVIEW   emissions-auditor (calc) · i18n-reviewer (UI text) · security-reviewer (data/auth)
6. FIX      builder addresses findings → re-run reviewers until clean
7. MERGE    you review the PR, then merge; update roadmap checkbox
```

**Example prompts:**

- *"Use the product-architect agent to write the spec for Phase 1 step 1.2 (bank CSV ingestion)."*
- *"Implement docs/specs/ingest-bank-csv.md. Run the qa-engineer agent after."*
- *"Run the emissions-auditor, i18n-reviewer and security-reviewer agents on the current diff."*

## 3. Skill ↔ module map

| Module | Skills loaded |
|---|---|
| Onboarding, CRM, roles, requests | `crm-module-patterns`, `i18n-bg-en`, `ui-design-system` |
| Ingestion | `data-ingestion`, `testing-quality` |
| Categorisation | `transaction-categorization`, `esg-domain-knowledge` |
| Calc engine & factors | `emissions-calculation`, `esg-domain-knowledge`, `testing-quality` |
| Score & completeness | `esg-scoring`, `esg-domain-knowledge` |
| Dashboard & charts | `esg-dashboard-charts`, `ui-design-system`, `i18n-bg-en` |
| Questionnaire (VSME) | `esg-domain-knowledge`, `ui-design-system`, `i18n-bg-en` |
| Reports & verify | `report-certificate-pdf`, `esg-dashboard-charts`, `i18n-bg-en` |

## 4. Additional skills worth adding later

- `open-banking-integration`: consent flows and the provider abstraction (Phase 3)
- `stripe-billing`: plans, webhooks, entitlements
- `eudr-geodata`: GeoJSON validation, plot risk (Phase 4)
- `bank-portfolio-analytics`: financed emissions (PCAF method) (Phase 4)

## 5. Useful built-in Claude Code features

- **`/code-review`**: correctness review of the current diff before you merge
- **`/security-review`**: a security pass on pending changes
- **dataviz skill**: palette validation and chart rules (already referenced by `esg-dashboard-charts`)
- **Hooks** (`settings.json`): e.g. run `pnpm typecheck && pnpm i18n:check` after edits. Set them up with the `update-config` skill.
- **Plan mode**: for large refactors

## 6. AI features inside the product (summary)

See `03-architecture-tech-stack.md` §5 and the `transaction-categorization` skill. Golden rule: **the AI classifies and drafts; the engine calculates; the human approves.**
