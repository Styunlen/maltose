<template>
  <view :class="['block', 'block-list', extraClass]">
    <rich-text :nodes="content" />
  </view>
</template>

<script setup lang="ts">
import { computed } from "vue";
import type { ListBlock, SupportedBlock } from "@maltose/blocks";

defineOptions({ name: "CoreList" });

const props = defineProps<{ block: SupportedBlock; extraClass?: string }>();

const attrs = computed(() => (props.block as ListBlock).attributes);
const content = computed(
  () =>
    props.block.renderedHtml ||
    attrs.value.values ||
    attrs.value.content ||
    "",
);
</script>
