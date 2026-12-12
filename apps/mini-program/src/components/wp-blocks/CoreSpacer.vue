<template>
  <view :class="['block', extraClass]" :style="style" />
</template>

<script setup lang="ts">
import { computed } from "vue";
import type { SupportedBlock } from "@maltose/blocks";

defineOptions({ name: "CoreSpacer" });

const props = defineProps<{ block: SupportedBlock; extraClass?: string }>();

const style = computed(() => {
  const attrs = props.block.attributes || {};
  return { height: attrs.spacerHeight || attrs.height || "1em" };
});
</script>
