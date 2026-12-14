import type { Meta, StoryObj } from "@storybook/react-vite";
import { LayoutDashboard, Users } from "lucide-react";
import { AppShell } from "../components/app-shell";
import { Card, CardBody } from "../components/card";
import { PageHeader } from "../components/page-header";
import { ThemeToggle } from "../components/theme-toggle";
import { t } from "./messages";

const meta = { title: "Layout/App shell", parameters: { layout: "fullscreen" } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: (_, { globals }) => {
    const l = globals.locale as string;
    return (
      <AppShell
        brand={<span>{t(l, "common.appName")}</span>}
        nav={[
          {
            href: "#dashboard",
            label: t(l, "app.nav.dashboard"),
            icon: LayoutDashboard,
            active: true,
          },
          { href: "#team", label: t(l, "app.nav.team"), icon: Users },
        ]}
        labels={{
          skipToContent: t(l, "app.shell.skipToContent"),
          navigation: t(l, "app.shell.navigation"),
          collapseSidebar: t(l, "app.shell.collapseSidebar"),
          expandSidebar: t(l, "app.shell.expandSidebar"),
          openMenu: t(l, "app.shell.openMenu"),
          closeMenu: t(l, "app.shell.closeMenu"),
        }}
        topBar={
          <ThemeToggle
            labels={{
              group: t(l, "app.theme.label"),
              light: t(l, "app.theme.light"),
              dark: t(l, "app.theme.dark"),
              system: t(l, "app.theme.system"),
            }}
          />
        }
      >
        <PageHeader title={t(l, "dashboard.title")} description={t(l, "dashboard.comingSoon")} />
        <Card>
          <CardBody>{t(l, "dashboard.welcome", { name: "Ивана Петрова" })}</CardBody>
        </Card>
      </AppShell>
    );
  },
};
