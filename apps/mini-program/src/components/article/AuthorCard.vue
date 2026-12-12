<template>
  <view class="author">
    <view class="author__row">
      <view class="author__avatar">
        <text class="author__initial">{{ initial }}</text>
      </view>
      <view class="author__info">
        <text class="author__name">{{ title }}</text>
        <text v-if="description" class="author__bio">{{ description }}</text>
      </view>
    </view>

    <view class="author__actions">
      <button
        class="act act--primary"
        open-type="share"
        hover-class="act--pressed"
      >分享</button>
      <view
        class="act act--ghost"
        hover-class="act--pressed"
        @click="copyLink"
      >复制链接</view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed } from "vue";

const props = defineProps<{
  title: string;
  description?: string;
  link: string;
}>();

const initial = computed(() => props.title.trim().charAt(0) || "博");

function copyLink() {
  uni.setClipboardData({ data: props.link });
}
</script>

<style>
.author {
  padding: 28rpx;
  background: var(--c-bg);
  border: 1rpx solid var(--c-border);
  border-radius: var(--r-card);
}

.author__row {
  display: flex;
  align-items: center;
}

.author__avatar {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 104rpx;
  height: 104rpx;
  background: var(--c-mint-50);
  border: 3rpx solid var(--c-primary);
  border-radius: var(--r-pill);
}

.author__initial {
  font-size: 44rpx;
  font-weight: 800;
  line-height: 1;
  color: var(--c-fg);
}

.author__info {
  flex: 1;
  min-width: 0;
  margin-left: 24rpx;
}

.author__name {
  display: block;
  font-size: 30rpx;
  font-weight: 700;
  line-height: 1.4;
  color: var(--c-fg);
}

.author__bio {
  display: block;
  margin-top: 6rpx;
  font-size: 24rpx;
  line-height: 1.6;
  color: var(--c-fg-muted);
  word-break: break-word;
}

.author__actions {
  display: flex;
  margin-top: 24rpx;
}

.act {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  height: 72rpx;
  margin: 0;
  padding: 0;
  font-size: 26rpx;
  font-weight: 600;
  line-height: 1;
  border: 1rpx solid transparent;
  border-radius: var(--r-sm);
  transition: opacity 0.15s ease;
}

.act::after {
  border: 0;
}

.act + .act {
  margin-left: 16rpx;
}

.act--primary {
  background: var(--c-primary);
  color: var(--c-primary-ink);
}

.act--ghost {
  background: transparent;
  border-color: var(--c-border);
  color: var(--c-mint-700);
}

.act--pressed {
  opacity: 0.72;
}
</style>
