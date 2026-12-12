<template>
  <view :class="['block', extraClass]">
    <rich-text :nodes="content" />
  </view>
</template>

<script setup lang="ts">
import { computed } from "vue";
import type { SupportedBlock } from "@maltose/blocks";

defineOptions({ name: "CoreHtml" });

const props = defineProps<{ block: SupportedBlock; extraClass?: string }>();

const content = computed(
  () => props.block.attributes?.content || props.block.renderedHtml || "",
);
</script>
