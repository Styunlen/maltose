<template>
  <view v-if="visible" class="history" @touchmove.stop="noop">
    <view class="history__mask" @click="close" @touchmove.stop.prevent="noop" />

    <view class="history__sheet">
      <view class="history__grab" />

      <view class="history__head">
        <view class="history__heading">
          <view class="history__mark" />
          <text class="history__title">编辑历史</text>
          <text class="history__count">{{ entries.length }} 个版本</text>
        </view>
        <view
          class="history__close"
          hover-class="history__close--pressed"
          @click="close"
        >关闭</view>
      </view>

      <view v-if="comment" class="history__context">
        <text class="history__context-at">@{{ comment.author.node.name }}</text>
        <text class="history__context-text">{{ excerpt }}</text>
      </view>

      <view v-if="canManage" class="visibility">
        <view class="visibility__head">
          <text class="visibility__label">谁可以看</text>
          <text class="visibility__hint">{{ isPublic ? "公开可见" : "仅作者与博主可见" }}</text>
        </view>
        <view class="segmented">
          <view
            v-for="option in VISIBILITY_OPTIONS"
            :key="option.value"
            :class="['seg', visibility === option.value ? 'seg--on' : '']"
            hover-class="seg--pressed"
            @click="changeVisibility(option.value)"
          >{{ option.label }}</view>
        </view>
      </view>
      <view v-else class="visibility visibility--readonly">
        <text class="visibility__hint">{{ isPublic ? "此评论的编辑历史公开可见" : "此评论的编辑历史仅作者与博主可见" }}</text>
      </view>

      <view class="history__list">
        <view v-if="loading" class="history__state">
          <text class="history__state-text">加载中…</text>
        </view>
        <view v-else-if="!entries.length" class="history__state">
          <text class="history__state-text">{{ canManage ? "还没有编辑记录。" : "暂无公开的编辑记录。" }}</text>
        </view>
        <view v-else class="versions">
          <view v-for="item in versions" :key="item.entry.id" class="version">
            <view class="version__head">
              <text class="version__time">{{ formatEntryTime(item.entry.time) }}</text>
              <text v-if="item.isCurrent" class="version__badge version__badge--current">当前版本</text>
              <text v-else-if="item.isOriginal" class="version__badge">初版</text>
              <text
                v-if="item.deletable"
                class="version__delete"
                hover-class="version__delete--pressed"
                @click="confirmDelete(item.entry)"
              >删除</text>
            </view>
            <view v-if="item.html" class="version__body">
              <rich-text :nodes="entryNodes(item.html)" />
            </view>
            <text v-else class="version__empty">这个版本没有留存内容</text>
          </view>
        </view>
        <view class="history__pad" />
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { resolveHistoryEntries, toPlainText } from "@maltose/core/comment";
import type { FlatComment } from "@maltose/core/comment";
import type { CommentHistoryEntry } from "@/api/comments";

type Visibility = "inherit" | "public" | "private";

const props = withDefaults(
  defineProps<{
    visible: boolean;
    comment: FlatComment | null;
    entries: CommentHistoryEntry[];
    visibility: Visibility;
    isPublic: boolean;
    canManage: boolean;
    loading?: boolean;
  }>(),
  {
    entries: () => [],
    visibility: "inherit",
    isPublic: false,
    canManage: false,
    loading: false,
  },
);

const emit = defineEmits<{
  close: [];
  deleteEntry: [entryId: string];
  changeVisibility: [visibility: Visibility];
}>();

const VISIBILITY_OPTIONS: { value: Visibility; label: string }[] = [
  { value: "inherit", label: "全部" },
  { value: "public", label: "公开" },
  { value: "private", label: "仅自己" },
];

/**
 * Presentation model shared with the web dialog: newest first, the newest
 * entry renders the live comment body, only middle snapshots are deletable.
 */
const versions = computed(() =>
  resolveHistoryEntries(
    props.entries,
    props.comment?.content,
    props.canManage,
  ),
);

const excerpt = computed(() => {
  const comment = props.comment;
  if (!comment) return "";
  return toPlainText(comment.rawContent || comment.content || "").slice(0, 60);
});

function formatEntryTime(unix: number): string {
  const date = new Date(unix * 1000);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate(),
  )} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function entryNodes(html: string): string {
  return html.replace(/<img\b/gi, '<img style="max-width:100%;height:auto;"');
}

function confirmDelete(entry: CommentHistoryEntry) {
  uni.showModal({
    title: "删除这个版本？",
    content: "删除后无法恢复。",
    confirmText: "删除",
    confirmColor: "#953e32",
    success: (res) => {
      if (res.confirm) emit("deleteEntry", entry.id);
    },
  });
}

function changeVisibility(value: Visibility) {
  if (value === props.visibility) return;
  emit("changeVisibility", value);
}

function close() {
  emit("close");
}

function noop() {
  // Swallow gestures so the page behind the sheet does not scroll.
}
</script>

<style>
.history {
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 9000;
  display: flex;
  align-items: flex-end;
}

