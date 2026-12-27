import { useCallback, useEffect, useRef, useState } from "react";
import useEmblaCarousel from "@animate-ui/react/primitives/carousel";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { formatPostDate } from "@maltose/core/time";
import { messages as content } from "@/lib/i18n/content";
import { localizedHref } from "@/lib/i18n";
import { LAZY_PLACEHOLDER } from "@lib/lazy";
import styles from "./StickyCarousel.module.css";

interface StickyPost {
  title: string;
  uri: string;
  date: string;
  excerpt: string;
  content?: string;
  commentCount?: number;
  viewCount?: number;
  categories?: { nodes: Array<{ name: string; uri: string }> };
  tags?: { nodes: Array<{ name: string; uri: string }> };
  featuredImage?: {
    node: {
      sourceUrl: string;
      srcSet: string;
      altText: string;
    };
  };
}

interface Props {
  posts: StickyPost[];
}

// Helper: extract first image from content
function firstImageFromContent(content?: string): string {
  if (!content) return "";
  const m = content.match(/<img[^>]+src=["']([^"']+)["']/i);
  return m?.[1] ?? "";
}

// Static options keep Embla's instance stable across React re-renders.
const EMBLA_OPTIONS = {
  loop: true,
  align: "start" as const,
  watchDrag: false,
  duration: 30,
};

export default function StickyCarousel({ posts }: Props) {
  const [viewportRef, emblaApi] = useEmblaCarousel(EMBLA_OPTIONS);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const autoplayRef = useRef<number | null>(null);

  const enrichedPosts = posts.map((post) => ({
    ...post,
    _imgUrl:
      post.featuredImage?.node?.sourceUrl ||
      firstImageFromContent(post.content) ||
      "",
  }));

  const hasPosts = enrichedPosts.length > 0;

  const stopAutoplay = useCallback(() => {
    if (autoplayRef.current !== null) {
      window.clearInterval(autoplayRef.current);
      autoplayRef.current = null;
    }
  }, []);

  const startAutoplay = useCallback(() => {
    stopAutoplay();
    if (!emblaApi || enrichedPosts.length < 2) return;
    autoplayRef.current = window.setInterval(() => {
      emblaApi.scrollNext();
    }, 5000);
  }, [emblaApi, enrichedPosts.length, stopAutoplay]);

  useEffect(() => {
    if (hovered || focused) {
      stopAutoplay();
      return stopAutoplay;
    }
    startAutoplay();
    return stopAutoplay;
  }, [focused, hovered, startAutoplay, stopAutoplay]);

  useEffect(() => {
    if (!emblaApi) return;
    const update = () => setSelectedIndex(emblaApi.selectedScrollSnap());
    update();
    emblaApi.on("select", update);
    emblaApi.on("reInit", update);
    return () => {
      emblaApi.off("select", update);
      emblaApi.off("reInit", update);
    };
  }, [emblaApi]);

  if (!hasPosts) return null;

  return (
    <section
      className={styles.carouselSection}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={(event) => {
        // Only keyboard-origin focus pauses autoplay; a mouse click leaves
        // focus on the arrow button and should not stop autoplay forever.
        if (
          event.target instanceof HTMLElement &&
          event.target.matches(":focus-visible")
        ) {
          setFocused(true);
        }
      }}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setFocused(false);
        }
      }}
    >
      <div className={styles.carouselHeader}>
        <span className={styles.pinBadge} aria-hidden="true">
          📌
        </span>
        <h2 className={styles.carouselTitle}>{content.t("pinnedRecommendations")}</h2>
      </div>

      <div className={styles.carouselViewport} ref={viewportRef}>
        <div className={styles.carouselTrack} id="sticky-carousel">
          {enrichedPosts.map((post, i) => (
            <a
              key={post.uri || i}
              href={localizedHref(post.uri)}
              className={styles.carouselSlide}
            >
              <div className={styles.carouselImageWrap}>
                {post._imgUrl ? (
                  <img
                    src={LAZY_PLACEHOLDER}
                    data-src={post._imgUrl}
                    data-srcset={post.featuredImage?.node?.srcSet || undefined}
                    className={`${styles.carouselImage} lazy-img`}
                  />
                ) : (
                  <div className={styles.carouselPlaceholder} />
                )}

                {/* Static overlay: title, category, date */}
                <div className={styles.carouselOverlay}>
                  <div className={styles.carouselContent}>
                    {post.categories?.nodes?.[0] && (
                      <span className={styles.carouselCat}>
                        {post.categories.nodes[0].name}
                      </span>
                    )}
                    <h3 className={styles.carouselSlideTitle}>{post.title}</h3>
                    <time className={styles.carouselDate}>
                      {formatPostDate(post.date)}
                    </time>
                  </div>
                </div>

                {/* Hover overlay: comment count + tags (like PostCard) */}
                <div className={styles.hoverOverlay}>
                  <div className={styles.hoverContent}>
                    <div className={styles.hoverStats}>
                      <span className={styles.hoverStat}>
                        <svg
                          className={styles.statIcon}
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                        </svg>
                        {content.t((post.commentCount ?? 0) === 1 ? "commentLabelOne" : "commentLabel", { count: post.commentCount ?? 0 })}
                      </span>
                      <span className={styles.hoverStat}>
                        <svg
                          className={styles.statIcon}
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" />
                        </svg>
                        <span>{content.t((post.viewCount ?? 0) === 1 ? "viewCountOne" : "viewCount", { count: post.viewCount ?? 0 })}</span>
                      </span>
                    </div>
                    {post.tags?.nodes?.length ? (
                      <div className={styles.hoverTags}>
                        {post.tags.nodes.map((tag, tagIndex) => (
                          <span
                            key={`${tag.uri || tag.name}-${tagIndex}`}
                            className={styles.tagPill}
                          >
                            {tag.name}
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
            </a>
          ))}
        </div>
        {enrichedPosts.length > 1 && (
          <>
            <button
              type="button"
              className={`${styles.carouselArrow} ${styles.carouselArrowPrev}`}
              aria-label={content.t("carouselPrevious")}
              title={content.t("carouselPrevious")}
              aria-controls="sticky-carousel"
              onClick={() => emblaApi?.scrollPrev()}
            >
              <ChevronLeft aria-hidden="true" />
            </button>
            <button
              type="button"
              className={`${styles.carouselArrow} ${styles.carouselArrowNext}`}
              aria-label={content.t("carouselNext")}
              title={content.t("carouselNext")}
              aria-controls="sticky-carousel"
              onClick={() => emblaApi?.scrollNext()}
            >
              <ChevronRight aria-hidden="true" />
            </button>
          </>
        )}
      </div>

      <div className={styles.carouselDots} id="carousel-dots">
        {enrichedPosts.map((post, i) => (
          <button
            key={post.uri || i}
            type="button"
            className={`${styles.carouselDot}${i === selectedIndex ? ` ${styles.active}` : ""}`}
            data-index={i}
            aria-label={content.t("carouselSlideLabel", { index: i + 1 })}
            aria-current={i === selectedIndex ? "true" : undefined}
            onClick={() => emblaApi?.scrollTo(i)}
          />
        ))}
      </div>
    </section>
  );
}
