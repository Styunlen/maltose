<template>
  <view class="copy">
    <view class="copy__head">
      <view class="copy__mark">
        <text class="copy__mark-text">CC</text>
      </view>
      <view class="copy__license">
        <text>本文采用 </text>
        <text class="copy__license-link" @click="copyLicense">CC BY-NC-SA 4.0</text>
        <text> 协议进行授权，如无注明均为原创，转载请注明出处。</text>
      </view>
    </view>

    <view class="copy__facts">
      <view class="copy__fact" hover-class="copy__fact--pressed" @click="copyText(title)">
        <text class="copy__label">标题</text>
        <text class="copy__value ellipsis">{{ title }}</text>
      </view>
      <view class="copy__fact" hover-class="copy__fact--pressed" @click="copyText(author)">
        <text class="copy__label">作者</text>
        <text class="copy__value ellipsis">{{ author }}</text>
      </view>
      <view class="copy__fact" hover-class="copy__fact--pressed" @click="copyText(link)">
        <text class="copy__label">链接</text>
        <text class="copy__value copy__value--link ellipsis">{{ link }}</text>
      </view>
    </view>

    <text class="copy__hint">轻触标题、作者或链接即可复制</text>
  </view>
</template>

<script setup lang="ts">
defineProps<{
  title: string;
  author: string;
  link: string;
}>();

const LICENSE_URL = "https://creativecommons.org/licenses/by-nc-sa/4.0/";

function copyText(value: string) {
  if (!value) return;
  uni.setClipboardData({ data: value });
}

function copyLicense() {
  uni.setClipboardData({ data: LICENSE_URL });
}
</script>

<style>
.copy {
  padding: 26rpx 28rpx;
  background: var(--c-surface);
  border: 1rpx dashed var(--c-border);
  border-radius: var(--r-card);
}

.copy__head {
  display: flex;
  align-items: flex-start;
}

.copy__mark {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 56rpx;
  height: 56rpx;
  border: 2rpx solid var(--c-primary);
  border-radius: var(--r-pill);
}

.copy__mark-text {
  font-size: 22rpx;
  font-weight: 800;
  line-height: 1;
  color: var(--c-fg);
}

.copy__license {
  flex: 1;
  min-width: 0;
  margin-left: 18rpx;
  font-size: 24rpx;
  line-height: 1.65;
  color: var(--c-fg-muted);
}

.copy__license-link {
  font-weight: 600;
  color: var(--c-mint-700);
}

.copy__facts {
  margin-top: 20rpx;
  padding-top: 16rpx;
  border-top: 1rpx solid var(--c-border);
}

.copy__fact {
  display: flex;
  align-items: center;
  padding: 10rpx 0;
  border-radius: var(--r-sm);
}

.copy__fact--pressed {
  background: rgba(0, 0, 0, 0.04);
}

.copy__label {
  flex-shrink: 0;
  width: 72rpx;
  font-size: 22rpx;
  color: var(--c-fg-subtle);
}

.copy__value {
  flex: 1;
  font-size: 24rpx;
  color: var(--c-fg);
}

.copy__value--link {
  color: var(--c-mint-700);
}

.copy__hint {
  display: block;
  margin-top: 8rpx;
  padding-left: 72rpx;
  font-size: 22rpx;
  color: var(--c-fg-subtle);
}
</style>
