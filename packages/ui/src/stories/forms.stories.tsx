import type { Meta, StoryObj } from "@storybook/react-vite";
import { Alert } from "../components/alert";
import { Field, Input, Select } from "../components/field";
import { t } from "./messages";

const meta = { title: "Components/Form fields" } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Fields: Story = {
  render: (_, { globals }) => {
    const l = globals.locale as string;
    return (
      <div className="flex max-w-md flex-col gap-4">
        <Field label={t(l, "onboarding.legalName")} hint={t(l, "onboarding.legalNameHint")}>
          {({ id, describedBy }) => <Input id={id} aria-describedby={describedBy} />}
        </Field>
        <Field label={t(l, "auth.email")} error={t(l, "errors.invalidEmail")}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="email"
              defaultValue="ivana@"
              aria-describedby={describedBy}
              aria-invalid={invalid}
            />
          )}
        </Field>
        <Field label={t(l, "team.invite.role")}>
          {({ id }) => (
            <Select id={id} defaultValue="contributor">
              {["admin", "contributor", "viewer"].map((r) => (
                <option key={r} value={r}>
                  {t(l, `roles.${r}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Electricity" suffix="kWh">
          {({ id }) => (
            <Input
              id={id}
              inputMode="decimal"
              defaultValue="12 400"
              className="pr-14 tabular-nums"
            />
          )}
        </Field>
      </div>
    );
  },
};

export const Alerts: Story = {
  render: (_, { globals }) => (
    <div className="flex max-w-md flex-col gap-3">
      <Alert tone="error">{t(globals.locale, "errors.auth.invalidCredentials")}</Alert>
      <Alert tone="info">
        {t(globals.locale, "auth.magicLinkSent", { email: "ivana.petrova@example.com" })}
      </Alert>
    </div>
  ),
};
