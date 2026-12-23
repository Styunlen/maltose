import type { BlockRendererProps } from "@lib/blocks/types";
import { messages as content } from "@/lib/i18n/content";
import { readAttr } from "./html-utils";
import { markScriptsForRerun } from "@/lib/wp-html";

function parseAudio(html: string): { src: string; caption: string } {
  const audio = /<audio\b([^>]*)>/i.exec(html);
  const figcaption = /<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>/i.exec(html);
  return {
    src: (audio && readAttr(audio[1], "src")) || "",
    caption: figcaption?.[1]?.trim() || "",
  };
}

export default function CoreAudio({ block, className }: BlockRendererProps) {
  const attrs = (block.attributes || {}) as any;
  const parsed = parseAudio(block.renderedHtml || "");
  const src = parsed.src || attrs.src || "";
  const caption = parsed.caption || attrs.caption || "";

  const figureClass = [className, "wp-block-audio", "m-0"]
    .filter(Boolean)
    .join(" ");

  return (
    <figure className={figureClass}>
      {src ? (
        <div className="rounded-xl border border-border/60 bg-muted/30 p-3">
          <audio
            controls
            preload="metadata"
            src={src}
            className="block w-full"
          />
        </div>
      ) : (
        <p className="m-0 text-sm text-muted-foreground">{content.t("missingAudioUrl")}</p>
      )}
      {caption && (
        <figcaption
          className="mt-2 text-center text-sm text-muted-foreground"
          dangerouslySetInnerHTML={{ __html: markScriptsForRerun(caption) }}
        />
      )}
    </figure>
  );
}

CoreAudio.displayName = "CoreAudio";
