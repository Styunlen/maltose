import type { BlockRendererProps } from "@lib/blocks/types";
import LazyImage from "@/components/LazyImage";
import { readAttr, readClasses } from "./html-utils";
import { markScriptsForRerun } from "@/lib/wp-html";

interface MediaTextParts {
  classes: string[];
  src: string;
  alt: string;
  contentHtml: string;
}

/**
 * CoreMediaText has no fragment yet, so every layout decision comes from the
 * `renderedHtml` class list + the embedded media/content markup.
 */
function parseMediaText(html: string): MediaTextParts {
  const root = /<div\b([^>]*)>/i.exec(html);
  const classes = root ? readClasses(root[1]) : [];
  const img = /<img\b([^>]*)>/i.exec(html);
  const src = (img && readAttr(img[1], "src")) || "";
  const alt = (img && readAttr(img[1], "alt")) || "";

  let contentHtml = "";
  const marker = html.indexOf("wp-block-media-text__content");
  if (marker >= 0) {
    const openEnd = html.indexOf(">", marker);
    const close = html.lastIndexOf("</div>");
    if (openEnd >= 0) {
      contentHtml = html.slice(openEnd + 1, close > openEnd ? close : undefined);
    }
  }

  return { classes, src, alt, contentHtml };
}

export default function CoreMediaText({
  block,
  className,
}: BlockRendererProps) {
  const { classes, src, alt, contentHtml } = parseMediaText(
    block.renderedHtml || "",
  );

  const mediaOnRight = classes.includes("has-media-on-the-right");
  const stacked = classes.includes("is-stacked-on-mobile");
  const valign =
    classes
      .find((name) => name.startsWith("is-vertically-aligned-"))
      ?.replace("is-vertically-aligned-", "") || "top";

  const alignClass =
    valign === "center"
      ? "items-center"
      : valign === "bottom"
        ? "items-end"
        : "items-start";

  const layoutClass = stacked
    ? "grid grid-cols-1 gap-6 md:grid-cols-2"
    : "grid grid-cols-2 gap-6";

  const mediaOrder = mediaOnRight
    ? stacked
      ? "md:order-2"
      : "order-2"
    : "";

  const wrapperClass = Array.from(
    new Set(
      [className, ...classes, "wp-block-media-text", layoutClass, alignClass].filter(
        Boolean,
      ),
    ),
  ).join(" ");

  return (
    <div className={wrapperClass}>
      {src && (
        <figure
          className={[
            "wp-block-media-text__media",
            "m-0",
            "min-w-0",
            mediaOrder,
          ]
            .filter(Boolean)
            .join(" ")}
        >
          <LazyImage
            src={src}
            alt={alt}
            className="wp-block-media-text__img h-auto w-full rounded-xl object-cover"
          />
        </figure>
      )}
      <div
        className={[
          "wp-block-media-text__content",
          "min-w-0",
          "text-[1.02rem]",
          "leading-[1.8]",
        ].join(" ")}
        dangerouslySetInnerHTML={{ __html: markScriptsForRerun(contentHtml) }}
      />
    </div>
  );
}

CoreMediaText.displayName = "CoreMediaText";
