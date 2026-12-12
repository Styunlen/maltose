import * as React from "react";
import { LAZY_PLACEHOLDER } from "@/lib/lazy";

interface LazyImageProps
  extends Omit<
    React.ImgHTMLAttributes<HTMLImageElement>,
    "src" | "srcSet" | "loading" | "className"
  > {
  src: string;
  srcSet?: string;
  className?: string;
}

/** WordPress resized filenames encode the target size: image-1024x683.jpg */
function dimensionsFromUrl(
  src: string,
): { width: number; height: number } | undefined {
  const match =
    /-(\d{2,5})x(\d{2,5})(?:-[a-z0-9]+)?\.(?:avif|gif|jpe?g|png|webp)(?:[?#]|$)/i.exec(
      src,
    );
  if (!match) return undefined;
  return { width: Number(match[1]), height: Number(match[2]) };
}

function dimensionsFromProps(
  width: React.ImgHTMLAttributes<HTMLImageElement>["width"],
  height: React.ImgHTMLAttributes<HTMLImageElement>["height"],
): { width: number; height: number } | undefined {
  const w = Number(width);
  const h = Number(height);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
    return undefined;
  }
  return { width: w, height: h };
}

// React 内自建懒加载：SSR 输出与服务端完全一致的占位 img（src=占位 SVG、
// data-src=真实图），客户端用 IntersectionObserver 在进入视口时替换 src。
// 为什么自建：vanilla-lazyload 会在 React hydration 前修改 img 的
// src/class/data-ll-status，导致 hydration mismatch（见 ADR/记录）。React
// 组件自己管理 DOM 就能保证 SSR/客户端 HTML 一致。
export default function LazyImage({
  src,
  srcSet,
  className,
  alt = "",
  width,
  height,
  style,
  ...rest
}: LazyImageProps) {
  const ref = React.useRef<HTMLImageElement>(null);
  const [inView, setInView] = React.useState(false);
  const [imageLoaded, setImageLoaded] = React.useState(false);

  // Reserve the real aspect ratio before the image loads. The block's
  // width/height wins; older content without attributes falls back to the
  // size encoded in the WordPress filename, then to a 3:2 box for the
  // placeholder only. Matching width/height attributes keep the shrink-to-fit
  // figure at the same width before and after loading, so the document does
  // not reflow when the image arrives.
  const known = dimensionsFromProps(width, height) ?? dimensionsFromUrl(src);
  const fallback = !known && !imageLoaded ? { width: 1024, height: 683 } : undefined;
  const reserve = known ?? fallback;
  const aspectRatio = reserve
    ? `${reserve.width} / ${reserve.height}`
    : undefined;

  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setInView(true);
            observer.disconnect();
            break;
          }
        }
      },
      { rootMargin: "200px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const loaded = inView && imageLoaded;

  return (
    <img
      ref={ref}
      src={inView ? src : LAZY_PLACEHOLDER}
      srcSet={inView ? srcSet : undefined}
      data-src={src}
      alt={alt}
      width={width ?? reserve?.width}
      height={height ?? reserve?.height}
      style={{
        ...style,
        ...(aspectRatio ? { aspectRatio } : null),
      }}
      className={`${className ?? ""}${
        loaded ? " react-lazy-img--loaded" : " react-lazy-img--pending"
      }`}
      loading="lazy"
      onLoad={() => setImageLoaded(true)}
      {...rest}
    />
  );
}
