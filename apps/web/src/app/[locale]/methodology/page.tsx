import { METHODOLOGY_VERSION, PILLAR_WEIGHTS, RULES, type Pillar } from "@esg/calc";
import { Leaf } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { LegalFooter } from "@/components/legal-footer";
import { LocaleSwitch } from "@/components/locale-switch";
import { ThemeSwitch } from "@/components/theme-switch";

const PILLARS: readonly Pillar[] = ["E", "S", "G"];

/** Public: how the ESG score and data completeness are calculated. */
export default async function MethodologyPage() {
  const t = await getTranslations("methodology");
  const tScore = await getTranslations("score");
  const tCommon = await getTranslations("common");
  const later = new Set(RULES.filter((r) => !tScore.has(`rules.${r.id}.how`)).map((r) => r.id));

  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex items-center justify-between px-6 py-4">
        <span className="flex items-center gap-2 font-semibold">
          <span className="flex size-7 items-center justify-center rounded-md bg-brand-600 text-on-brand">
            <Leaf aria-hidden="true" className="size-4" />
          </span>
          {tCommon("appName")}
        </span>
        <div className="flex items-center gap-3">
          <ThemeSwitch />
          <LocaleSwitch />
        </div>
      </header>
      <main id="main" className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 pb-16">
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold">{t("title")}</h1>
          <p className="text-sm text-secondary">{t("version", { version: METHODOLOGY_VERSION })}</p>
          <p>{t("intro")}</p>
          <p className="rounded-[var(--radius-card)] border border-border bg-surface-1 p-4 text-sm">
            {t("notRating")}
          </p>
        </div>

        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold">{t("pillarsTitle")}</h2>
          <p>{t("pillarsText")}</p>
          <p>{t("missingText")}</p>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold">{t("rulesTitle")}</h2>
          {PILLARS.map((p) => (
            <div key={p} className="relative overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="pb-2 text-left font-medium">
                  {p} · {tScore(`pillars.${p}`)} (
                  {tScore("pillars.weight", { weight: Math.round(PILLAR_WEIGHTS[p] * 100) })})
                </caption>
                <thead>
                  <tr className="border-b border-border text-left text-secondary">
                    <th scope="col" className="py-2 pr-3 font-medium">
                      {t("rule")}
                    </th>
                    <th scope="col" className="py-2 pr-3 font-medium">
                      {t("basis")}
                    </th>
                    <th scope="col" className="py-2 text-right font-medium">
                      {t("points")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {RULES.filter((r) => r.pillar === p).map((r) => (
                    <tr key={r.id} className="border-b border-border align-top last:border-0">
                      <th scope="row" className="py-2 pr-3 text-left font-medium">
                        {r.id} {tScore(`rules.${r.id}.name`)}
                        {later.has(r.id) ? (
                          <span className="block text-xs font-normal text-secondary">
                            ({t("later")})
                          </span>
                        ) : null}
                      </th>
                      <td className="py-2 pr-3 text-secondary">{tScore(`rules.${r.id}.basis`)}</td>
                      <td className="py-2 text-right tabular-nums">{r.points}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold">{t("bandsTitle")}</h2>
          <p>{t("bandsText")}</p>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold">{t("completenessTitle")}</h2>
          <p>{t("completenessText")}</p>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold">{t("sourcesTitle")}</h2>
          <p>{t("sourcesText")}</p>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold">{t("assumptionsTitle")}</h2>
          <p>{t("assumptionsText")}</p>
        </section>
      </main>
      <LegalFooter />
    </div>
  );
}
