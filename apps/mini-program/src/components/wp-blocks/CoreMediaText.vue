<template>
  <view
    :class="[
      'block',
      'block-media-text',
      extraClass,
      stacked ? 'media-text--stacked' : '',
      mediaOnRight && !stacked ? 'media-text--right' : '',
    ]"
    :style="{ alignItems: stacked ? 'stretch' : align }"
  >
    <view v-if="src" class="media-text__media">
      <image class="media-text__img" :src="src" mode="widthFix" lazy-load />
    </view>

    <view v-if="contentHtml" class="media-text__content">
      <rich-text :nodes="contentHtml" />
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed } from "vue";
import type { SupportedBlock } from "@maltose/blocks";
import { readAttr, readClasses } from "./html-utils";

defineOptions({ name: "CoreMediaText" });

const props = defineProps<{ block: SupportedBlock; extraClass?: string }>();

interface MediaTextParts {
  classes: string[];
  src: string;
  contentHtml: string;
}

function parseMediaText(html: string): MediaTextParts {
  const root = /<div\b([^>]*)>/i.exec(html);
  const classes = root ? readClasses(root[1]) : [];
  const img = /<img\b([^>]*)>/i.exec(html);
  const src = (img && readAttr(img[1], "src")) || "";

  let contentHtml = "";
  const marker = html.indexOf("wp-block-media-text__content");
  if (marker >= 0) {
    const openEnd = html.indexOf(">", marker);
    const close = html.lastIndexOf("</div>");
    if (openEnd >= 0) {
      contentHtml = html.slice(openEnd + 1, close > openEnd ? close : undefined);
    }
  }

  return { classes, src, contentHtml: contentHtml.trim() };
}

const parts = computed(() => parseMediaText(props.block.renderedHtml || ""));
const classes = computed(() => parts.value.classes);
const src = computed(() => parts.value.src);
const contentHtml = computed(() => parts.value.contentHtml);

const mediaOnRight = computed(() =>
  classes.value.includes("has-media-on-the-right"),
);
const stacked = computed(() =>
  classes.value.includes("is-stacked-on-mobile"),
);
const align = computed(() => {
  const vertical =
    classes.value
      .find((name) => name.startsWith("is-vertically-aligned-"))
      ?.replace("is-vertically-aligned-", "") || "top";
  if (vertical === "center") return "center";
  if (vertical === "bottom") return "flex-end";
  return "flex-start";
});
</script>

<style>
.block-media-text {
  display: flex;
  flex-direction: row;
}

.media-text--right {
  flex-direction: row-reverse;
}

.media-text--stacked {
  flex-direction: column;
}

.media-text__media {
  flex-shrink: 0;
  width: 44%;
  min-width: 0;
}

.media-text__img {
  display: block;
  width: 100%;
  border-radius: var(--r-sm);
}

.media-text__content {
  flex: 1;
  min-width: 0;
  margin-left: 24rpx;
  font-size: 30rpx;
  line-height: 1.8;
  color: var(--c-fg);
}

.media-text--right .media-text__content {
  margin-right: 24rpx;
  margin-left: 0;
}

.media-text--stacked .media-text__media {
  width: 100%;
}

.media-text--stacked .media-text__content {
  width: 100%;
  margin-top: 24rpx;
  margin-right: 0;
  margin-left: 0;
}
</style>
