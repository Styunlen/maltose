<template>
  <view :class="['block', 'block-video', extraClass]">
    <video
      v-if="src"
      class="video"
      :src="src"
      :poster="poster"
      :controls="controls"
      :autoplay="autoplay"
      :loop="loop"
      :muted="muted"
      :initial-time="initialTime"
      object-fit="contain"
      show-progress
      show-fullscreen-btn
      show-center-play-btn
      enable-progress-gesture
      @timeupdate="onTimeUpdate"
      @ended="onEnded"
    />
    <rich-text v-else :nodes="block.renderedHtml || ''" />
    <view v-if="caption" class="video-caption">
      <rich-text :nodes="caption" />
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed } from "vue";
import type { SupportedBlock, VideoBlock } from "@maltose/blocks";

defineOptions({ name: "CoreVideo" });

const props = defineProps<{ block: SupportedBlock; extraClass?: string }>();

const POSITION_PREFIX = "maltose.video.pos.";

/** Stable storage key per video source (storage keys are length-limited). */
function hashKey(value: string): string {
  let hash = 5381;
  for (let i = 0; i < value.length; i += 1) {
    hash = ((hash << 5) + hash + value.charCodeAt(i)) >>> 0;
  }
  return hash.toString(36);
}

const attrs = computed(() => (props.block as VideoBlock).attributes);
const src = computed(() => attrs.value.src || "");
const poster = computed(() => attrs.value.poster || "");
const caption = computed(() => attrs.value.caption || "");
// `controls` defaults to true on the native component, so only an explicit
// false disables it; the rest are opt-in.
const controls = computed(() => attrs.value.controls !== false);
const autoplay = computed(() => attrs.value.autoplay === true);
const loop = computed(() => attrs.value.loop === true);
const muted = computed(() => attrs.value.muted === true);

// Resume where the viewer stopped last time (the closest equivalent of
// Artplayer's auto playback memory, which the native component lacks).
const initialTime = computed(() => {
  if (!src.value) return 0;
  try {
    const saved = Number(uni.getStorageSync(POSITION_PREFIX + hashKey(src.value)));
    return Number.isFinite(saved) && saved > 0 ? saved : 0;
  } catch {
    return 0;
  }
});

let lastSavedAt = 0;

function onTimeUpdate(event: any) {
  const now = Date.now();
  if (now - lastSavedAt < 5000) return;
  lastSavedAt = now;
  const current = Number(event?.detail?.currentTime) || 0;
  if (!src.value || current <= 0) return;
  try {
    uni.setStorageSync(POSITION_PREFIX + hashKey(src.value), current);
  } catch {
    // Storage is best-effort; playback must never break on it.
  }
}

function onEnded() {
  if (!src.value) return;
  try {
    uni.removeStorageSync(POSITION_PREFIX + hashKey(src.value));
  } catch {
    // ignore
  }
}
</script>
