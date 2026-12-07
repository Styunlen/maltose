<template>
  <view class="page">
    <view class="hero">
      <text class="title">Maltose</text>
      <text class="subtitle">最新文章</text>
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
      <view v-for="post in posts" :key="post.id" class="card" @click="openPost(post.id)">
        <image
          v-if="post.image"
          class="cover"
          :src="post.image"
          mode="aspectFill"
          lazy-load
        />
        <view class="card-body">
          <text class="card-title">{{ post.title }}</text>
          <text class="card-excerpt">{{ post.excerpt }}</text>
          <view class="meta">
            <text class="meta-text">{{ post.dateLabel }}</text>
            <text class="meta-dot">·</text>
            <text class="meta-text">{{ post.commentCount }} 评论</text>
          </view>
          <view v-if="post.categories.length" class="chips">
            <text
              v-for="category in post.categories.slice(0, 2)"
              :key="category"
              class="chip"
            >{{ category }}</text>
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
  padding: 32rpx;
  background: #f8fafc;
  box-sizing: border-box;
}

.hero {
  padding: 16rpx 8rpx 32rpx;
}

.title {
  display: block;
  font-size: 52rpx;
  font-weight: 700;
  color: #0f172a;
}

.subtitle {
  display: block;
  margin-top: 8rpx;
  font-size: 26rpx;
  color: #64748b;
}

.skeletons {
  display: flex;
  flex-direction: column;
}

.skeleton-card {
  margin-bottom: 24rpx;
  padding: 24rpx;
  background: #ffffff;
  border-radius: 24rpx;
}

.state {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 96rpx 0;
}

.list {
  display: flex;
  flex-direction: column;
}

.card {
  margin-bottom: 24rpx;
  overflow: hidden;
  background: #ffffff;
  border-radius: 24rpx;
  box-shadow: 0 8rpx 30rpx rgba(15, 23, 42, 0.06);
}

.cover {
  display: block;
  width: 100%;
  height: 280rpx;
  background: #e2e8f0;
}

.card-body {
  padding: 24rpx;
}

.card-title {
  display: block;
  font-size: 34rpx;
  font-weight: 600;
  line-height: 1.45;
  color: #0f172a;
}

.card-excerpt {
  display: block;
  margin-top: 12rpx;
  font-size: 26rpx;
  line-height: 1.6;
  color: #64748b;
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

.load-error {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24rpx 0;
}

.load-error-text {
  font-size: 24rpx;
  color: #94a3b8;
}

.retry {
  margin-left: 12rpx;
  font-size: 24rpx;
  color: #0f766e;
}
</style>
