<template>
  <view class="comments">
    <view class="comments-head">
      <text class="comments-title">评论</text>
      <text class="comments-count">{{ total }}</text>
    </view>

    <view v-if="loading" class="state">
      <up-loading-icon size="32" />
      <text class="state-text">评论加载中</text>
    </view>

    <view v-else-if="error" class="state">
      <up-empty mode="network" :text="error" />
    </view>

    <view v-else-if="!sections.length" class="state">
      <up-empty mode="message" text="还没有评论" />
    </view>

    <view v-else class="sections">
      <view v-for="section in sections" :key="section.dayKey" class="day-section">
        <view class="day-pill">
          <text>{{ section.label }}</text>
        </view>

        <view v-for="(group, groupIndex) in section.groups" :key="groupIndex" class="group">
          <view
            v-for="(comment, messageIndex) in group"
            :key="comment.id"
            :class="['message', messageIndex === 0 ? 'message-first' : '']"
          >
            <view class="avatar-col">
              <image
                v-if="messageIndex === 0 && avatar(comment)"
                class="avatar"
                :src="avatar(comment)"
                mode="aspectFill"
              />
              <view v-else-if="messageIndex === 0" class="avatar avatar-fallback">
                <text>{{ initial(comment) }}</text>
              </view>
            </view>

            <view class="bubble-col">
              <view v-if="messageIndex === 0" class="message-head">
                <text class="message-name">{{ comment.author.node.name }}</text>
                <text class="message-time">{{ timeLabel(comment) }}</text>
              </view>

              <view v-if="comment.parentAuthorName" class="quote">
                <text class="quote-author">{{ comment.parentAuthorName }}</text>
                <text class="quote-text">{{ comment.parentContent }}</text>
              </view>

              <view class="bubble">
                <rich-text :nodes="comment.content" />
              </view>

              <view class="message-meta">
                <text v-if="comment.ua?.device" class="meta-chip">{{ comment.ua.device }}</text>
                <text v-if="comment.commentGeo?.country" class="meta-chip">{{ comment.commentGeo.country }}</text>
                <text v-if="comment.replyCount" class="meta-chip">{{ comment.replyCount }} 回复</text>
              </view>
            </view>
          </view>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import type { ChatDaySection, FlatComment } from "@maltose/core/comment";
import { formatCommentTime } from "@maltose/core/time";

defineProps<{
  sections: ChatDaySection[];
  total: number;
  loading?: boolean;
  error?: string;
}>();

function avatar(comment: FlatComment): string {
  return comment.author?.node?.avatar?.url || "";
}

function initial(comment: FlatComment): string {
  return (comment.author?.node?.name || "匿").slice(0, 1).toUpperCase();
}

function timeLabel(comment: FlatComment): string {
  return formatCommentTime(comment).relative;
}
</script>

<style>
.comments {
  margin-top: 48rpx;
  padding-top: 32rpx;
  border-top: 1rpx solid #e2e8f0;
}

.comments-head {
  display: flex;
  align-items: baseline;
  margin-bottom: 24rpx;
}

.comments-title {
  font-size: 34rpx;
  font-weight: 600;
  color: #0f172a;
}

.comments-count {
  margin-left: 12rpx;
  font-size: 24rpx;
  color: #94a3b8;
}

.state {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 48rpx 0;
}

.state-text {
  margin-top: 12rpx;
  font-size: 24rpx;
  color: #94a3b8;
}

.day-section {
  margin-bottom: 24rpx;
}

.day-pill {
  display: flex;
  justify-content: center;
  margin: 16rpx 0 24rpx;
}

.day-pill text {
  padding: 6rpx 20rpx;
  font-size: 22rpx;
  color: #94a3b8;
  background: #f1f5f9;
  border-radius: 999rpx;
}

.group {
  margin-bottom: 8rpx;
}

.message {
  display: flex;
  align-items: flex-start;
  margin-bottom: 8rpx;
}

.message-first {
  margin-top: 16rpx;
}

.avatar-col {
  width: 72rpx;
  flex-shrink: 0;
  display: flex;
  justify-content: flex-start;
}

.avatar {
  width: 64rpx;
  height: 64rpx;
  border-radius: 50%;
  background: #e2e8f0;
}

.avatar-fallback {
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 24rpx;
  color: #0f766e;
  background: rgba(0, 240, 160, 0.15);
}

.bubble-col {
  flex: 1;
  min-width: 0;
}

.message-head {
  display: flex;
  align-items: baseline;
  margin-bottom: 8rpx;
}

.message-name {
  font-size: 26rpx;
  font-weight: 600;
  color: #334155;
}

.message-time {
  margin-left: 12rpx;
  font-size: 22rpx;
  color: #94a3b8;
}

.quote {
  margin-bottom: 8rpx;
  padding: 12rpx 16rpx;
  background: #f8fafc;
  border-left: 4rpx solid #cbd5e1;
  border-radius: 8rpx;
}

.quote-author {
  display: block;
  font-size: 22rpx;
  color: #64748b;
}

.quote-text {
  display: block;
  margin-top: 4rpx;
  font-size: 24rpx;
  color: #94a3b8;
}

.bubble {
  display: inline-block;
  max-width: 100%;
  padding: 16rpx 20rpx;
  font-size: 28rpx;
  line-height: 1.7;
  color: #1f2937;
  background: #f1f5f9;
  border-radius: 4rpx 20rpx 20rpx 20rpx;
  box-sizing: border-box;
}

.message-meta {
  display: flex;
  flex-wrap: wrap;
  margin-top: 6rpx;
}

.meta-chip {
  margin-right: 12rpx;
  font-size: 20rpx;
  color: #94a3b8;
}
</style>
