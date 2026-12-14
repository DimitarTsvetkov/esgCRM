import { getTranslations } from "next-intl/server";

export default async function NotFound() {
  const t = await getTranslations("invite.status");
  return <main className="p-12 text-center">{t("notFound")}</main>;
}
