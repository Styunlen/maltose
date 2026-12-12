<template>
  <view :class="['block', 'block-embed', extraClass]">
    <view v-if="url" class="embed-card" @click="copyLink">
      <view class="embed-head">
        <text class="embed-domain">{{ domain }}</text>
        <text class="embed-action">复制链接</text>
      </view>
      <rich-text v-if="caption" class="embed-caption" :nodes="caption" />
      <text v-else class="embed-url">{{ url }}</text>
    </view>
    <rich-text v-else :nodes="block.renderedHtml || ''" />
  </view>
</template>

<script setup lang="ts">
import { computed } from "vue";
import type { EmbedBlock, SupportedBlock } from "@maltose/blocks";

defineOptions({ name: "CoreEmbed" });

const props = defineProps<{ block: SupportedBlock; extraClass?: string }>();

const attrs = computed(() => (props.block as EmbedBlock).attributes);
const url = computed(() => attrs.value.url || "");
const caption = computed(() => attrs.value.caption || "");
const domain = computed(() => {
  try {
    return new URL(url.value).host.replace(/^www\./, "");
  } catch {
    return url.value;
  }
});

function copyLink() {
  if (!url.value) return;
  uni.setClipboardData({
    data: url.value,
    success: () => uni.showToast({ title: "链接已复制", icon: "none" }),
  });
}
</script>
