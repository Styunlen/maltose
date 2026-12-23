"use client";

import * as React from "react";
import { messages as content } from "@/lib/i18n/content";

// YARL base + Captions CSS are bundled statically (injected when this island
// hydrates); the heavy JS is loaded on demand below (idle prefetch / first
// click) so pages without images never pull in the lightbox runtime.
import "yet-another-react-lightbox/styles.css";
import "yet-another-react-lightbox/plugins/captions.css";

import type {
  Slide,
  ContainerRect,
} from "yet-another-react-lightbox";
import { fetchArticleMediaOriginals } from "@/api/web/media";

/* ─────────────────────────────────────────────────────────────────────────
 * Component contract (mounted by Single.astro later with client:load)
 * ───────────────────────────────────────────────────────────────────────── */
export interface ArticleImageOriginal {
  url: string;
  width?: number;
  height?: number;
}

export type MediaOriginals = Record<string, ArticleImageOriginal>;

export interface ArticleImageLightboxProps {
  /**
   * Attachment ids referenced by the article. Full-size URLs are resolved on
   * the client (one shared request) so SSR never waits on the media query.
   */
  mediaIds?: number[];
  /** current pathname — used to reset the lightbox across client navigation. */
  pathname?: string;
}

/* ─────────────────────────────────────────────────────────────────────────
 * Custom slide type (`article-image`).
 *
 * We use a dedicated slide type rather than the built-in `image` slide so the
 * Zoom plugin wraps our `<img>` in its own zoom wrapper (via `zoom.supports`),
 * applying the `scale()/translate()` transform on the *wrapper* element. That
 * is what keeps the current zoom/pan level intact across the 原图↔网页图 src
 * swap — the transform never lives on the `<img>` itself, so swapping `src`
 * does not reset it.
 * ───────────────────────────────────────────────────────────────────────── */
export interface ArticleImageSlideData {
  type: "article-image";
  /** current display URL (article by default, original while toggled). */
  src: string;
  /** 正文 (article/body) URL — the initial, responsive source. */
  webSrc: string;
  /** original (原图) URL, when `mediaOriginals[attachmentId]` differs. */
  originalSrc?: string;
  /** wrapping `<a href>` (kept only for http(s) targets). */
  href?: string;
  alt?: string;
  /** caption (figcaption / .wp-element-caption), shown via the Captions plugin. */
  description?: React.ReactNode;
  width?: number;
  height?: number;
  /** WordPress attachment id. */
  attachmentId?: string;
}

declare module "yet-another-react-lightbox" {
  interface SlideTypes {
    "article-image": ArticleImageSlideData;
  }
}

/* ─────────────────────────────────────────────────────────────────────────
 * Selector constants (exclusion set + surfaces)
 * ───────────────────────────────────────────────────────────────────────── */
const EXCLUDE_SELECTOR = [
  '[data-slot="avatar"]',
  ".chat-avatar",
  ".comments-composer-dock",
  ".paragraph-comment-form",
  ".comment-composer",
  ".comment-history-dialog",
  ".related-section",
  ".author-card",
  ".adjacent-nav",
  ".summary",
  ".post-tags",
  "[data-no-lightbox]",
].join(", ");

const BODY_SELECTOR =
  "article.post-content, article.page-content, article.moment-detail .moment-content";
const COMMENTS_SELECTOR = "#comments-section";
const REPLY_POPUP_SELECTOR = ".reply-popup";
const PARAGRAPH_PANEL_SELECTOR = ".paragraph-comment-panel";

const YARL_ROOT_SELECTOR = ".yarl__portal, .yarl__root";

/* ─────────────────────────────────────────────────────────────────────────
 * Helpers
 * ───────────────────────────────────────────────────────────────────────── */

function isHttpOrRelative(url: string): boolean {
  return /^https?:\/\//i.test(url) || url.startsWith("//") || url.startsWith("/");
}

function resolveImgUrl(img: HTMLImageElement): string | undefined {
  const raw = img.dataset.src || img.currentSrc || img.src;
  if (!raw) return undefined;
  if (isHttpOrRelative(raw)) return raw;
  return undefined; // data:/blob:/javascript: placeholders & foreign schemes
}

