import { defineRouting } from "next-intl/routing";
import { DEFAULT_LOCALE, LOCALES } from "@esg/i18n";

// Every page lives under /bg/... or /en/...; Bulgarian is the default.
export const routing = defineRouting({
  locales: LOCALES,
  defaultLocale: DEFAULT_LOCALE,
  // Bulgarian unless the user picked English (saved in a cookie); the browser language is ignored.
  localeDetection: false,
  localeCookie: { name: "esg_locale", maxAge: 60 * 60 * 24 * 365 },
});
