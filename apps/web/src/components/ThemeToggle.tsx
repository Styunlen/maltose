"use client";

import * as React from "react";
import { Moon, Sun } from "lucide-react";
import { useStore } from "@nanostores/react";
import { Button } from "@/components/ui/button";
import { themeStore, initTheme, toggleTheme } from "@/stores/theme-store";

/**
 * Dark-mode toggle. Shares the module-level theme atom (theme-store) so the
 * desktop header and mobile AppBar — which each mount this component — stay in
 * sync. The inline script in MainLayout sets the class before first paint to
 * avoid a flash of the wrong theme; `initTheme` only re-resolves and publishes
 * on mount.
 */
export default function ThemeToggle() {
  const [mounted, setMounted] = React.useState(false);
  const theme = useStore(themeStore);

  React.useEffect(() => {
    initTheme();
    setMounted(true);
  }, []);

  const dark = theme === "dark";
  const label = dark ? "切换到浅色模式" : "切换到深色模式";
  const title = dark ? "浅色模式" : "深色模式";

  return (
    <Button
      variant="ghost"
      size="icon"
      className="size-8 rounded-xl hover:bg-primary/20 hover:text-primary transition-all duration-200"
      onClick={toggleTheme}
      aria-label={mounted ? label : "切换主题"}
      title={mounted ? title : "切换主题"}
    >
      {!mounted ? (
        <Moon data-icon="inline-start" className="opacity-0" />
      ) : theme === "dark" ? (
        <Sun data-icon="inline-start" />
      ) : (
        <Moon data-icon="inline-start" />
      )}
    </Button>
  );
}
