<template>
  <view
    :class="[
      'block-button',
      url ? '' : 'block-button--disabled',
      extraClass,
    ]"
    @click="onTap"
  >
    <rich-text class="block-button__text" :nodes="text" />
  </view>
</template>

<script setup lang="ts">
import { computed } from "vue";
import type { ButtonBlock, SupportedBlock } from "@maltose/blocks";

defineOptions({ name: "CoreButton" });

const props = defineProps<{ block: SupportedBlock; extraClass?: string }>();

const attrs = computed(() => (props.block as ButtonBlock).attributes);
const text = computed(() => attrs.value.text || "");
const url = computed(() => attrs.value.url || "");

// Mini-programs cannot open arbitrary URLs; the button copies the link so the
// reader can paste it in a browser.
function onTap() {
  if (!url.value) return;
  uni.setClipboardData({
    data: url.value,
    success: () => uni.showToast({ title: "链接已复制", icon: "none" }),
  });
}
</script>
