import { withThemeByClassName } from "@storybook/addon-themes";
import type { Preview } from "@storybook/react-vite";
import { ThemeProvider } from "next-themes";
import "../src/storybook.css";

const preview: Preview = {
  parameters: {
    layout: "padded",
    // Fail the a11y panel on violations so problems are visible, not just listed.
    a11y: { test: "error" },
    backgrounds: { disable: true },
  },
  globalTypes: {
    locale: {
      description: "Language",
      toolbar: {
        title: "Language",
        icon: "globe",
        items: [
          { value: "bg", title: "Български" },
          { value: "en", title: "English" },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { locale: "bg" },
  decorators: [
    withThemeByClassName({ themes: { light: "", dark: "dark" }, defaultTheme: "light" }),
    (Story, { globals }) => {
      document.documentElement.lang = globals.locale ?? "bg";
      return (
        <ThemeProvider attribute="class" enableSystem={false} forcedTheme={undefined}>
          <div className="bg-surface-0 p-6 text-primary">
            <Story />
          </div>
        </ThemeProvider>
      );
    },
  ],
};

export default preview;
