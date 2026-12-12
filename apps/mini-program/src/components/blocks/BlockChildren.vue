<template>
  <view :class="['block', layoutClass]">
    <BlockRenderer
      v-for="child in blocks"
      :key="child.clientId"
      :block="child"
    />
  </view>
</template>

<script setup lang="ts">
import { computed } from "vue";
import type { SupportedBlock } from "@maltose/blocks";
import BlockRenderer from "../BlockRenderer.vue";

defineOptions({ name: "BlockChildren" });

const props = defineProps<{
  blocks: SupportedBlock[];
  layout?: "columns" | "buttons";
}>();

const layoutClass = computed(() => {
  if (props.layout === "columns") return "columns";
  if (props.layout === "buttons") return "block-buttons";
  return "";
});
</script>
