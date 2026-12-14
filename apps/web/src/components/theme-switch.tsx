"use client";

import { ThemeToggle } from "@esg/ui";
import { useTranslations } from "next-intl";

export function ThemeSwitch() {
  const t = useTranslations("app.theme");
  return (
    <ThemeToggle
      labels={{ group: t("label"), light: t("light"), dark: t("dark"), system: t("system") }}
    />
  );
}
