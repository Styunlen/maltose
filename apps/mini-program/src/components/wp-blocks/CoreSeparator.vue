<template>
  <view :class="['block', 'separator', extraClass]" />
</template>

<script setup lang="ts">
import type { SupportedBlock } from "@maltose/blocks";

defineOptions({ name: "CoreSeparator" });

defineProps<{ block: SupportedBlock; extraClass?: string }>();
</script>
