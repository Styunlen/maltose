<template>
  <view class="page">
    <view class="page-head">
      <view class="page-head__row">
        <text class="eyebrow">MALTOSE</text>
        <text class="about-link" @click="openAbout">关于</text>
      </view>
      <text class="page-title">最新文章</text>
      <view class="page-rule" />
    </view>

    <view v-if="loading && !posts.length" class="skeletons">
      <view class="skeleton-card">
        <up-skeleton :loading="true" :rows="3" title avatar />
      </view>
      <view class="skeleton-card">
        <up-skeleton :loading="true" :rows="2" title />
      </view>
    </view>

    <view v-else-if="error && !posts.length" class="state">
      <up-empty mode="network" :text="error" />
      <up-button type="primary" size="small" text="重试" @click="refresh" />
    </view>

    <view v-else-if="!posts.length" class="state">
      <up-empty mode="list" text="暂无文章" />
    </view>

    <view v-else class="list">
      <view
        v-for="post in posts"
        :key="post.id"
        class="card"
        hover-class="card--pressed"
        :hover-stay-time="60"
        @click="openPost(post.id)"
      >
        <view v-if="post.image" class="card-cover">
          <image class="card-cover__img" :src="post.image" mode="aspectFill" lazy-load />
        </view>

        <view class="card-body">
          <view v-if="post.categories.length" class="card-terms">
            <text
              :class="['chip', 'chip--cat', `chip--${categoryHue(post.categories[0])}`]"
            >{{ post.categories[0] }}</text>
          </view>

          <text class="card-title">{{ post.title }}</text>
          <text v-if="post.excerpt" class="card-excerpt">{{ displayExcerpt(post.excerpt) }}</text>

          <view class="card-meta">
            <text class="card-meta__item">{{ post.dateLabel }}</text>
            <text class="card-meta__dot">·</text>
            <text class="card-meta__item">阅读 {{ compact(post.viewCount) }}</text>
            <text class="card-meta__dot">·</text>
            <text class="card-meta__item">{{ post.commentCount }} 评论</text>
          </view>

          <view v-if="post.tags.length" class="card-tags">
            <text
              v-for="tag in post.tags.slice(0, 3)"
              :key="tag"
              :class="['chip', 'chip--tag', `ink-${categoryHue(tag)}`]"
            >#{{ tag }}</text>
          </view>
        </view>
      </view>

      <up-loadmore v-if="!error" :status="loadStatus" />

      <view v-if="error" class="load-error">
        <text class="load-error-text">{{ error }}</text>
        <text class="retry" @click="loadMore">重试</text>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { onLoad, onPullDownRefresh, onReachBottom } from "@dcloudio/uni-app";
import { categoryHue } from "@maltose/core/design";
import { fetchHomePosts, type PostSummary } from "@/api/posts";

const PAGE_SIZE = 10;

const posts = ref<PostSummary[]>([]);
const loading = ref(false);
const loadingMore = ref(false);
const error = ref("");
const finished = ref(false);

const loadStatus = computed(() => {
  if (loadingMore.value) return "loading";
  if (finished.value) return "nomore";
  return "loadmore";
});

/** 12000 → "1.2万" so the meta row never wraps for popular posts. */
function compact(value: number): string {
  if (value >= 10000) {
    return `${(value / 10000).toFixed(1).replace(/\.0$/, "")}万`;
  }
  return String(value);
}

/** 数据层已剥标签但保留 HTML 实体，展示前把省略号等还原成正常字符。 */
function displayExcerpt(text: string): string {
  return text
    .replace(/\[&hellip;\]|\[…\]/g, "…")
    .replace(/&hellip;/g, "…")
    .replace(/&mdash;/g, "—")
    .replace(/&nbsp;/g, " ");
}

async function load(reset = false) {
  if (reset) {
    if (loading.value) {
      uni.stopPullDownRefresh();
      return;
    }
    loading.value = true;
  } else {
    if (loading.value || loadingMore.value || finished.value) return;
    loadingMore.value = true;
  }

  error.value = "";
  const offset = reset ? 0 : posts.value.length;

  try {
    const page = await fetchHomePosts(PAGE_SIZE, offset);
    posts.value = reset ? page.items : [...posts.value, ...page.items];
    finished.value =
      page.items.length < PAGE_SIZE || posts.value.length >= page.total;
  } catch (err) {
    error.value = err instanceof Error ? err.message : "加载失败";
  } finally {
    loading.value = false;
    loadingMore.value = false;
    if (reset) uni.stopPullDownRefresh();
  }
}

