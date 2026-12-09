<template>
  <view :class="['block', 'block-audio', extraClass]">
    <view v-if="src && !failed" class="audio-card">
      <view
        :class="['audio-action', playing ? 'audio-action--playing' : '']"
        hover-class="audio-action--pressed"
        @click="toggle"
      >{{ playing ? "暂停" : "播放" }}</view>

      <view class="audio-body">
        <view class="audio-top">
          <text class="audio-title">音频</text>
          <text class="audio-time">{{ currentLabel }}</text>
        </view>
        <view class="audio-track">
          <view class="audio-track__fill" :style="{ width: progress + '%' }" />
        </view>
      </view>
    </view>

    <view v-else class="audio-fallback">
      <text class="audio-fallback__text">{{ src ? "音频暂时无法播放" : "音频地址缺失" }}</text>
      <view class="audio-copy" hover-class="audio-copy--pressed" @click="copyLink">复制音频链接</view>
    </view>

    <view v-if="caption" class="audio-caption">
      <rich-text :nodes="caption" />
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import type { SupportedBlock } from "@maltose/blocks";
import { decodeEntities, readAttr } from "./html-utils";

defineOptions({ name: "CoreAudio" });

const props = defineProps<{ block: SupportedBlock; extraClass?: string }>();

interface AudioParts {
  src: string;
  caption: string;
}

function parseAudio(html: string): AudioParts {
  const audio = /<audio\b([^>]*)>/i.exec(html);
  const figcaption = /<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>/i.exec(html);
  return {
    src: decodeEntities((audio && readAttr(audio[1], "src")) || ""),
    caption: figcaption?.[1]?.trim() || "",
  };
}

const parts = computed(() => {
  const parsed = parseAudio(props.block.renderedHtml || "");
  const attrs = (props.block.attributes || {}) as any;
  return {
    src: parsed.src || attrs.src || "",
    caption: parsed.caption || attrs.caption || "",
  };
});

const src = computed(() => parts.value.src);
const caption = computed(() => parts.value.caption);

const context = ref<UniApp.InnerAudioContext | null>(null);
const playing = ref(false);
const current = ref(0);
const duration = ref(0);
const failed = ref(false);

const progress = computed(() => {
  if (!duration.value || duration.value <= 0) return 0;
  return Math.min(100, (current.value / duration.value) * 100);
});

const currentLabel = computed(() => {
  const total = duration.value > 0 ? formatTime(duration.value) : "--:--";
  return `${formatTime(current.value)} / ${total}`;
});

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const minutes = Math.floor(seconds / 60);
  const rest = Math.floor(seconds % 60);
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}

function setupContext() {
  if (!src.value) return;
  try {
    const ctx = uni.createInnerAudioContext();
    ctx.src = src.value;
    ctx.onPlay(() => {
      playing.value = true;
      if (ctx.duration > 0) duration.value = ctx.duration;
    });
    ctx.onPause(() => {
      playing.value = false;
    });
    ctx.onStop(() => {
      playing.value = false;
      current.value = 0;
    });
    ctx.onEnded(() => {
      playing.value = false;
      current.value = 0;
    });
    ctx.onTimeUpdate(() => {
      current.value = ctx.currentTime || 0;
      if (ctx.duration > 0 && Number.isFinite(ctx.duration)) {
        duration.value = ctx.duration;
      }
    });
    ctx.onCanplay(() => {
      if (ctx.duration > 0 && Number.isFinite(ctx.duration)) {
        duration.value = ctx.duration;
      }
    });
    ctx.onError(() => {
      failed.value = true;
      playing.value = false;
    });
    context.value = ctx;
  } catch {
    failed.value = true;
  }
}

function toggle() {
  if (!src.value || failed.value) return;
  if (!context.value) setupContext();
  const ctx = context.value;
  if (!ctx) return;
  if (playing.value) {
    ctx.pause();
  } else {
    ctx.play();
  }
}

function copyLink() {
  if (!src.value) {
    uni.showToast({ title: "没有可复制的音频链接", icon: "none" });
    return;
  }
  uni.setClipboardData({ data: src.value });
}

onMounted(() => {
  setupContext();
});

onUnmounted(() => {
  if (context.value) {
    try {
      context.value.destroy();
    } catch {
      // Already destroyed by the platform.
    }
    context.value = null;
  }
});
</script>

<style>
.audio-card {
  display: flex;
  align-items: center;
  padding: 24rpx;
  background: var(--c-bg);
  border: 1rpx solid var(--c-border);
  border-radius: var(--r-card);
}

.audio-action {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 104rpx;
  height: 64rpx;
  font-size: 22rpx;
  font-weight: 600;
  line-height: 1;
  color: var(--c-primary-ink);
  background: var(--c-primary);
  border-radius: var(--r-pill);
}

.audio-action--playing {
  background: var(--c-mint-100);
  color: var(--c-mint-700);
}

.audio-action--pressed {
  opacity: 0.72;
}

.audio-body {
  flex: 1;
  min-width: 0;
  margin-left: 24rpx;
}

.audio-top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
}

.audio-title {
  font-size: 26rpx;
  font-weight: 600;
  color: var(--c-fg);
}

.audio-time {
  font-size: 22rpx;
  color: var(--c-fg-subtle);
}

.audio-track {
  height: 4rpx;
  margin-top: 14rpx;
  overflow: hidden;
  background: var(--c-border);
  border-radius: var(--r-pill);
}

.audio-track__fill {
  height: 100%;
  background: var(--c-primary);
  border-radius: var(--r-pill);
  transition: width 0.2s linear;
}

.audio-fallback {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 24rpx;
  background: var(--c-surface);
  border: 1rpx solid var(--c-border);
  border-radius: var(--r-card);
}

.audio-fallback__text {
  font-size: 24rpx;
  color: var(--c-fg-muted);
}

.audio-copy {
  flex-shrink: 0;
  margin-left: 16rpx;
  padding: 12rpx 24rpx;
  font-size: 22rpx;
  font-weight: 600;
  color: var(--c-mint-700);
  background: var(--c-bg);
  border: 1rpx solid var(--c-border);
  border-radius: var(--r-pill);
}

.audio-copy--pressed {
  background: var(--c-mint-50);
}

.audio-caption {
  margin-top: 12rpx;
  font-size: 22rpx;
  line-height: 1.6;
  color: var(--c-fg-subtle);
  text-align: center;
}
</style>