.history__mask {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  background: rgba(0, 0, 0, 0.42);
  animation: mask-in 0.18s ease-out;
}

.history__sheet {
  position: relative;
  z-index: 1;
  width: 100%;
  max-height: 92vh;
  padding: 0 32rpx calc(24rpx + env(safe-area-inset-bottom));
  background: var(--c-bg);
  border-radius: var(--r-card) var(--r-card) 0 0;
  box-sizing: border-box;
  animation: sheet-in 0.22s ease-out;
}

.history__grab {
  width: 72rpx;
  height: 8rpx;
  margin: 16rpx auto 8rpx;
  border-radius: var(--r-pill);
  background: var(--c-border);
}

.history__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12rpx 0 20rpx;
  border-bottom: 1rpx solid var(--c-border);
}

.history__heading {
  display: flex;
  align-items: center;
  min-width: 0;
}

.history__mark {
  width: 10rpx;
  height: 10rpx;
  margin-right: 12rpx;
  border-radius: 3rpx;
  background: var(--c-primary);
}

.history__title {
  font-size: 30rpx;
  font-weight: 700;
  color: var(--c-fg);
}

.history__count {
  margin-left: 12rpx;
  font-size: 22rpx;
  color: var(--c-fg-subtle);
}

.history__close {
  flex-shrink: 0;
  padding: 8rpx 20rpx;
  font-size: 22rpx;
  font-weight: 600;
  color: var(--c-fg-muted);
  background: var(--c-surface);
  border-radius: var(--r-pill);
}

.history__close--pressed {
  background: var(--c-border);
}

.history__context {
  display: flex;
  align-items: center;
  padding-top: 16rpx;
}

.history__context-at {
  flex-shrink: 0;
  font-size: 22rpx;
  font-weight: 600;
  color: var(--c-mint-700);
}

.history__context-text {
  flex: 1;
  margin-left: 12rpx;
  overflow: hidden;
  font-size: 22rpx;
  color: var(--c-fg-subtle);
  white-space: nowrap;
  text-overflow: ellipsis;
}

/* ── Visibility ───────────────────────────────────────────────────── */
.visibility {
  padding: 20rpx 0;
  border-bottom: 1rpx solid var(--c-border);
}

.visibility--readonly {
  padding: 16rpx 0;
}

.visibility__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 12rpx;
}

.visibility__label {
  font-size: 24rpx;
  font-weight: 600;
  color: var(--c-fg);
}

.visibility__hint {
  font-size: 22rpx;
  color: var(--c-fg-subtle);
}

.segmented {
  display: flex;
  padding: 4rpx;
  background: var(--c-surface);
  border: 1rpx solid var(--c-border);
  border-radius: var(--r-pill);
}

.seg {
  flex: 1;
  padding: 10rpx 0;
  font-size: 22rpx;
  font-weight: 600;
  text-align: center;
  color: var(--c-fg-muted);
  border-radius: var(--r-pill);
}

.seg--on {
  background: var(--c-mint-100);
  color: var(--c-mint-700);
}

.seg--pressed {
  opacity: 0.7;
}

/* ── Version list ─────────────────────────────────────────────────── */
.history__list {
  max-height: 40vh;
  margin-top: 20rpx;
  overflow-y: auto;
}

.history__state {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 72rpx 0;
}

.history__state-text {
  font-size: 24rpx;
  color: var(--c-fg-subtle);
}

.versions {
  display: flex;
  flex-direction: column;
}

.version {
  margin-bottom: 16rpx;
  padding: 20rpx 22rpx;
  background: var(--c-surface);
  border: 1rpx solid var(--c-border);
  border-radius: var(--r-card);
}

.version__head {
  display: flex;
  align-items: center;
}

.version__time {
  font-size: 22rpx;
  color: var(--c-fg-subtle);
}

.version__badge--current {
  background: rgba(0, 240, 160, 0.16);
  color: #0f766e;
}

.version__badge {
  margin-left: 12rpx;
  padding: 2rpx 12rpx;
  font-size: 22rpx;
  font-weight: 600;
  color: var(--c-mint-700);
  background: var(--c-mint-100);
  border-radius: var(--r-pill);
}

.version__delete {
  margin-left: auto;
  padding: 4rpx 0 4rpx 16rpx;
  font-size: 22rpx;
  color: var(--c-coral-700);
}

.version__delete--pressed {
  opacity: 0.6;
}

.version__body {
  margin-top: 12rpx;
  font-size: 24rpx;
  line-height: 1.65;
  color: var(--c-fg);
  word-break: break-word;
}

.version__empty {
  display: block;
  margin-top: 12rpx;
  font-size: 22rpx;
  color: var(--c-fg-subtle);
}

.history__pad {
  height: 16rpx;
}

@keyframes mask-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

@keyframes sheet-in {
  from {
    transform: translateY(32rpx);
    opacity: 0.6;
  }
  to {
    transform: translateY(0);
    opacity: 1;
  }
}
</style>