function isExcluded(img: HTMLElement): boolean {
  if (img.closest(EXCLUDE_SELECTOR)) return true;

  const cls = (img.className || "").toString().toLowerCase();
  // Emoji / WordPress smiley images (classic content + cherry/marked renderers).
  if (/\bemoji\b|wp-smiley|wp_emoji|\bsmiley\b/.test(cls)) return true;
  if (img.hasAttribute("data-emoji")) return true;

  return false;
}

function isEligible(img: HTMLImageElement): boolean {
  if (isExcluded(img)) return false;
  return resolveImgUrl(img) !== undefined;
}

function findImageFromTarget(target: Element): HTMLImageElement | null {
  if (target instanceof HTMLImageElement) return target;
  // A wrapping link: only treat it as an image trigger when it directly wraps
  // an <img> (CoreImage renders `<a href><img/></a>`), never for nav/author
  // links that merely contain an <img> among other content.
  const anchor = target.closest("a[href]");
  if (anchor) {
    const img = anchor.querySelector(":scope > img");
    if (img instanceof HTMLImageElement) return img;
  }
  return null;
}

function extractHref(img: HTMLImageElement): string | undefined {
  const anchor = img.closest("a[href]");
  const href = anchor?.getAttribute("href") ?? "";
  return isHttpOrRelative(href) ? href : undefined;
}

function extractAttachmentId(img: HTMLImageElement): string | undefined {
  const ds = img.dataset.attachmentId;
  if (ds) return ds;
  const candidates = [
    img,
    img.closest("figure"),
    img.closest(".wp-block-image"),
    img.closest('[class*="wp-image-"]'),
  ].filter((el): el is Element => Boolean(el));
  for (const el of candidates) {
    const m = /(?:^|\s)wp-image-(\d+)/.exec(el.className || "");
    if (m) return m[1];
  }
  return undefined;
}

function extractCaption(img: HTMLImageElement): string | undefined {
  const figure = img.closest("figure");
  if (!figure) return undefined;
  const cap = figure.querySelector("figcaption, .wp-element-caption");
  const text = cap?.textContent?.replace(/\s+/g, " ").trim();
  return text || undefined;
}

