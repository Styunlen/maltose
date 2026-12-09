<template>
  <view v-if="items.length" class="related">
    <view class="related__head">
      <view class="related__mark" />
      <text class="related__title">相关推荐</text>
    </view>

    <scroll-view scroll-x class="rail" :show-scrollbar="false">
      <view class="rail__inner">
        <view
          v-for="item in items"
          :key="item.databaseId"
          class="rcard"
          hover-class="rcard--pressed"
          :hover-stay-time="60"
          @click="go(item.databaseId)"
        >
          <image
            v-if="item.image"
            class="rcard__img"
            :src="item.image"
            mode="aspectFill"
            lazy-load
          />
          <view v-else class="rcard__img rcard__img--empty">
            <text class="rcard__empty-mark">✿</text>
          </view>

          <view class="rcard__body">
            <text class="rcard__name">{{ item.title }}</text>
            <text class="rcard__date">{{ formatPostDate(item.date) }}</text>
          </view>
        </view>
      </view>
    </scroll-view>
  </view>
</template>

<script setup lang="ts">
import { formatPostDate } from "@maltose/core/time";
import type { RelatedPost } from "@/api/article";

defineProps<{ items: RelatedPost[] }>();

const emit = defineEmits<{ navigate: [id: number] }>();

function go(id: number) {
  emit("navigate", id);
}
</script>

<style>
.related__head {
  display: flex;
  align-items: center;
  margin-bottom: 20rpx;
}

.related__mark {
  width: 10rpx;
  height: 10rpx;
  margin-right: 12rpx;
  border-radius: 3rpx;
  background: var(--c-primary);
}

.related__title {
  font-size: 26rpx;
  font-weight: 700;
  color: var(--c-fg);
}

/* Edge-to-edge rail: the page pads 32rpx, the cards can scroll to the bezel. */
.rail {
  width: auto;
  margin: 0 -32rpx;
  white-space: nowrap;
}

.rail__inner {
  display: inline-flex;
  padding: 0 32rpx 8rpx;
}

.rcard {
  display: inline-flex;
  flex-direction: column;
  width: 400rpx;
  margin-right: 20rpx;
  overflow: hidden;
  background: var(--c-bg);
  border: 1rpx solid var(--c-border);
  border-radius: var(--r-card);
  white-space: normal;
}

.rcard:last-child {
  margin-right: 0;
}

.rcard--pressed {
  background: var(--c-surface);
}

.rcard__img {
  display: block;
  width: 100%;
  height: 220rpx;
  background: var(--c-surface);
}

.rcard__img--empty {
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--c-mint-50);
}

.rcard__empty-mark {
  font-size: 44rpx;
  line-height: 1;
  color: var(--c-mint-700);
}

.rcard__body {
  padding: 18rpx 20rpx 20rpx;
}

.rcard__name {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  font-size: 26rpx;
  font-weight: 600;
  line-height: 1.45;
  color: var(--c-fg);
  word-break: break-word;
}

.rcard__date {
  display: block;
  margin-top: 10rpx;
  font-size: 22rpx;
  color: var(--c-fg-subtle);
}
</style>
