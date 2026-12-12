<template>
  <view :class="['block', 'block-image', extraClass]">
    <image
      v-if="attrs.url"
      class="image"
      :src="attrs.url"
      mode="widthFix"
      lazy-load
    />
    <view v-if="attrs.caption" class="caption">
      <rich-text :nodes="attrs.caption" />
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed } from "vue";
import type { ImageBlock, SupportedBlock } from "@maltose/blocks";

defineOptions({ name: "CoreImage" });

const props = defineProps<{ block: SupportedBlock; extraClass?: string }>();

const attrs = computed(() => (props.block as ImageBlock).attributes);
</script>
