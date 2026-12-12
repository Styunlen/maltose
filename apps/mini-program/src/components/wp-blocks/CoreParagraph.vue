<template>
  <view :class="['block', 'block-paragraph', extraClass]">
    <rich-text :nodes="content" />
  </view>
</template>

<script setup lang="ts">
import { computed } from "vue";
import type { ParagraphBlock, SupportedBlock } from "@maltose/blocks";

defineOptions({ name: "CoreParagraph" });

const props = defineProps<{ block: SupportedBlock; extraClass?: string }>();

const attrs = computed(() => (props.block as ParagraphBlock).attributes);
const content = computed(
  () => attrs.value.content || props.block.renderedHtml || "",
);
</script>
