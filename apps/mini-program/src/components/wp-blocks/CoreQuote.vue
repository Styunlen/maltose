<template>
  <view :class="['block', 'block-quote', extraClass]">
    <rich-text :nodes="content" />
    <view v-if="attrs.citation" class="citation">
      <rich-text :nodes="attrs.citation" />
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed } from "vue";
import type { QuoteBlock, SupportedBlock } from "@maltose/blocks";

defineOptions({ name: "CoreQuote" });

const props = defineProps<{ block: SupportedBlock; extraClass?: string }>();

const attrs = computed(() => (props.block as QuoteBlock).attributes);
const content = computed(
  () => attrs.value.value || props.block.renderedHtml || "",
);
</script>
