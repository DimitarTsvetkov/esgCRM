import type { Meta, StoryObj } from "@storybook/react-vite";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "../components/button";
import { t } from "./messages";

const meta = { title: "Components/Button", component: Button } satisfies Meta<typeof Button>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Variants: Story = {
  render: (_, { globals }) => (
    <div className="flex flex-wrap gap-3">
      <Button>{t(globals.locale, "team.invite.submit")}</Button>
      <Button variant="secondary">{t(globals.locale, "common.cancel")}</Button>
      <Button variant="ghost">{t(globals.locale, "app.newOrganization")}</Button>
      <Button variant="danger">
        <Trash2 aria-hidden="true" />
        {t(globals.locale, "team.remove")}
      </Button>
    </div>
  ),
};

export const SizesAndStates: Story = {
  render: (_, { globals }) => (
    <div className="flex flex-wrap items-center gap-3">
      <Button size="sm">{t(globals.locale, "common.save")}</Button>
      <Button>{t(globals.locale, "common.save")}</Button>
      <Button size="icon" aria-label={t(globals.locale, "app.newOrganization")}>
        <Plus aria-hidden="true" />
      </Button>
      <Button loading>{t(globals.locale, "common.loading")}</Button>
      <Button disabled>{t(globals.locale, "common.save")}</Button>
    </div>
  ),
};
