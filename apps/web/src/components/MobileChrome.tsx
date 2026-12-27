"use client";

import {
  ArrowLeft,
  FileText,
  Home,
  MessageCircle,
  Search,
  User,
} from "lucide-react";
import { cn } from "@/lib/utils";
import ThemeToggle from "@/components/ThemeToggle";
import LanguageSwitch from "@/components/LanguageSwitch";
import NotificationBell from "@/components/NotificationBell";
import DevSiteNotice from "@/components/DevSiteNotice";
import VersionLogButton from "@/components/VersionLogButton";
import type { ChangelogVersion } from "@/lib/changelog";
import { localizedHref } from "@/lib/i18n";
import { t as chromeT } from "@/lib/i18n/chrome";

/**
 * Mobile WebApp chrome (ADR-0045): fixed AppBar + bottom Tabbar. Rendered only
 * <768px (`md:hidden`); page content stays in the single SidebarInset tree (no
 * double rendering). The launch Splash is a separate plain-Astro element
 * (`MobileSplash.astro`) so it paints before hydration and is stripped by the
 * ClientRouter body-swap listener instead of flashing on tab changes.
 */

const TABS = [
  { key: "home", label: "chrome.home", href: "/", icon: Home },
  { key: "articles", label: "chrome.articles", href: "/archives/", icon: FileText },
  { key: "moments", label: "chrome.moments", href: "/moments", icon: MessageCircle },
  { key: "search", label: "chrome.search", href: "/search", icon: Search },
  { key: "me", label: "chrome.me", href: "/me", icon: User },
] as const;

const ARTICLES_ROOT = /^\/archives\/?$/;
const MOMENTS_ROOT = /^\/moments\/?$/;
const ME_ROOT = /^\/me\/?$/;

function activeTab(pathname: string): string {
  if (pathname === "/" || pathname === "/index.html") return "home";
  if (pathname.startsWith("/archives")) return "articles";
  if (pathname.startsWith("/moments")) return "moments";
  if (pathname.startsWith("/search")) return "search";
  if (ME_ROOT.test(pathname)) return "me";
  return "";
}

function isSubPage(pathname: string): boolean {
  return (
    pathname !== "/" &&
    pathname !== "/index.html" &&
    !ME_ROOT.test(pathname) &&
    !pathname.startsWith("/search") &&
    !ARTICLES_ROOT.test(pathname) &&
    !MOMENTS_ROOT.test(pathname)
  );
}

function pageTitle(pathname: string, siteName: string): string {
  if (pathname === "/" || pathname === "/index.html") return siteName;
  if (pathname.startsWith("/search")) return chromeT("chrome.search");
  if (ME_ROOT.test(pathname)) return chromeT("chrome.me");
  if (pathname.startsWith("/archives")) return chromeT("chrome.articles");
  if (pathname.startsWith("/moments")) return chromeT("chrome.moments");
  if (pathname.startsWith("/categories")) return chromeT("chrome.categories");
  if (pathname.startsWith("/tags")) return chromeT("chrome.tags");
  return siteName;
}

export default function MobileChrome({
  pathname = "/",
  siteName = "Blog",
  siteDescription = "",
  isDevSite = false,
  latestChangelog = null,
  inProgressHtml = "",
}: {
  pathname?: string;
  siteName?: string;
  siteDescription?: string;
  isDevSite?: boolean;
  latestChangelog?: ChangelogVersion | null;
  inProgressHtml?: string;
}) {
  const current = activeTab(pathname);
  const subPage = isSubPage(pathname);
  const title = pageTitle(pathname, siteName);

  return (
    <>
      {/* AppBar */}
      <header
        data-mobile-appbar
        className="fixed inset-x-0 top-0 z-40 border-b border-border/40 bg-background/85 backdrop-blur-md md:hidden"
        style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}
      >
        <div
          className="flex h-14 items-center gap-2 px-4"
          data-mobile-appbar-row
        >
          {subPage && (
            <button
              type="button"
              onClick={() => window.history.back()}
              aria-label={chromeT("chrome.back")}
              className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-xl text-foreground/80 transition-colors active:bg-primary/10 active:text-primary"
            >
              <ArrowLeft className="size-5" />
            </button>
          )}
          <div className="min-w-0 flex-1">
            {isDevSite && (
              <DevSiteNotice
                inProgressHtml={inProgressHtml}
                className="block text-left text-[0.62rem] leading-tight"
              />
            )}
            <div className="w-fit max-w-full" data-decoration-cap="mobile-title">
              <div className="truncate font-display text-base font-bold tracking-tight">
                {title}
              </div>
            </div>
            {!isDevSite && !subPage && current === "home" && siteDescription && (
              <div className="truncate text-[0.65rem] text-muted-foreground">
                {siteDescription}
              </div>
            )}
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-1">
            {isDevSite && (
              <VersionLogButton
                latest={latestChangelog}
                className="px-1 text-[0.68rem]"
              />
            )}
            <NotificationBell />
            <ThemeToggle />
            <LanguageSwitch />
          </div>
        </div>
      </header>

      {/* Bottom Tabbar */}
      <nav
        data-mobile-tabbar
        data-decoration-cap="mobile-tabbar"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-border/40 bg-background/90 backdrop-blur-md md:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
        aria-label={chromeT("chrome.bottomNav")}
      >
        <div className="grid h-16 grid-cols-5">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = current === tab.key;
            return (
              <a
                key={tab.key}
                href={localizedHref(tab.href)}
                data-astro-prefetch="tap"
                className={cn(
                  "flex min-h-11 flex-col items-center justify-center gap-0.5 text-[0.68rem] font-semibold transition-transform transition-colors active:scale-[0.97] active:bg-primary/5",
                  isActive
                    ? "text-primary"
                    : "text-muted-foreground hover:text-foreground",
                )}
                aria-current={isActive ? "page" : undefined}
              >
                <Icon className="size-5" strokeWidth={isActive ? 2.4 : 2} />
                <span>{chromeT(tab.label)}</span>
              </a>
            );
          })}
        </div>
      </nav>
    </>
  );
}