function refresh() {
  load(true);
}

function openPost(id: number) {
  uni.navigateTo({ url: `/pages/article/article?id=${id}` });
}

function openAbout() {
  uni.navigateTo({ url: "/pages/about/about" });
}

function loadMore() {
  load(false);
}

onLoad(() => {
  load(true);
});

onPullDownRefresh(() => {
  load(true);
});

onReachBottom(() => {
  load(false);
});
</script>

<style>
.page {
  min-height: 100vh;
  padding: 24rpx 32rpx 48rpx;
  background: var(--c-bg);
  box-sizing: border-box;
}

/* ── Header ────────────────────────────────────────────────────────── */
.page-head {
  padding: 24rpx 8rpx 32rpx;
}

.page-head__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.about-link {
  padding: 8rpx 16rpx;
  font-size: 24rpx;
  font-weight: 600;
  color: var(--c-fg-muted);
  border: 1rpx solid var(--c-border);
  border-radius: 999rpx;
}

.eyebrow {
  display: block;
  font-size: 22rpx;
  font-weight: 600;
  letter-spacing: 0.24em;
  color: var(--c-fg-subtle);
}

.page-title {
  display: block;
  margin-top: 10rpx;
  font-size: 44rpx;
  font-weight: 800;
  line-height: 1.25;
  color: var(--c-fg);
}

.page-rule {
  width: 56rpx;
  height: 6rpx;
  margin-top: 16rpx;
  border-radius: var(--r-pill);
  background: var(--c-primary);
}

/* ── States ────────────────────────────────────────────────────────── */
.skeletons {
  display: flex;
  flex-direction: column;
}

.skeleton-card {
  margin-bottom: 24rpx;
  padding: 24rpx;
  background: var(--c-bg);
  border: 1rpx solid var(--c-border);
  border-radius: var(--r-card);
}

.state {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 96rpx 0;
}

/* ── Feed ──────────────────────────────────────────────────────────── */
.list {
  display: flex;
  flex-direction: column;
}

.card {
  margin-bottom: 24rpx;
  overflow: hidden;
  background: var(--c-bg);
  border: 1rpx solid var(--c-border);
  border-radius: var(--r-card);
  box-shadow: 0 2rpx 12rpx rgba(0, 0, 0, 0.03);
  transition: transform 0.16s ease, box-shadow 0.16s ease;
}

.card--pressed {
  transform: translateY(1rpx);
  box-shadow: 0 1rpx 4rpx rgba(0, 0, 0, 0.05);
}

/* 4:3 cover via padding box so the crop is exact at any card width. */
.card-cover {
  position: relative;
  width: 100%;
  height: 0;
  padding-bottom: 75%;
  overflow: hidden;
  background: var(--c-surface);
}

.card-cover__img {
  position: absolute;
  top: 0;
  left: 0;
  display: block;
  width: 100%;
  height: 100%;
}

.card-body {
  padding: 26rpx 28rpx 28rpx;
}

.card-terms {
  display: flex;
  flex-wrap: wrap;
  margin-bottom: 14rpx;
}

.card-title {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  font-size: 34rpx;
  font-weight: 600;
  line-height: 1.45;
  color: var(--c-fg);
  word-break: break-word;
}

.card-excerpt {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  margin-top: 12rpx;
  overflow: hidden;
  font-size: 26rpx;
  line-height: 1.6;
  color: var(--c-fg-muted);
  word-break: break-word;
}

.card-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  margin-top: 18rpx;
}

.card-meta__item {
  font-size: 24rpx;
  line-height: 1.5;
  color: var(--c-fg-subtle);
}

.card-meta__dot {
  margin: 0 10rpx;
  font-size: 24rpx;
  color: var(--c-fg-subtle);
  opacity: 0.6;
}

.card-tags {
  display: flex;
  flex-wrap: wrap;
  margin-top: 16rpx;
}

.card-tags .chip {
  margin-right: 12rpx;
  margin-bottom: 8rpx;
}

/* ── Load more / retry ─────────────────────────────────────────────── */
.load-error {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24rpx 0;
}

.load-error-text {
  font-size: 24rpx;
  color: var(--c-fg-subtle);
}

.retry {
  margin-left: 12rpx;
  font-size: 24rpx;
  font-weight: 600;
  color: var(--c-mint-700);
}
</style>
