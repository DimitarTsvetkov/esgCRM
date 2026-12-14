import type { Locale } from "@esg/i18n";
import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  ChartCard,
  QualityMix,
  ScopeDonut,
  StackedMonthly,
  TargetPathway,
  TopCategories,
} from "../charts";
import { KpiTile } from "../components/kpi-tile";
import { t } from "./messages";

// Example figures only (kg CO₂e), shaped like a small logistics company.
const MONTHS = [
  [1450, 210, 980],
  [1320, 190, 1010],
  [1500, 170, 1200],
  [1410, 150, 900],
  [1600, 120, 950],
  [1550, 110, 1100],
  [1700, 140, 1300],
  [1650, 150, 1250],
  [1480, 130, 990],
  [1520, 160, 1020],
  [1390, 190, 980],
  [1600, 230, 1400],
] as const;

const meta = { title: "Charts/Dashboard" } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  render: (_, { globals }) => {
    const l = globals.locale as Locale;
    const scope = (n: 1 | 2 | 3) => t(l, "dashboard.charts.scope").replace("{scope}", String(n));
    const scopeLabels = { 1: scope(1), 2: scope(2), 3: scope(3) };
    const labels = {
      showTable: t(l, "dashboard.charts.showTable"),
      showChart: t(l, "dashboard.charts.showChart"),
      download: t(l, "dashboard.charts.download"),
      methodology: t(l, "dashboard.charts.methodology"),
      table: t(l, "dashboard.charts.table"),
    };
    const months = MONTHS.map(([s1, s2, s3], i) => ({
      label: new Intl.DateTimeFormat(l === "bg" ? "bg-BG" : "en-GB", { month: "long" })
        .format(new Date(2025, i, 1))
        .slice(0, 3),
      s1,
      s2,
      s3,
    }));
    const table = { columns: ["A", "B"], rows: [["x", "1"]] };
    return (
      <div className="grid max-w-5xl gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <KpiTile
            label={t(l, "dashboard.kpi.total")}
            value="37,7 t CO₂e"
            delta={{ ratio: -0.12, text: "−12% vs 2024" }}
          />
          <KpiTile
            label={t(l, "dashboard.kpi.scope2")}
            accent="var(--data-2)"
            value="1,9 t CO₂e"
            delta={{ ratio: 0.08, text: "+8% vs 2024" }}
          />
        </div>
        <ChartCard title="Scope" description="" table={table} fileName="s" labels={labels}>
          <ScopeDonut
            locale={l}
            totalLabel={t(l, "dashboard.charts.total")}
            slices={[
              { scope: 1, label: scope(1), kg: 18170 },
              { scope: 2, label: scope(2), kg: 1950 },
              { scope: 3, label: scope(3), kg: 13080 },
            ]}
          />
        </ChartCard>
        <ChartCard title="Months" description="" table={table} fileName="m" labels={labels}>
          <StackedMonthly months={months} scopeLabels={scopeLabels} locale={l} />
        </ChartCard>
        <ChartCard title="Categories" description="" table={table} fileName="c" labels={labels}>
          <TopCategories
            locale={l}
            scopeLabels={scopeLabels}
            bars={[
              { label: "Diesel", scope: 1, kg: 16900 },
              { label: "Road freight", scope: 3, kg: 6200 },
              { label: "Rent", scope: 3, kg: 2900 },
              { label: "Electricity", scope: 2, kg: 1950 },
              { label: "Other (4)", scope: null, kg: 1200 },
            ]}
          />
        </ChartCard>
        <ChartCard title="Quality" description="" table={table} fileName="q" labels={labels}>
          <QualityMix
            locale={l}
            parts={[
              { key: "activity", label: t(l, "dashboard.charts.quality.activity"), kg: 20120 },
              { key: "spend", label: t(l, "dashboard.charts.quality.spend"), kg: 13080 },
            ]}
          />
        </ChartCard>
        <ChartCard title="Target" description="" table={table} fileName="p" labels={labels}>
          <TargetPathway
            locale={l}
            labels={{ actual: "Actual", target: "Target" }}
            points={[2024, 2025, 2026, 2027, 2028, 2029, 2030].map((year, i) => ({
              year,
              actual: i === 0 ? 20120 : i === 1 ? 19400 : null,
              target: 20120 - (20120 * 0.252 * i) / 6,
            }))}
          />
        </ChartCard>
      </div>
    );
  },
};
