import * as React from "react";
import { scrollToElement } from "@/lib/scroll";
import { emitter } from "@/lib/mitt";

/**
 * Shared article table-of-contents hook (ADR-0045 mobile webapp shell).
 *
 * Extracted from SidebarRight so the desktop rail and the mobile reading tools
 * can render the same TOC from one source of truth. The desktop-only collapse
 * state (`collapsed` / `toggleCollapsed`) intentionally stays in SidebarRight —
 * it is a rail-specific interaction, not part of the shared data model.
 */

export interface ArticleTocItem {
  index: number;
  text: string;
  level: 1 | 2 | 3 | 4 | 5 | 6;
  children: ArticleTocItem[];
}

export function useArticleToc(pathname?: string): {
  toc: ArticleTocItem[];
  activeIndex: number;
  scrollToHeading: (index: number, options?: { offset?: number }) => void;
} {
  const [toc, setToc] = React.useState<ArticleTocItem[]>([]);
  const [activeIndex, setActiveIndex] = React.useState<number>(-1);
  // Map heading element → TOC index, rebuilt whenever toc changes
  const headingIndexMap = React.useRef<Map<Element, number>>(new Map());
  const scrollContainer = React.useRef<Element | null>(null);

  React.useEffect(() => {
    const buildToc = () => {
      setToc([]);
      const article = document.querySelector(
        "article.post-content, article.page-content",
      );
      if (!article) return false;

      // Only scan active page (or whole article if no pagination)
      const activePage = article.querySelector(".article-page.active");
      const container = activePage || article;
      scrollContainer.current = container;

      const headings = container.querySelectorAll("h1, h2, h3, h4, h5, h6");
      if (headings.length === 0) return false;

      const map = new Map<Element, number>();
      const items: ArticleTocItem[] = [];
      const stack: ArticleTocItem[] = [];

      headings.forEach((h, i) => {
        const level = parseInt(h.tagName[1]) as 1 | 2 | 3 | 4 | 5 | 6;
        map.set(h, i);

        const item: ArticleTocItem = {
          index: i,
          text: h.textContent || "",
          level,
          children: [],
        };

        while (stack.length > 0 && stack[stack.length - 1].level >= level) {
          stack.pop();
        }
        if (stack.length === 0) items.push(item);
        else stack[stack.length - 1].children.push(item);
        stack.push(item);
      });

      headingIndexMap.current = map;
      setToc(items);
      return true;
    };

    buildToc();

    const article = document.querySelector(
      "article.post-content, article.page-content",
    );
    if (!article) return;

    const observer = new MutationObserver(() => buildToc());
    observer.observe(article, { childList: true, subtree: true });

    const onPageChange = () => buildToc();
    emitter.on("article-page-changed", onPageChange);

    return () => {
      observer.disconnect();
      emitter.off("article-page-changed", onPageChange);
    };
    // Rebuild when the route changes: ClientRouter swaps the body, so the
    // previously observed article element is gone and the observer would
    // silently stop firing.
  }, [pathname]);

  // IntersectionObserver for scroll-aware active heading
  React.useEffect(() => {
    if (toc.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const idx = headingIndexMap.current.get(entry.target);
            if (idx !== undefined) setActiveIndex(idx);
          }
        });
      },
      { rootMargin: "-80px 0px -70% 0px", threshold: 0 },
    );

    const article = document.querySelector(
      "article.post-content, article.page-content",
    );
    if (!article) return;
    article
      .querySelectorAll("h1, h2, h3, h4, h5, h6")
      .forEach((h) => observer.observe(h));
    setActiveIndex(-1);

    return () => observer.disconnect();
  }, [toc]);

  const scrollToHeading = React.useCallback(
    (index: number, options?: { offset?: number }) => {
      const article =
        scrollContainer.current ||
        document.querySelector("article.post-content, article.page-content");
      if (!article) return;
      const headings = article.querySelectorAll("h1, h2, h3, h4, h5, h6");
      if (!headings[index]) return;
      if (options?.offset !== undefined) {
        scrollToElement(headings[index], {
          block: "start",
          offset: options.offset,
        });
      } else {
        scrollToElement(headings[index], { block: "center" });
      }
    },
    [],
  );

  return { toc, activeIndex, scrollToHeading };
}
