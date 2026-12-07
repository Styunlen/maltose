import { BlockRendererProps } from "@lib/blocks/types";
export default function CoreSpace({
  block,
  className,
  children,
}: BlockRendererProps) {
  const { spacerHeight: height } = block.attributes;
  const classNames = [className, "wp-block-spacer"].filter(Boolean).join(" ");
  return (
    <div className={classNames} style={{ height: height ? height : "1em" }}>
      {children}
    </div>
  );
}


CoreSpace.displayName = "CoreSpacer";
