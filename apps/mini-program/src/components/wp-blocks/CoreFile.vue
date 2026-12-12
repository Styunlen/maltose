<template>
  <view :class="['block', 'block-file', extraClass]">
    <view class="file-card">
      <text class="file-name">{{ fileName }}</text>
      <text v-if="showButton" class="file-action" @click="download">
        {{ buttonText }}
      </text>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed } from "vue";
import type { FileBlock, SupportedBlock } from "@maltose/blocks";

defineOptions({ name: "CoreFile" });

const DOC_EXTENSIONS = ["doc", "docx", "xls", "xlsx", "ppt", "pptx", "pdf"];

const props = defineProps<{ block: SupportedBlock; extraClass?: string }>();

const attrs = computed(() => (props.block as FileBlock).attributes);
const href = computed(() => attrs.value.href || "");
const fileName = computed(() => attrs.value.fileName || "文件");
const showButton = computed(() => attrs.value.showDownloadButton !== false);
const buttonText = computed(() => attrs.value.downloadButtonText || "下载");

function copyLink() {
  if (!href.value) return;
  uni.setClipboardData({
    data: href.value,
    success: () => uni.showToast({ title: "链接已复制", icon: "none" }),
    fail: () => uni.showToast({ title: "复制失败", icon: "none" }),
  });
}

function extensionOf(url: string): string {
  const path = url.split(/[?#]/)[0] || "";
  const index = path.lastIndexOf(".");
  return index >= 0 ? path.slice(index + 1).toLowerCase() : "";
}

// uni.openDocument only handles office/pdf files; anything else (zip, apk, …)
// falls back to copying the link.
function download() {
  if (!href.value) return;
  const ext = extensionOf(href.value);
  if (!DOC_EXTENSIONS.includes(ext)) {
    copyLink();
    return;
  }
  uni.downloadFile({
    url: href.value,
    success: (res) => {
      if (res.statusCode !== 200) {
        copyLink();
        return;
      }
      uni.openDocument({
        filePath: res.tempFilePath,
        showMenu: true,
        fail: copyLink,
      });
    },
    fail: copyLink,
  });
}
</script>
