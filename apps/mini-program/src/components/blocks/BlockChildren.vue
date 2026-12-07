<template>
  <view :class="['block', columns ? 'columns' : '']">
    <BlockRenderer
      v-for="child in blocks"
      :key="child.clientId"
      :block="child"
    />
  </view>
</template>

<script setup lang="ts">
import type { SupportedBlock } from "@maltose/blocks";
import BlockRenderer from "../block-renderer/block-renderer.vue";

defineOptions({ name: "BlockChildren" });
defineProps<{ blocks: SupportedBlock[]; columns?: boolean }>();
</script>
