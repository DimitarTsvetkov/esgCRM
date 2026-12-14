---
name: ui-design-system
description: Visual design system and UI component conventions for the ESG CRM (Tailwind, shadcn/ui, tokens, layout, forms, tables, empty states, accessibility). Use when creating or styling any page, component, form, table, modal, navigation or layout.
---

# UI design system

Source of truth: `docs/plan/05-design-system-dashboards.md`.

## Rules

1. **Tokens only.** Use CSS variables via Tailwind theme (`bg-surface-1`, `text-secondary`, `bg-brand-600`). No raw hex in components except in `packages/ui/tokens.css`.
2. **Use shadcn/ui primitives** from `packages/ui`. Don't add another component library. Extend through variants (`cva`).
3. **Layout:** app shell (top bar + collapsible sidebar), a page header (title, description, primary action on the right), content in cards on a 12-column grid, gaps of 16–24px.
4. **Typography:** Inter. Page title 24/32 semibold; section 18/28; body 14/20; figures use `tabular-nums`. KPI hero numbers are 32–40px.
5. **Forms:** React Hook Form + Zod.
   - Labels above inputs, help text below, the error message in the user's locale.
   - Show the unit as an input suffix (`kWh`, `L`, `€`).
   - Autosave with a "Saved ✓" indicator in questionnaires.
6. **Tables:** TanStack Table.
   - Sticky header, server pagination, column visibility, density toggle, row selection with a bulk-action bar.
   - Numbers right-aligned.
7. **Empty states:** an illustration or icon, one sentence of explanation, and one primary action. Never leave a blank card.
8. **Feedback:** use toasts (sonner) for async results. Inline errors for forms. Skeletons that match the final layout.
9. **Bilingual layouts:** no fixed widths on buttons or tabs. Test with BG strings (longest). Truncate only secondary text, with a tooltip.
10. **Accessibility (WCAG 2.2 AA):**
    - Visible focus ring
    - All interactive elements reachable by keyboard
    - `aria-label` on icon buttons
    - 4.5:1 text contrast
    - No meaning carried by colour alone
    - `lang` attribute set per locale
11. **Dark mode:** every component works in both themes. Charts use their own dark palette (see `esg-dashboard-charts`).
12. **Brand green is for actions and navigation**, not for data series.

## Component inventory (packages/ui)

AppShell, OrgSwitcher, LocaleSwitch, PeriodPicker, SitePicker, PageHeader, Card, KpiTile, StatDelta, ConfidencePill, StatusBadge (with icon), ScoreBand, ProgressRing, SectionChecklist, DataTable, BulkActionBar, FileDropzone, ImportCard, CategoryCombobox, NaceCombobox, EvidencePanel, CommentThread, KanbanBoard, Timeline, EmptyState, ConfirmDialog, ShareLinkDialog.

Each component needs a Storybook story (light/dark × BG/EN) before it's used in a page.
