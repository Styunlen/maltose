import * as React from "react";
import { ScrollText, X } from "lucide-react";
import { getAdminChangelog } from "@/lib/changelog";
import { useAdminI18n } from "@/lib/i18n";

/**
 * Admin version history entry point: a sidebar-footer button that opens a
 * scrollable modal with admin-only release notes.
 */
export default function VersionLogDialog() {
  const { t } = useAdminI18n();
  const [open, setOpen] = React.useState(false);
  const { versions, latest } = React.useMemo(() => getAdminChangelog(), []);

  React.useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-1 flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <ScrollText aria-hidden="true" className="size-4" />
        <span>{t("changelog.button")}</span>
        {latest && (
          <span className="ml-auto font-mono text-[10px] text-muted-foreground/70">
            v{latest.version}
          </span>
        )}
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[200] flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={t("changelog.title")}
        >
          <div
            className="absolute inset-0"
            aria-hidden="true"
            onClick={() => setOpen(false)}
          />
          <div className="relative flex max-h-[82vh] w-full max-w-2xl flex-col rounded-2xl border border-border/60 bg-background shadow-2xl">
            <div className="flex items-center gap-2 border-b border-border/50 px-5 py-4">
              <ScrollText aria-hidden="true" className="size-4 text-primary" />
              <h2 className="font-display text-base font-bold text-foreground">
                {t("changelog.title")}
              </h2>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={t("changelog.close")}
                className="ml-auto rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="custom-scrollbar flex-1 overflow-y-auto px-5 py-4">
              {versions.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {t("changelog.empty")}
                </p>
              ) : (
                <div className="flex flex-col gap-4">
                  {versions.map((entry) => (
                    <article
                      key={entry.version}
                      className="rounded-xl border border-border/60 bg-card p-4"
                    >
                      <header className="mb-2 flex flex-wrap items-center gap-2">
                        <span className="rounded bg-primary/15 px-1.5 py-0.5 font-mono text-xs font-bold text-primary">
                          v{entry.version}
                        </span>
                        {entry.date && (
                          <time
                            dateTime={entry.date}
                            className="text-xs text-muted-foreground"
                          >
                            {entry.date}
                          </time>
                        )}
                      </header>
                      {entry.title && (
                        <h3 className="mb-1.5 font-display text-sm font-bold text-foreground">
                          {entry.title}
                        </h3>
                      )}
                      <div
                        className="text-sm leading-relaxed text-foreground/85 [&_h2]:mt-3 [&_h2]:mb-1 [&_h2]:text-xs [&_h2]:font-bold [&_h2]:text-foreground [&_li]:my-1 [&_p]:my-1 [&_ul]:list-disc [&_ul]:pl-5"
                        dangerouslySetInnerHTML={{ __html: entry.bodyHtml }}
                      />
                    </article>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
