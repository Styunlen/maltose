<template>
  <view class="page">
    <view v-if="loading" class="state">
      <up-loading-icon size="36" />
      <text class="state-text">加载中</text>
    </view>

    <view v-else-if="error" class="state">
      <up-empty mode="network" :text="error" />
      <up-button type="primary" size="small" text="重试" @click="load" />
    </view>

    <template v-else-if="post">
      <image v-if="cover" class="cover" :src="cover" mode="widthFix" lazy-load />
      <view class="header">
        <text class="title">{{ post.title }}</text>
        <view class="meta">
          <text class="meta-text">{{ dateLabel }}</text>
          <text class="meta-dot">·</text>
          <text class="meta-text">{{ post.categories?.nodes?.length || 0 }} 分类</text>
        </view>
        <view v-if="categories.length" class="chips">
          <text v-for="category in categories" :key="category" class="chip">{{ category }}</text>
        </view>
      </view>

      <view class="content">
        <BlockRenderer v-for="block in currentBlocks" :key="block.clientId" :block="block" />
      </view>

      <CommentComposer :post-database-id="post.databaseId" @submitted="onCommentSubmitted" />

      <CommentSection
        :sections="commentSections"
        :total="post.commentCount || comments.length"
        :loading="commentsLoading"
        :error="commentsError"
      />

      <view v-if="pages.length > 1" class="pager">
        <up-button type="primary" size="small" text="上一页" :disabled="pageIndex === 0" @click="prevPage" />
        <text class="pager-text">{{ pageIndex + 1 }} / {{ pages.length }}</text>
        <up-button type="primary" size="small" text="下一页" :disabled="pageIndex === pages.length - 1" @click="nextPage" />
      </view>
    </template>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { formatPostDate } from "@maltose/core/time";
import type { SupportedBlock } from "@maltose/blocks";
import { fetchArticle, type ArticlePost } from "@/api/article";
import { fetchComments } from "@/api/comments";
import type { ChatDaySection, FlatComment } from "@maltose/core/comment";
import CommentSection from "@/components/comment/CommentSection.vue";
import CommentComposer from "@/components/comment/CommentComposer.vue";
import BlockRenderer from "@/components/block-renderer/block-renderer.vue";

const post = ref<ArticlePost | null>(null);
const comments = ref<FlatComment[]>([]);
const commentSections = ref<ChatDaySection[]>([]);
const commentsLoading = ref(false);
const commentsError = ref("");
const pages = ref<SupportedBlock[][]>([]);
const pageIndex = ref(0);
const loading = ref(true);
const error = ref("");
let articleId = 0;

const cover = computed(() => post.value?.featuredImage?.node?.sourceUrl || "");
const dateLabel = computed(() => (post.value ? formatPostDate(post.value.date, true) : ""));
const categories = computed(() => (post.value?.categories?.nodes || []).map((item) => item.name));
const currentBlocks = computed(() => pages.value[pageIndex.value] || []);

async function load() {
  const id = articleId || Number(post.value?.databaseId || 0);
  if (!id) {
    loading.value = false;
    error.value = "缺少文章 ID";
    return;
  }
  loading.value = true;
  error.value = "";
  try {
    const result = await fetchArticle(id);
    post.value = result.post;
    pages.value = result.pages.length ? result.pages : [[]];
    pageIndex.value = 0;
    await loadComments(result.post.uri);
  } catch (err) {
    error.value = err instanceof Error ? err.message : "加载失败";
  } finally {
    loading.value = false;
  }
}

async function loadComments(uri: string) {
  commentsLoading.value = true;
  commentsError.value = "";
  try {
    const result = await fetchComments(uri);
    comments.value = result.comments;
    commentSections.value = result.sections;
  } catch (err) {
    commentsError.value = err instanceof Error ? err.message : "评论加载失败";
  } finally {
    commentsLoading.value = false;
  }
}

onLoad((options) => {
  articleId = Number((options as any)?.id || 0);
  load();
});

function onCommentSubmitted() {
  if (post.value) {
    post.value.commentCount = (post.value.commentCount || 0) + 1;
  }
  if (post.value?.uri) loadComments(post.value.uri);
}

function prevPage() {
  if (pageIndex.value > 0) pageIndex.value -= 1;
}

function nextPage() {
  if (pageIndex.value < pages.value.length - 1) pageIndex.value += 1;
}
</script>

<style>
.page {
  min-height: 100vh;
  padding: 32rpx;
  background: #ffffff;
  box-sizing: border-box;
}

.state {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 96rpx 0;
}

.state-text {
  margin-top: 16rpx;
  font-size: 26rpx;
  color: #64748b;
}

.cover {
  display: block;
  width: 100%;
  border-radius: 20rpx;
}

.header {
  padding: 32rpx 0 8rpx;
}

.title {
  display: block;
  font-size: 44rpx;
  font-weight: 700;
  line-height: 1.4;
  color: #0f172a;
}

.meta {
  display: flex;
  align-items: center;
  margin-top: 16rpx;
}

.meta-text {
  font-size: 24rpx;
  color: #94a3b8;
}

.meta-dot {
  margin: 0 10rpx;
  font-size: 24rpx;
  color: #cbd5e1;
}

.chips {
  display: flex;
  flex-wrap: wrap;
  margin-top: 16rpx;
}

.chip {
  margin-right: 12rpx;
  padding: 6rpx 16rpx;
  font-size: 22rpx;
  color: #0f766e;
  background: rgba(0, 240, 160, 0.12);
  border-radius: 999rpx;
}

.content {
  padding-top: 16rpx;
}

.pager {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 32rpx 0;
}

.pager-text {
  margin: 0 24rpx;
  font-size: 24rpx;
  color: #64748b;
}
</style>
