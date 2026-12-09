<template>
  <view :class="['block', extraClass]">
    <template v-if="allCollapse">
      <view v-for="(item, index) in collapses" :key="index" class="shortcode-collapse">
        <view class="shortcode-collapse__header" @click="toggle(index)">
          <text class="shortcode-collapse__title">{{ item.title }}</text>
          <text class="shortcode-collapse__icon">{{ isOpen(index) ? "−" : "+" }}</text>
        </view>
        <view v-if="isOpen(index)" class="shortcode-collapse__body">
          <template v-for="(segment, segmentIndex) in item.segments" :key="segmentIndex">
            <CodeBlock
              v-if="segment.type === 'code'"
              :code="segment.value"
              :lang-hint="'language-' + (segment.lang || 'plaintext')"
            />
            <view v-else class="shortcode-html">
              <rich-text :nodes="segment.value" />
            </view>
          </template>
        </view>
      </view>
    </template>

    <rich-text v-else :nodes="raw || block.renderedHtml || ''" />
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import type { SupportedBlock } from "@maltose/blocks";
import { parseContentWithCode, parseShortcodes } from "@maltose/core/shortcodes";
import CodeBlock from "../blocks/CodeBlock.vue";

defineOptions({ name: "CoreShortcode" });

const props = defineProps<{ block: SupportedBlock; extraClass?: string }>();

const raw = computed(
  () => props.block.attributes?.content || props.block.renderedHtml || "",
);

const parsed = computed(() => parseShortcodes(raw.value));

// Only mixed-content-free collapse groups are rendered as panels; anything
// else (unknown shortcode, partial markup) falls back to the raw HTML.
const allCollapse = computed(
  () => parsed.value.length > 0 && parsed.value.every((item) => item.tag === "collapse"),
);

const collapses = computed(() =>
  parsed.value.map((item) => ({
    title: item.attrs.title || "展开查看",
    segments: parseContentWithCode(item.content),
  })),
);

const opened = ref<Record<number, boolean>>({});

function isOpen(index: number): boolean {
  return opened.value[index] === true;
}

function toggle(index: number) {
  opened.value = { ...opened.value, [index]: !isOpen(index) };
}
</script>
