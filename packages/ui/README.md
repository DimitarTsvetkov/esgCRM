# @esg/ui

The design system: tokens, components and the app shell. Source of truth for the look is
`docs/plan/05-design-system-dashboards.md`.

- `src/tokens.css`: every colour, radius and font, for light and dark. The only file with raw colours.
- `src/tokens.test.ts`: checks WCAG AA contrast for every text/background pair in both themes.
- `src/components/`: Button, Field/Input/Select, Card, Badge/StatusBadge, Alert, PageHeader,
  EmptyState, ThemeToggle, AppShell.
- `src/stories/`: Storybook stories using the real BG/EN messages.

```
pnpm storybook         # http://localhost:6006, with Language and Theme switches in the toolbar
pnpm build-storybook   # static build, also run in CI
```

Every new component needs a story, and must pass the Accessibility panel in light, dark, BG and EN.
Brand green is for actions and navigation. Data series use `--data-1`…`--data-8` in fixed order
(Scope 1 blue, Scope 2 orange, Scope 3 aqua). Status colours are only for status, always with an icon.