function dimensionsFromUrl(
  url: string,
): { width: number; height: number } | undefined {
  const m =
    /-(\d{2,5})x(\d{2,5})(?:-[a-z0-9]+)?\.(?:avif|gif|jpe?g|png|webp)(?:[?#]|$)/i.exec(
      url,
    );
  if (!m) return undefined;
  return { width: Number(m[1]), height: Number(m[2]) };
}

function resolveDimensions(
  img: HTMLImageElement,
  src: string,
  attachmentId: string | undefined,
  mediaOriginals: MediaOriginals,
): { width: number; height: number } | undefined {
  // natural (only when a real image has loaded — 1×1 placeholders are ignored)
  if (img.complete && img.naturalWidth > 1 && img.naturalHeight > 1) {
    return { width: img.naturalWidth, height: img.naturalHeight };
  }
  const fromUrl = dimensionsFromUrl(src);
  if (fromUrl) return fromUrl;
  const original = attachmentId ? mediaOriginals?.[attachmentId] : undefined;
  if (original?.width && original?.height) {
    return { width: original.width, height: original.height };
  }
  return undefined;
}

function slideKey(slide: ArticleImageSlideData): string {
  return slide.attachmentId ?? slide.webSrc;
}

/* ─────────────────────────────────────────────────────────────────────────
 * Dynamic imports (split the YARL runtime into its own chunk)
 * ───────────────────────────────────────────────────────────────────────── */

type YarlLightbox = typeof import("yet-another-react-lightbox").default;
type YarlZoom = typeof import("yet-another-react-lightbox/plugins/zoom").default;
type YarlCaptions =
  typeof import("yet-another-react-lightbox/plugins/captions").default;

interface YarlModules {
  Lightbox: YarlLightbox;
  Zoom: YarlZoom;
  Captions: YarlCaptions;
}

function loadYarlModules(): Promise<YarlModules> {
  return Promise.all([
    import("yet-another-react-lightbox"),
    import("yet-another-react-lightbox/plugins/zoom"),
    import("yet-another-react-lightbox/plugins/captions"),
  ]).then(([lightbox, zoom, captions]) => ({
    Lightbox: lightbox.default,
    Zoom: zoom.default,
    Captions: captions.default,
  }));
}

/* ─────────────────────────────────────────────────────────────────────────
 * Toolbar / controls sub-components. Rendered inside the YARL tree, but they
 * only consume props passed from this component — no `useLightboxState`
 * import, so the YARL runtime is never pulled into the island's main chunk.
 * ───────────────────────────────────────────────────────────────────────── */

function OriginalToggleButton({
  slide,
  shownOriginals,
  onToggle,
}: {
  slide: ArticleImageSlideData | undefined;
  shownOriginals: Set<string>;
  onToggle: (key: string) => void;
}) {
  if (!slide?.originalSrc) return null;
  const key = slideKey(slide);
  const active = shownOriginals.has(key);
  return (
    <button
      type="button"
      className="yarl__button article-lightbox__toolbar-btn"
      title={active ? content.t("lightboxViewWebImage") : content.t("lightboxViewOriginal")}
      aria-label={active ? content.t("lightboxViewWebImage") : content.t("lightboxViewOriginal")}
      onClick={() => onToggle(key)}
    >
      {/* Expand corners = full resolution. Deliberately not the "open in new
          tab" arrow, which belongs to the 链接 button next to it. */}
      <svg
        className="article-lightbox__toolbar-icon"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M8 3H5a2 2 0 0 0-2 2v3" />
        <path d="M21 8V5a2 2 0 0 0-2-2h-3" />
        <path d="M3 16v3a2 2 0 0 0 2 2h3" />
        <path d="M16 21h3a2 2 0 0 0 2-2v-3" />
      </svg>
      <span className="article-lightbox__toolbar-label">
        {active ? content.t("lightboxWebImage") : content.t("lightboxOriginal")}
      </span>
    </button>
  );
}

function OpenLinkButton({
  slide,
}: {
  slide: ArticleImageSlideData | undefined;
}) {
  if (!slide?.href) return null;
  return (
    <button
      type="button"
      className="yarl__button article-lightbox__toolbar-btn"
      title={content.t("openLink")}
      aria-label={content.t("openLinkNewTab")}
      onClick={() => window.open(slide.href!, "_blank", "noopener,noreferrer")}
    >
      <svg
        className="article-lightbox__toolbar-icon"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
        <path d="M15 3h6v6" />
        <path d="M10 14 21 3" />
      </svg>
      <span className="article-lightbox__toolbar-label">{content.t("link")}</span>
    </button>
  );
}

/* ─────────────────────────────────────────────────────────────────────────
 * Custom slide renderer. Returns an `<img>` that fits the slide rect (minus
 * the safe-area insets) — the Zoom plugin measures this element to derive its
 * zoom/pan bounds and scales the *wrapper*, so the transform survives src
 * changes. Loading / error states are absolutely-positioned siblings (the zoom
 * measurement takes `max` of children, so a collapsed status element never
 * distorts the image dimensions).
 * ───────────────────────────────────────────────────────────────────────── */

function ArticleImageSlideView({
  slide,
  src,
  rect,
  onOriginalFailed,
}: {
  slide: ArticleImageSlideData;
  src: string;
  rect?: ContainerRect;
  onOriginalFailed: (key: string) => void;
}) {
  const [status, setStatus] = React.useState<"loading" | "complete" | "error">(
    "loading",
  );

  React.useEffect(() => {
    setStatus("loading");
  }, [src]);

  const handleError = () => {
    // Original failed → fall back to the 正文 URL (the parent drops the
    // "original" toggle so the button reads 原图 again, i.e. retry stays
    // available). A failure of the 正文 URL itself is shown as an error.
    if (slide.originalSrc && src === slide.originalSrc) {
      onOriginalFailed(slideKey(slide));
    } else {
      setStatus("error");
    }
  };

  const fitStyle: React.CSSProperties | undefined = rect
    ? {
        maxWidth: `calc(${rect.width}px - env(safe-area-inset-left, 0px) - env(safe-area-inset-right, 0px))`,
        maxHeight: `calc(${rect.height}px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px))`,
      }
    : undefined;

  return (
    <>
      <img
        className="article-lightbox__img"
        src={src}
        alt={slide.alt ?? ""}
        draggable={false}
        style={fitStyle}
        onLoad={() => setStatus("complete")}
        onError={handleError}
      />
      {status === "loading" && (
        <div
          className="article-lightbox__status"
          role="status"
          aria-label={content.t("loading")}
        >
          <span className="article-lightbox__spinner" />
        </div>
      )}
      {status === "error" && (
        <div
          className="article-lightbox__status article-lightbox__status--error"
          role="alert"
        >
          {content.t("imageLoadFailed")}
        </div>
      )}
    </>
  );
}

/* ─────────────────────────────────────────────────────────────────────────
 * Main component
 * ───────────────────────────────────────────────────────────────────────── */

export default function ArticleImageLightbox({
  mediaIds,
  pathname,
}: ArticleImageLightboxProps) {
  const [modules, setModules] = React.useState<YarlModules | null>(null);
  const [mediaOriginals, setMediaOriginals] = React.useState<MediaOriginals>(
    {},
  );
  const [slides, setSlides] = React.useState<ArticleImageSlideData[]>([]);
  const [index, setIndex] = React.useState(0);
  const [activeIndex, setActiveIndex] = React.useState(0);
  const [open, setOpen] = React.useState(false);
  const [shownOriginals, setShownOriginals] = React.useState<Set<string>>(
    () => new Set(),
  );

  const loadPromiseRef = React.useRef<Promise<YarlModules> | null>(null);
  const loadModules = React.useCallback(() => {
    if (!loadPromiseRef.current) {
      loadPromiseRef.current = loadYarlModules();
    }
    return loadPromiseRef.current;
  }, []);

  // Latest props, read by the delegated click handler without re-attaching.
  const mediaOriginalsRef = React.useRef(mediaOriginals);
  React.useEffect(() => {
    mediaOriginalsRef.current = mediaOriginals;
  }, [mediaOriginals]);

  // Resolve full-size URLs after hydration: SSR ships only the attachment ids
  // collected from blocks/comments, so the article's TTFB no longer waits on
  // the media query. Shared, cached, single-flight per id set.
  const mediaKey = React.useMemo(
    () => (mediaIds ?? []).join(","),
    [mediaIds],
  );
  React.useEffect(() => {
    if (!mediaKey) {
      setMediaOriginals({});
      return;
    }
    let cancelled = false;
    const ids = mediaKey
      .split(",")
      .map(Number)
      .filter((n) => Number.isFinite(n) && n > 0);
    void fetchArticleMediaOriginals(ids)
      .then((map) => {
        if (!cancelled) setMediaOriginals(map);
      })
      .catch(() => {
        // Empty map simply hides the 原图 toggle.
      });
    return () => {
      cancelled = true;
    };
  }, [mediaKey]);

  // Reset everything when the route changes under a persistent island.
  React.useEffect(() => {
    setOpen(false);
    setShownOriginals(new Set());
    setSlides([]);
  }, [pathname]);

  // If the island unmounts while the lightbox is open (ClientRouter), YARL's
  // `exited` event may never run; make sure Lenis is not left stopped.
  React.useEffect(() => {
    return () => {
      window.__lenis?.start();
    };
  }, []);

  // Idle prefetch: only pages that actually contain an eligible image pull the
  // YARL chunk; otherwise it stays unloaded until the first (never-happening)
  // click.
  React.useEffect(() => {
    const run = () => {
      if (!hasAnyEligibleImage()) return;
      void loadModules();
    };
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(run, { timeout: 3000 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(run, 800);
    return () => window.clearTimeout(id);
  }, [loadModules]);

  const handleOpen = React.useCallback(
    async (nextSlides: ArticleImageSlideData[], nextIndex: number) => {
      const mods = await loadModules();
      setModules(mods);
      setSlides(nextSlides);
      setIndex(nextIndex);
      setActiveIndex(nextIndex);
      setShownOriginals(new Set());
      setOpen(true);
    },
    [loadModules],
  );

  const handleClose = React.useCallback(() => {
    setOpen(false);
    setShownOriginals(new Set());
  }, []);

  const toggleOriginal = React.useCallback((key: string) => {
    setShownOriginals((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const handleOriginalFailed = React.useCallback((key: string) => {
    setShownOriginals((prev) => {
      if (!prev.has(key)) return prev;
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
  }, []);

  // Delegated click listener. Capture phase on purpose: ExternalLinkGuard also
  // listens on document (bubble) and would otherwise open its "leaving the
  // site" dialog before we can prevent the anchor navigation; YARL then marks
  // every body sibling inert, which leaves that dialog visible but unclickable.
  React.useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const target = event.target as Element | null;
      if (!target) return;
      // Never re-open from a click inside the lightbox itself.
      if (target.closest(YARL_ROOT_SELECTOR)) return;
      // Comment rebinding is an explicit "pick a block" mode (see
      // CommentSection / ParagraphComments): let it win over the lightbox.
      if (target.closest(".block-rebind-target")) return;

      const img = findImageFromTarget(target);
      if (!img || !isEligible(img)) return;

      const result = collectSlidesForImage(img, mediaOriginalsRef.current);
      if (!result) return;

      // An image wrapped in a link must not navigate: the lightbox's 链接
      // button owns that action. Stopping propagation keeps this click away
      // from the bubble-phase ExternalLinkGuard, so no confirmation dialog
      // opens alongside the lightbox.
      if (extractHref(img)) {
        event.preventDefault();
        event.stopPropagation();
      }

      void handleOpen(result.slides, result.index);
    };

    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [handleOpen]);

  if (!open || !modules) return null;

  const { Lightbox, Zoom, Captions } = modules;

  const currentSlide = slides[activeIndex] as ArticleImageSlideData | undefined;

  const renderSlide = ({
    slide,
    rect,
  }: {
    slide: Slide;
    rect: ContainerRect;
  }) => {
    const s = slide as ArticleImageSlideData;
    const src =
      s.originalSrc && shownOriginals.has(slideKey(s))
        ? s.originalSrc
        : s.webSrc;
    return (
      <ArticleImageSlideView
        slide={s}
        src={src}
        rect={rect}
        onOriginalFailed={handleOriginalFailed}
      />
    );
  };

  return (
    <Lightbox
      open={open}
      close={handleClose}
      slides={slides}
      index={index}
      className="article-image-lightbox"
      plugins={[Zoom, Captions]}
      zoom={{
        supports: ["article-image"],
        maxZoom: 4,
        scrollToZoom: true,
      }}
      captions={{
        descriptionMaxLines: 6,
        descriptionTextAlign: "center",
      }}
      render={{
        slide: renderSlide,
        controls: () =>
          slides.length > 1 ? (
            <div className="article-lightbox__counter" aria-live="polite">
              {activeIndex + 1} / {slides.length}
            </div>
          ) : null,
      }}
      toolbar={{
        buttons: [
          <OriginalToggleButton
            key="original"
            slide={currentSlide}
            shownOriginals={shownOriginals}
            onToggle={toggleOriginal}
          />,
          <OpenLinkButton key="open-link" slide={currentSlide} />,
          "close",
        ],
      }}
      labels={{
        "Close": content.t("lightboxClose"),
        "Previous": content.t("lightboxPrevious"),
        "Next": content.t("lightboxNext"),
        "Zoom in": content.t("zoomIn"),
        "Zoom out": content.t("zoomOut"),
        "Caption": content.t("imageCaption"),
        "{index} of {total}": "{index} / {total}",
      }}
      controller={{
        closeOnBackdropClick: true,
        closeOnPullDown: true,
        closeOnEscape: true,
      }}
      on={{
        entering: () => window.__lenis?.stop(),
        exited: () => window.__lenis?.start(),
        view: ({ index: nextIndex }) => setActiveIndex(nextIndex),
      }}
      styles={{
        root: { "--yarl__portal_zindex": 10000 },
        container: { backgroundColor: "rgba(0, 0, 0, 0.92)" },
      }}
    />
  );
}

/* ─────────────────────────────────────────────────────────────────────────
 * Surface resolution & slide collection
 * ───────────────────────────────────────────────────────────────────────── */

type Surface = "body" | "comments" | "reply-popup" | "paragraph-panel";

function resolveSurface(img: HTMLImageElement): Surface | null {
  // Reply popup is a body-level portal; check it before the comment section.
  const popup = img.closest(REPLY_POPUP_SELECTOR);
  if (popup) return "reply-popup";

  const panel = img.closest(PARAGRAPH_PANEL_SELECTOR);
  if (panel) return "paragraph-panel";

  const comments = img.closest(COMMENTS_SELECTOR);
  if (comments) return "comments";

  const article = img.closest(BODY_SELECTOR);
  if (article) return "body";

  return null;
}

function collectSlidesForImage(
  img: HTMLImageElement,
  mediaOriginals: MediaOriginals,
): { slides: ArticleImageSlideData[]; index: number } | null {
  const surface = resolveSurface(img);
  if (!surface) return null;

  let scope: Element;
  if (surface === "reply-popup") {
    scope = img.closest(REPLY_POPUP_SELECTOR)!;
  } else if (surface === "paragraph-panel") {
    scope = img.closest(PARAGRAPH_PANEL_SELECTOR)!;
  } else if (surface === "comments") {
    scope = img.closest(COMMENTS_SELECTOR)!;
  } else {
    const article = img.closest(BODY_SELECTOR)!;
    // With pagination, only the active page is collected (falling back to the
    // first page before hydration sets `.active`); otherwise the whole article
    // body. Lists are rebuilt on every click, never cached.
    const pages = article.querySelector(".article-pages");
    scope = pages
      ? (pages.querySelector(".article-page.active") ??
        pages.querySelector(".article-page:first-child") ??
        pages)
      : article;
  }

  // Comments: only bubble content images (composer/editor are excluded via the
  // .chat-bubble scoping + the EXCLUDE_SELECTOR set below).
  const imgs =
    surface === "comments"
      ? Array.from(scope.querySelectorAll<HTMLImageElement>(".chat-bubble img"))
      : Array.from(scope.querySelectorAll<HTMLImageElement>("img")).filter(
          // The comments section lives inside article.post-content; the body
          // gallery must not leak comment images into the article sequence.
          (el) =>
            surface !== "body" ||
            !el.closest(
              `${COMMENTS_SELECTOR}, ${REPLY_POPUP_SELECTOR}, ${PARAGRAPH_PANEL_SELECTOR}`,
            ),
        );

  const eligible = imgs.filter(isEligible);
  const clickedIndex = eligible.indexOf(img);
  if (clickedIndex < 0) return null;

  const slides = eligible.map((el) => buildSlide(el, mediaOriginals));
  return { slides, index: clickedIndex };
}

function buildSlide(
  img: HTMLImageElement,
  mediaOriginals: MediaOriginals,
): ArticleImageSlideData {
  const src = resolveImgUrl(img)!;
  const alt = img.alt || undefined;
  const caption = extractCaption(img);
  const href = extractHref(img);
  const attachmentId = extractAttachmentId(img);
  const dims = resolveDimensions(img, src, attachmentId, mediaOriginals);

  const original = attachmentId ? mediaOriginals?.[attachmentId] : undefined;
  const originalSrc =
    original?.url && original.url !== src ? original.url : undefined;

  return {
    type: "article-image",
    src,
    webSrc: src,
    ...(originalSrc ? { originalSrc } : {}),
    ...(href ? { href } : {}),
    ...(alt ? { alt } : {}),
    ...(caption ? { description: caption } : {}),
    ...(dims ? { width: dims.width, height: dims.height } : {}),
    ...(attachmentId ? { attachmentId } : {}),
  };
}

/* ─────────────────────────────────────────────────────────────────────────
 * Prefetch helper
 * ───────────────────────────────────────────────────────────────────────── */

function hasAnyEligibleImage(): boolean {
  const surfaces = [
    BODY_SELECTOR,
    COMMENTS_SELECTOR,
    REPLY_POPUP_SELECTOR,
    PARAGRAPH_PANEL_SELECTOR,
  ];
  for (const selector of surfaces) {
    const root = document.querySelector(selector);
    if (!root) continue;
    for (const img of Array.from(
      root.querySelectorAll<HTMLImageElement>("img"),
    )) {
      if (isEligible(img)) return true;
    }
  }
  return false;
}
