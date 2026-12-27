<template>
  <view class="page">
    <view class="about-head">
      <text class="about-eyebrow">MALTOSE</text>
      <text class="about-title">关于</text>
      <text class="about-subtitle">Maltose 博客小程序 · 版本日志</text>
    </view>

    <view class="section">
      <view v-if="!versions.length" class="empty">
        <text class="empty-text">暂无版本日志</text>
      </view>
      <view v-else class="changelog-list">
        <view
          v-for="entry in versions"
          :key="entry.version"
          class="changelog-card"
        >
          <view class="changelog-card__head">
            <text class="changelog-version">v{{ entry.version }}</text>
            <text v-if="entry.date" class="changelog-date">{{ entry.date }}</text>
          </view>
          <text v-if="entry.title" class="changelog-title">{{ entry.title }}</text>
          <rich-text class="changelog-body" :nodes="entry.bodyHtml" />
        </view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { getMiniProgramChangelog } from "@/lib/changelog";

const versions = ref(getMiniProgramChangelog().versions);

onLoad(() => {
  versions.value = getMiniProgramChangelog().versions;
});
</script>

<style>
.page {
  min-height: 100vh;
  padding: 24rpx 32rpx 48rpx;
  background: var(--c-bg);
  box-sizing: border-box;
}

.about-head {
  padding: 24rpx 8rpx 32rpx;
}

.about-eyebrow {
  display: block;
  font-size: 22rpx;
  font-weight: 600;
  letter-spacing: 0.24em;
  color: var(--c-fg-subtle);
}

.about-title {
  display: block;
  margin-top: 10rpx;
  font-size: 44rpx;
  font-weight: 800;
  line-height: 1.25;
  color: var(--c-fg);
}

.about-subtitle {
  display: block;
  margin-top: 12rpx;
  font-size: 26rpx;
  line-height: 1.6;
  color: var(--c-fg-muted);
}

.section {
  display: flex;
  flex-direction: column;
}

.empty {
  padding: 96rpx 0;
  text-align: center;
}

.empty-text {
  font-size: 26rpx;
  color: var(--c-fg-subtle);
}

.changelog-list {
  display: flex;
  flex-direction: column;
}

.changelog-card {
  margin-bottom: 24rpx;
  padding: 26rpx 28rpx;
  background: var(--c-bg);
  border: 1rpx solid var(--c-border);
  border-radius: var(--r-card);
}

.changelog-card__head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  margin-bottom: 14rpx;
}

.changelog-version {
  padding: 4rpx 12rpx;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 22rpx;
  font-weight: 700;
  color: var(--c-primary);
  background: rgba(0, 240, 160, 0.12);
  border-radius: 10rpx;
}

.changelog-date {
  margin-left: 14rpx;
  font-size: 22rpx;
  color: var(--c-fg-subtle);
}

.changelog-title {
  display: block;
  margin-bottom: 10rpx;
  font-size: 32rpx;
  font-weight: 700;
  line-height: 1.4;
  color: var(--c-fg);
}

.changelog-body {
  display: block;
  font-size: 26rpx;
  line-height: 1.65;
  color: var(--c-fg-muted);
  word-break: break-word;
}
</style>
