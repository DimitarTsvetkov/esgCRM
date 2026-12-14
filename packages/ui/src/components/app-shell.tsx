"use client";

import { Menu, PanelLeftClose, PanelLeftOpen, X, type LucideIcon } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { cn } from "../cn";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  active?: boolean;
}

export interface AppShellLabels {
  skipToContent: string;
  navigation: string;
  collapseSidebar: string;
  expandSidebar: string;
  openMenu: string;
  closeMenu: string;
}

export interface LinkRenderProps {
  href: string;
  className: string;
  children: ReactNode;
  "aria-current"?: "page" | undefined;
  title?: string | undefined;
  onClick?: () => void;
}

export interface AppShellProps {
  brand: ReactNode;
  nav: NavItem[];
  /** Renders a link, so apps can use their router (e.g. next-intl's Link). Defaults to <a>. */
  renderLink?: (props: LinkRenderProps) => ReactNode;
  /** Right side of the top bar: organisation switcher, language, theme, user. Desktop only. */
  topBar?: ReactNode;
  /** Shown at the bottom of the mobile menu, usually the same controls as topBar. */
  mobileMenuFooter?: ReactNode;
  labels: AppShellLabels;
  children: ReactNode;
}

const STORAGE_KEY = "esg-sidebar-collapsed";

const defaultLink = ({ children, ...props }: LinkRenderProps) => <a {...props}>{children}</a>;

/** Top bar plus a sidebar that collapses to icons on desktop and slides in on mobile. */
export function AppShell({
  brand,
  nav,
  renderLink = defaultLink,
  topBar,
  mobileMenuFooter,
  labels,
  children,
}: AppShellProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setCollapsed(window.localStorage.getItem(STORAGE_KEY) === "1");
  }, []);
  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMobileOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileOpen]);

  const toggleCollapsed = () => {
    setCollapsed((c) => {
      window.localStorage.setItem(STORAGE_KEY, c ? "0" : "1");
      return !c;
    });
  };

  const navList = (compact: boolean) => (
    <ul className="flex flex-col gap-1">
      {nav.map((item) => (
        <li key={item.href}>
          {renderLink({
            href: item.href,
            "aria-current": item.active ? "page" : undefined,
            title: compact ? item.label : undefined,
            onClick: () => setMobileOpen(false),
            className: cn(
              "flex h-10 items-center gap-3 rounded-[var(--radius-input)] px-3 text-sm font-medium text-secondary hover:bg-surface-2 hover:text-primary",
              item.active && "bg-brand-50 text-brand-600 hover:bg-brand-50 hover:text-brand-600",
              compact && "justify-center px-0",
            ),
            children: (
              <>
                <item.icon aria-hidden="true" className="size-5 shrink-0" />
                <span className={cn(compact && "sr-only")}>{item.label}</span>
              </>
            ),
          })}
        </li>
      ))}
    </ul>
  );

  return (
    <div className="flex min-h-screen flex-col bg-surface-0 text-primary">
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-surface-1 px-3 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        {labels.skipToContent}
      </a>

      <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border bg-surface-1 px-4">
        <button
          type="button"
          className="flex size-9 items-center justify-center rounded-md hover:bg-surface-2 md:hidden"
          aria-label={labels.openMenu}
          aria-expanded={mobileOpen}
          aria-controls="mobile-nav"
          onClick={() => setMobileOpen(true)}
        >
          <Menu aria-hidden="true" className="size-5" />
        </button>
        <div className="flex items-center gap-2 font-semibold whitespace-nowrap">{brand}</div>
        <div className="ml-auto hidden min-w-0 items-center justify-end gap-3 md:flex">
          {topBar}
        </div>
      </header>

      <div className="flex flex-1">
        <nav
          aria-label={labels.navigation}
          className={cn(
            "sticky top-14 hidden h-[calc(100vh-3.5rem)] shrink-0 flex-col justify-between border-r border-border bg-surface-1 p-3 md:flex",
            collapsed ? "w-16" : "w-60",
          )}
        >
          {navList(collapsed)}
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label={collapsed ? labels.expandSidebar : labels.collapseSidebar}
            title={collapsed ? labels.expandSidebar : labels.collapseSidebar}
            className="flex h-9 items-center justify-center rounded-md text-secondary hover:bg-surface-2 hover:text-primary"
          >
            {collapsed ? (
              <PanelLeftOpen aria-hidden="true" className="size-5" />
            ) : (
              <PanelLeftClose aria-hidden="true" className="size-5" />
            )}
          </button>
        </nav>

        {mobileOpen ? (
          <div className="fixed inset-0 z-40 md:hidden">
            <div
              className="absolute inset-0 bg-black/40"
              aria-hidden="true"
              onClick={() => setMobileOpen(false)}
            />
            <nav
              id="mobile-nav"
              aria-label={labels.navigation}
              className="absolute inset-y-0 left-0 flex w-72 flex-col gap-4 bg-surface-1 p-4 shadow-xl"
            >
              <div className="flex items-center justify-between">
                <div className="font-semibold">{brand}</div>
                <button
                  type="button"
                  className="flex size-9 items-center justify-center rounded-md hover:bg-surface-2"
                  aria-label={labels.closeMenu}
                  onClick={() => setMobileOpen(false)}
                  autoFocus
                >
                  <X aria-hidden="true" className="size-5" />
                </button>
              </div>
              {navList(false)}
              {mobileMenuFooter ? (
                <div className="mt-auto flex flex-col items-start gap-3 border-t border-border pt-4">
                  {mobileMenuFooter}
                </div>
              ) : null}
            </nav>
          </div>
        ) : null}

        <main id="main" tabIndex={-1} className="min-w-0 flex-1 px-4 py-8 md:px-8">
          <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">{children}</div>
        </main>
      </div>
    </div>
  );
}
