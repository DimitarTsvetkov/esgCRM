import type { Meta, StoryObj } from "@storybook/react-vite";
import { Upload, Users } from "lucide-react";
import { Badge, StatusBadge } from "../components/badge";
import { Button } from "../components/button";
import { Card, CardBody, CardHeader } from "../components/card";
import { EmptyState } from "../components/empty-state";
import { PageHeader } from "../components/page-header";
import { t } from "./messages";

const meta = { title: "Components/Display" } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Header: Story = {
  render: (_, { globals }) => (
    <PageHeader
      title={t(globals.locale, "team.title")}
      description={t(globals.locale, "team.subtitle", { organization: "Бързи Пратки Демо ЕООД" })}
      action={<Button>{t(globals.locale, "team.invite.submit")}</Button>}
    />
  ),
};

export const CardWithContent: Story = {
  render: (_, { globals }) => (
    <Card className="max-w-xl">
      <CardHeader
        title={t(globals.locale, "team.members")}
        description={t(globals.locale, "team.roleHelp.admin")}
      />
      <CardBody className="flex flex-wrap gap-2">
        <Badge>{t(globals.locale, "roles.owner")}</Badge>
        <Badge>{t(globals.locale, "roles.viewer")}</Badge>
      </CardBody>
    </Card>
  ),
};

export const Statuses: Story = {
  render: () => (
    <div className="flex flex-wrap gap-2">
      <StatusBadge status="good">Valid / Валиден</StatusBadge>
      <StatusBadge status="warning">Expiring / Изтича</StatusBadge>
      <StatusBadge status="serious">Incomplete / Непълен</StatusBadge>
      <StatusBadge status="critical">Revoked / Анулиран</StatusBadge>
      <StatusBadge status="neutral">Draft / Чернова</StatusBadge>
    </div>
  ),
};

export const Empty: Story = {
  render: (_, { globals }) => (
    <EmptyState
      icon={Upload}
      title={t(globals.locale, "dashboard.empty.title")}
      description={t(globals.locale, "dashboard.empty.description")}
      action={<Button>{t(globals.locale, "dashboard.empty.action")}</Button>}
    />
  ),
};

export const EmptyTeam: Story = {
  render: (_, { globals }) => (
    <EmptyState icon={Users} title={t(globals.locale, "team.pending.none")} />
  ),
};
