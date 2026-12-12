<template>
  <view v-if="prev || next" class="adj">
    <view class="adj__head">
      <view class="adj__mark" />
      <text class="adj__title">继续阅读</text>
    </view>

    <view
      v-if="prev"
      class="adj__card"
      hover-class="adj__card--pressed"
      :hover-stay-time="60"
      @click="go(prev.databaseId)"
    >
      <text class="adj__dir">← 上一篇</text>
      <text class="adj__name">{{ prev.title }}</text>
    </view>

    <view
      v-if="next"
      class="adj__card"
      hover-class="adj__card--pressed"
      :hover-stay-time="60"
      @click="go(next.databaseId)"
    >
      <text class="adj__dir">下一篇 →</text>
      <text class="adj__name">{{ next.title }}</text>
    </view>
  </view>
</template>

<script setup lang="ts">
import type { AdjacentPost } from "@/api/article";

const props = defineProps<{
  prev?: AdjacentPost | null;
  next?: AdjacentPost | null;
}>();

const emit = defineEmits<{ navigate: [id: number] }>();

function go(id: number) {
  emit("navigate", id);
}
</script>

<style>
.adj__head {
  display: flex;
  align-items: center;
  margin-bottom: 20rpx;
}

.adj__mark {
  width: 10rpx;
  height: 10rpx;
  margin-right: 12rpx;
  border-radius: 3rpx;
  background: var(--c-primary);
}

.adj__title {
  font-size: 26rpx;
  font-weight: 700;
  color: var(--c-fg);
}

.adj__card {
  display: flex;
  flex-direction: column;
  margin-bottom: 16rpx;
  padding: 24rpx 28rpx;
  background: var(--c-bg);
  border: 1rpx solid var(--c-border);
  border-radius: var(--r-card);
}

.adj__card--pressed {
  background: var(--c-surface);
}

.adj__dir {
  font-size: 22rpx;
  font-weight: 600;
  color: var(--c-fg-subtle);
}

.adj__name {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  margin-top: 8rpx;
  overflow: hidden;
  font-size: 30rpx;
  font-weight: 600;
  line-height: 1.45;
  color: var(--c-fg);
  word-break: break-word;
}
</style>
