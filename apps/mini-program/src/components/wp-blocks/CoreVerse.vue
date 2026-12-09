<template>
  <view :class="['block', 'block-verse', extraClass]">
    <text
      v-if="verse.text"
      class="verse"
      :class="sizeClass"
      :style="{ textAlign: align }"
    >{{ verse.text }}</text>
    <rich-text v-else :nodes="block.renderedHtml || ''" />
  </view>
</template>

<script setup lang="ts">
import { computed } from "vue";
import type { SupportedBlock } from "@maltose/blocks";
import { decodeEntities, htmlToText, readClasses } from "./html-utils";

defineOptions({ name: "CoreVerse" });

const props = defineProps<{ block: SupportedBlock; extraClass?: string }>();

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

const verse = computed(() =>
  parseVerse(props.block.renderedHtml || props.block.attributes?.content || ""),
);

const align = computed(() => {
  const classes = verse.value.classes;
  if (classes.includes("has-text-align-center")) return "center";
  if (classes.includes("has-text-align-right")) return "right";
  return "left";
});

const sizeClass = computed(() => {
  const classes = verse.value.classes;
  if (classes.includes("has-small-font-size")) return "verse--sm";
  if (classes.includes("has-large-font-size")) return "verse--lg";
  if (classes.includes("has-huge-font-size")) return "verse--xl";
  return "verse--md";
});
</script>

<style>
.verse {
  display: block;
  padding: 8rpx 0;
  font-size: 30rpx;
  line-height: 1.9;
  letter-spacing: 0.04em;
  color: var(--c-fg);
  white-space: pre-wrap;
  word-break: break-word;
}

.verse--sm {
  font-size: 26rpx;
}

.verse--md {
  font-size: 30rpx;
}

.verse--lg {
  font-size: 34rpx;
}

.verse--xl {
  font-size: 44rpx;
}
</style>
