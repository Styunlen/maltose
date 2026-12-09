<template>
  <view :class="['block', extraClass]">
    <view :class="['heading', headingClass]">
      <rich-text :nodes="content" />
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed } from "vue";
import type { HeadingBlock, SupportedBlock } from "@maltose/blocks";

defineOptions({ name: "CoreHeading" });

const props = defineProps<{ block: SupportedBlock; extraClass?: string }>();

const attrs = computed(() => (props.block as HeadingBlock).attributes);
const headingClass = computed(() => `h${attrs.value.level || 2}`);
const content = computed(
  () => attrs.value.content || props.block.renderedHtml || "",
);
</script>
