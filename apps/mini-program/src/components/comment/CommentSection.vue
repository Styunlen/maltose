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
            :id="'comment-' + comment.databaseId"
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

              <view
                v-if="comment.parentAuthorName"
                class="quote"
                hover-class="quote--pressed"
                @click.stop="mention(comment)"
              >
                <text class="quote-author">@{{ comment.parentAuthorName }}</text>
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

              <view class="message-actions">
                <text
                  class="action"
                  hover-class="action--pressed"
                  @click.stop="emit('reply', comment)"
                >回复</text>
                <template v-if="isMine(comment)">
                  <text
                    class="action"
                    hover-class="action--pressed"
                    @click.stop="emit('edit', comment)"
                  >编辑</text>
                  <text
                    class="action action--danger"
                    hover-class="action--pressed"
                    @click.stop="emit('delete', comment)"
                  >删除</text>
                </template>
                <text
                  v-if="comment.editedAt"
                  class="action action--edited"
                  hover-class="action--pressed"
                  @click.stop="emit('history', comment)"
                >已编辑</text>
              </view>
            </view>
          </view>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { getCurrentInstance } from "vue";
import type { ChatDaySection, FlatComment } from "@maltose/core/comment";
import { formatCommentTime } from "@maltose/core/time";

const instance = getCurrentInstance();

const props = withDefaults(
  defineProps<{
    sections: ChatDaySection[];
    total: number;
    loading?: boolean;
    error?: string;
    currentUserId?: number | null;
  }>(),
  {
    loading: false,
    error: "",
    currentUserId: null,
  },
);

const emit = defineEmits<{
  reply: [comment: FlatComment];
  edit: [comment: FlatComment];
  delete: [comment: FlatComment];
  history: [comment: FlatComment];
  mention: [parentId: number];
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

function isMine(comment: FlatComment): boolean {
  return (
    props.currentUserId != null &&
    comment.author?.node?.databaseId === props.currentUserId
  );
}

/**
 * Page-level `pageScrollTo({ selector })` cannot see nodes inside a custom
 * component (verified in DevTools), so the section scrolls itself: query the
 * anchor inside this component, then offset by the viewport scroll position.
 */
function scrollToComment(id: number) {
  const proxy = instance?.proxy as any;
  if (!proxy) return;
  // uni-app exposes the underlying WeChat component instance as `$scope`.
  const scope = proxy.$scope || proxy;
  const query = uni.createSelectorQuery().in(scope);
  query.select(`#comment-${id}`).boundingClientRect();
  query.exec((res: any) => {
    const rect = res?.[0];
    if (!rect) return;
    uni
      .createSelectorQuery()
      .selectViewport()
      .scrollOffset((offset: any) => {
        if (!offset) return;
        uni.pageScrollTo({
          scrollTop: offset.scrollTop + rect.top - 12,
          duration: 250,
        });
      })
      .exec();
  });
}

function mention(comment: FlatComment) {
  const parentId = comment.parentDatabaseId;
  if (parentId) emit("mention", parentId);
}

defineExpose({ scrollToComment });
</script>

<style>
.comments {
  margin-top: 48rpx;
  padding-top: 32rpx;
  border-top: 1rpx solid var(--c-border);
}

.comments-head {
  display: flex;
  align-items: baseline;
  margin-bottom: 24rpx;
}

.comments-title {
  font-size: 34rpx;
  font-weight: 700;
  color: var(--c-fg);
}

.comments-count {
  margin-left: 12rpx;
  font-size: 24rpx;
  color: var(--c-fg-subtle);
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
  color: var(--c-fg-subtle);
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
  color: var(--c-fg-subtle);
  background: var(--c-surface);
  border-radius: var(--r-pill);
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
  border-radius: var(--r-pill);
  background: var(--c-surface);
}

.avatar-fallback {
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 24rpx;
  font-weight: 600;
  color: var(--c-mint-700);
  background: var(--c-mint-50);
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
  color: var(--c-fg);
}

.message-time {
  margin-left: 12rpx;
  font-size: 22rpx;
  color: var(--c-fg-subtle);
}

.quote {
  margin-bottom: 8rpx;
  padding: 12rpx 16rpx;
  background: var(--c-surface);
  border-left: 4rpx solid var(--c-border);
  border-radius: var(--r-sm);
}

.quote--pressed {
  background: var(--c-mint-50);
}

.quote-author {
  display: block;
  font-size: 22rpx;
  font-weight: 600;
  color: var(--c-mint-700);
}

.quote-text {
  display: block;
  margin-top: 4rpx;
  font-size: 24rpx;
  line-height: 1.5;
  color: var(--c-fg-subtle);
}

.bubble {
  display: inline-block;
  max-width: 100%;
  padding: 16rpx 20rpx;
  font-size: 30rpx;
  line-height: 1.65;
  color: var(--c-fg);
  background: var(--c-surface);
  border-radius: var(--r-sm) var(--r-card) var(--r-card) var(--r-card);
  box-sizing: border-box;
}

.message-meta {
  display: flex;
  flex-wrap: wrap;
  margin-top: 8rpx;
}

.meta-chip {
  margin-right: 12rpx;
  font-size: 22rpx;
  color: var(--c-fg-subtle);
}

.message-actions {
  display: flex;
  flex-wrap: wrap;
  margin-top: 10rpx;
}

.action {
  margin-right: 24rpx;
  padding: 4rpx 0;
  font-size: 22rpx;
  font-weight: 500;
  color: var(--c-fg-muted);
}

.action--pressed {
  opacity: 0.6;
}

.action--danger {
  color: var(--c-coral-700);
}

.action--edited {
  color: var(--c-mint-700);
}
</style>
