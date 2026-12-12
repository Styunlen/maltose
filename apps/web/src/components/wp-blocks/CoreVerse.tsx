import type { BlockRendererProps } from "@lib/blocks/types";
import { decodeEntities, htmlToText, readClasses } from "./html-utils";

/**
 * CoreVerse only arrives as `renderedHtml` (no fragment): pull the `<pre>`
 * text back out, keep the WordPress classes, and normalise the typography so
 * the poem does not fall back to the browser's small monospace default.
 */
function parseVerse(html: string): { text: string; classes: string[] } {
  const pre = /<pre\b([^>]*)>([\s\S]*?)<\/pre>/i.exec(html);
  if (!pre) {
    return { text: decodeEntities(htmlToText(html)).trim(), classes: [] };
  }
  return {
    text: decodeEntities(htmlToText(pre[2])),
    classes: readClasses(pre[1]),
  };
}

function sizeClass(classes: string[]): string {
  if (classes.includes("has-small-font-size")) return "text-[0.9rem]";
  if (classes.includes("has-large-font-size")) return "text-[1.2rem]";
  if (classes.includes("has-huge-font-size")) return "text-[1.45rem]";
  if (classes.includes("has-medium-font-size")) return "text-[1.06rem]";
  return "text-[1.02rem]";
}

function alignStyle(classes: string[]): "left" | "center" | "right" {
  if (classes.includes("has-text-align-center")) return "center";
  if (classes.includes("has-text-align-right")) return "right";
  return "left";
}

export default function CoreVerse({ block, className }: BlockRendererProps) {
  const { text, classes } = parseVerse(block.renderedHtml || "");
  if (!text.trim()) return null;

  const verseClass = Array.from(
    new Set(
      [
        className,
        ...classes,
        "wp-block-verse",
        "m-0",
        "whitespace-pre-wrap",
        "break-words",
        "font-sans",
        "leading-[1.9]",
        "tracking-[0.02em]",
        "text-foreground/90",
        sizeClass(classes),
      ].filter(Boolean),
    ),
  ).join(" ");

  return (
    <pre className={verseClass} style={{ textAlign: alignStyle(classes) }}>
      {text}
    </pre>
  );
}

CoreVerse.displayName = "CoreVerse";
