"use client";

import * as React from "react";
import { MotionConfig } from "motion/react";
import NavigationProgress from "@/components/NavigationProgress";
import ScrollProgress from "@/components/ScrollProgress";
import SiteHeader from "@/components/SiteHeader";
import AuthProvider from "@/components/AuthProvider";
import AuthToasts from "@/components/AuthToasts";
import NotificationStream from "@/components/NotificationStream";
import DecorationHost, { type DecorationPreviewInput } from "@/components/DecorationHost";
import ToastProvider from "@/components/ToastProvider";
import ExternalLinkGuard from "@/components/ExternalLinkGuard";
import HoverPreviewProvider from "@/components/HoverPreviewProvider";
import LazyLive2DAvatar from "@/components/LazyLive2DAvatar";
import ReadingTools from "@/components/ReadingTools";
import RailChromeBridge from "@/components/RailChromeBridge";
import MobileChrome from "@/components/MobileChrome";
import AnnouncementBar from "@/components/AnnouncementBar";
import SidebarLeft from "./SidebarLeft";
import SidebarRight from "./SidebarRight";
import type { Announcement, SiteConfig } from "@maltose/core/site-config";
import {
  SidebarProvider,
  SidebarInset,
  SidebarTrigger,
} from "@/components/animate-ui/radix/sidebar";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
} from "@/components/ui/breadcrumb";
import { Separator } from "@/components/ui/separator";
import type { ChangelogVersion } from "@/lib/changelog";

interface LayoutShellProps {
  menu?: {
    menuItems: {
      nodes: Array<{ uri: string; url: string; order: number; label: string }>;
    };
  };
  generalSettings?: { title: string; url: string; description: string };
  sidebarData?: {
    posts?: any[];
    tags?: any[];
    comments?: any[];
    categories?: { name: string; uri: string; count: number }[];
    archivePosts?: { date: string }[];
    totalPosts?: number;
    totalComments?: number;
  } | null;
  siteConfig?: SiteConfig | null;
  announcements?: Announcement[] | null;
  initialUser?: {
    sub: string;
    email?: string;
    name?: string;
    preferred_username?: string;
  } | null;
  pathname?: string;
  sidebarStartsAfterIntro?: boolean;
  isDevSite?: boolean;
  latestChangelog?: ChangelogVersion | null;
  inProgressHtml?: string;
  decorationPreview?: DecorationPreviewInput | null;
  children: React.ReactNode;
}

export default function LayoutShell({
  menu,
  generalSettings,
  sidebarData,
  siteConfig = null,
  announcements = null,
  initialUser = null,
  pathname,
  sidebarStartsAfterIntro = false,
  isDevSite = false,
  latestChangelog = null,
  inProgressHtml = "",
  decorationPreview = null,
  children,
}: LayoutShellProps) {
  const railRootRef = React.useRef<HTMLDivElement>(null);
  // Inline (not only class) so the home rail is already hidden in the SSR
  // markup; a ClientRouter swap briefly renders before the stylesheet/effects
  // settle, and the rail used to flash visible over the banner for ~100ms.
  const railInitialStyle = sidebarStartsAfterIntro
    ? ({ "--rail-opacity": "0", "--rail-pe": "none" } as React.CSSProperties)
    : undefined;

  return (
    <MotionConfig reducedMotion="user">
      <ToastProvider>
        <NavigationProgress />
        <ScrollProgress />
        <AuthProvider initialUser={initialUser}>
          <AuthToasts />
          <NotificationStream />
          <DecorationHost preview={decorationPreview} />
          <ExternalLinkGuard />
          <HoverPreviewProvider />
          {/* MC 皮肤 3D 看板娘（ADR-0027）：可在设置里关闭，关闭时不加载 3D viewer。 */}
          <LazyLive2DAvatar />
          <ReadingTools pathname={pathname} />
          <div
            ref={railRootRef}
            style={railInitialStyle}
            className={`[--header-height:3.5rem] md:[--header-height:4rem] ${
              sidebarStartsAfterIntro
                ? // Homepage first page: the rail sits over the banner and is
                  // revealed by RailChromeBridge after the intro. Starting at 1
                  // made it flash visible for a frame during ClientRouter swaps.
                  "[--rail-opacity:0] [--rail-pe:none]"
                : "[--rail-opacity:1] [--rail-pe:auto]"
            }`}
          >
            <RailChromeBridge
              active={sidebarStartsAfterIntro}
              targetRef={railRootRef}
            />
            {/* Mobile WebApp chrome (ADR-0045): AppBar + Tabbar + Splash (<768px) */}
            <MobileChrome
              pathname={pathname}
              siteName={generalSettings?.title || "Blog"}
              siteDescription={generalSettings?.description || ""}
              isDevSite={isDevSite}
              latestChangelog={latestChangelog}
              inProgressHtml={inProgressHtml}
            />
            <SiteHeader
              menu={menu}
              generalSettings={generalSettings}
              homepageIntroChrome={sidebarStartsAfterIntro}
              isDevSite={isDevSite}
              latestChangelog={latestChangelog}
              inProgressHtml={inProgressHtml}
            />
            <SidebarProvider>
              <SidebarLeft
                generalSettings={generalSettings}
                siteConfig={siteConfig}
                announcements={announcements}
              />
              <SidebarInset className="bg-transparent md:top-(--header-height) max-w-5xl mx-auto">
                <header className="hidden h-14 shrink-0 items-center gap-2 border-b border-border/30 bg-background/50 px-4 md:flex">
                  <SidebarTrigger className="hidden size-8 rounded-xl hover:bg-primary/20 hover:text-primary transition-all duration-200 md:inline-flex" />
                  <Separator
                    orientation="vertical"
                    className="mr-2 h-4 bg-border/50"
                  />
                  <Breadcrumb>
                    <BreadcrumbList>
                      <BreadcrumbItem>
                        <BreadcrumbPage className="text-foreground/80 font-semibold tracking-tight">
                          {generalSettings?.title || "Blog"}
                        </BreadcrumbPage>
                      </BreadcrumbItem>
                    </BreadcrumbList>
                  </Breadcrumb>
                </header>
                <div className="flex flex-1 flex-col max-w-5xl mx-auto w-full p-4 pt-[calc(3.5rem+env(safe-area-inset-top,0px)+1rem)] pb-[calc(4rem+env(safe-area-inset-bottom,0px)+1rem)] md:p-6 md:pt-6 md:pb-6">
                  {(pathname === "/" || pathname === "/index.html") &&
                    announcements &&
                    announcements.length > 0 && (
                      <AnnouncementBar announcements={announcements} />
                    )}
                  {children}
                </div>
              </SidebarInset>
              <SidebarRight
                menu={menu}
                generalSettings={generalSettings}
                sidebarData={sidebarData}
                pathname={pathname}
              />
            </SidebarProvider>
          </div>
        </AuthProvider>
      </ToastProvider>
    </MotionConfig>
  );
}
