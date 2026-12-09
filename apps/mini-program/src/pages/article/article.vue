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
      <!-- Hero: cover with a bottom veil, or a plain tinted header. -->
      <view v-if="cover" class="hero hero--cover">
        <image class="hero__img" :src="cover" mode="aspectFill" />
        <view class="hero__veil" />
        <view class="hero__content">
          <text class="hero__title">{{ post.title }}</text>
        </view>
      </view>
      <view v-else class="hero hero--plain">
        <view class="hero__rule" />
        <view class="hero__content">
          <text class="hero__title hero__title--plain">{{ post.title }}</text>
        </view>
      </view>

      <!-- Terms -->
      <view v-if="categories.length || tags.length" class="terms">
        <text
          v-for="category in categories"
          :key="category.uri"
          :class="['chip', 'chip--cat', `chip--${categoryHue(category.name)}`]"
        >{{ category.name }}</text>
        <text
          v-for="tag in tags"
          :key="tag.uri"
          :class="['chip', 'chip--tag', `ink-${categoryHue(tag.name)}`]"
        >#{{ tag.name }}</text>
      </view>

      <!-- Meta: date · words · reading time · views -->
      <view class="meta">
        <text class="meta__item">{{ dateLabel }}</text>
        <template v-if="wordCount > 0">
          <text class="meta__dot">·</text>
          <text class="meta__item">{{ wordCount }} 字</text>
          <text class="meta__dot">·</text>
          <text class="meta__item">{{ readMinutes }} 分钟</text>
        </template>
        <text class="meta__dot">·</text>
        <text class="meta__item">阅读 {{ compact(post.viewCount || 0) }}</text>
      </view>

      <!-- Body -->
      <view class="content">
        <BlockRenderer v-for="block in currentBlocks" :key="block.clientId" :block="block" />
      </view>

      <view v-if="pages.length > 1" class="pager">
        <up-button type="primary" size="small" text="上一页" :disabled="pageIndex === 0" @click="prevPage" />
        <text class="pager-text">{{ pageIndex + 1 }} / {{ pages.length }}</text>
        <up-button type="primary" size="small" text="下一页" :disabled="pageIndex === pages.length - 1" @click="nextPage" />
      </view>

      <!-- End tags -->
      <view v-if="tags.length" class="endtags">
        <text class="endtags__label">标签</text>
        <view class="endtags__list">
          <text
            v-for="tag in tags"
            :key="tag.uri"
            :class="['chip', 'chip--tag', `ink-${categoryHue(tag.name)}`]"
          >#{{ tag.name }}</text>
        </view>
      </view>

      <!-- Author -->
      <view class="post-end">
        <AuthorCard
          :title="authorName"
          :description="siteInfo.description"
          :link="originalLink"
        />

        <CopyrightCard
          class="post-end__item"
          :title="post.title"
          :author="authorName"
          :link="originalLink"
        />

        <RelatedPosts
          v-if="related.length"
          class="post-end__item"
          :items="related"
          @navigate="openPost"
        />

        <AdjacentNav
          v-if="adjacent && (adjacent.prev || adjacent.next)"
          class="post-end__item"
          :prev="adjacent.prev"
          :next="adjacent.next"
          @navigate="openPost"
        />
      </view>

      <!-- Comments -->
      <CommentComposer :post-database-id="post.databaseId" @submitted="onCommentSubmitted" />

      <CommentSection
        :sections="commentSections"
        :total="post.commentCount || comments.length"
        :loading="commentsLoading"
        :error="commentsError"
      />
    </template>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { onLoad, onShareAppMessage } from "@dcloudio/uni-app";
import { formatPostDate } from "@maltose/core/time";
import { countContentWords } from "@maltose/core/text";
import { categoryHue } from "@maltose/core/design";
import type { SupportedBlock } from "@maltose/blocks";
import {
  fetchAdjacentPosts,
  fetchArticle,
  fetchRelatedPosts,
  type AdjacentPosts,
  type ArticlePost,
  type RelatedPost,
} from "@/api/article";
import { fetchSiteInfo, type SiteInfo } from "@/api/site";
import { fetchComments } from "@/api/comments";
import type { ChatDaySection, FlatComment } from "@maltose/core/comment";
import CommentSection from "@/components/comment/CommentSection.vue";
import CommentComposer from "@/components/comment/CommentComposer.vue";
import BlockRenderer from "@/components/BlockRenderer.vue";
import AuthorCard from "@/components/article/AuthorCard.vue";
import CopyrightCard from "@/components/article/CopyrightCard.vue";
import AdjacentNav from "@/components/article/AdjacentNav.vue";
import RelatedPosts from "@/components/article/RelatedPosts.vue";

const SITE_ORIGIN = "https://styunlen.cn";

const post = ref<ArticlePost | null>(null);
const comments = ref<FlatComment[]>([]);
const commentSections = ref<ChatDaySection[]>([]);
const commentsLoading = ref(false);
const commentsError = ref("");
const pages = ref<SupportedBlock[][]>([]);
const pageIndex = ref(0);
const loading = ref(true);
const error = ref("");
const siteInfo = ref<SiteInfo>({ title: "", description: "" });
const adjacent = ref<AdjacentPosts | null>(null);
const related = ref<RelatedPost[]>([]);
let articleId = 0;

const cover = computed(() => post.value?.featuredImage?.node?.sourceUrl || "");
const dateLabel = computed(() => (post.value ? formatPostDate(post.value.date) : ""));
const categories = computed(() => post.value?.categories?.nodes || []);
const tags = computed(() => post.value?.tags?.nodes || []);
const currentBlocks = computed(() => pages.value[pageIndex.value] || []);
const authorName = computed(() => siteInfo.value.title || "Maltose");
const originalLink = computed(() =>
  post.value?.uri ? `${SITE_ORIGIN}${post.value.uri}` : SITE_ORIGIN,
);

/** 字数统计覆盖所有分页，阅读时长按 300 字/分钟取整（至少 1 分钟）。 */
const wordCount = computed(() => {
  const all = pages.value.reduce<SupportedBlock[]>((acc, page) => acc.concat(page), []);
  const html = all
    .map((block) => block.renderedHtml || block.attributes?.content || "")
    .join(" ");
  return countContentWords(html);
});

const readMinutes = computed(() => Math.max(1, Math.round(wordCount.value / 300)));

/** 12000 → "1.2万" so the meta row keeps one line. */
function compact(value: number): string {
  if (value >= 10000) {
    return `${(value / 10000).toFixed(1).replace(/\.0$/, "")}万`;
  }
  return String(value);
}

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
    // Body paints as soon as the article lands; extras and comments stream in.
    loading.value = false;
    void loadExtras(result.post);
    await loadComments(result.post.uri);
  } catch (err) {
    error.value = err instanceof Error ? err.message : "加载失败";
  } finally {
    loading.value = false;
  }
}

/** 邻接/相关/站点信息并行请求，任一失败只隐藏对应模块。 */
async function loadExtras(target: ArticlePost) {
  const [site, adj, rel] = await Promise.allSettled([
    fetchSiteInfo(),
    fetchAdjacentPosts(target.date),
    fetchRelatedPosts(target.databaseId, 3),
  ]);
  if (site.status === "fulfilled") siteInfo.value = site.value;
  if (adj.status === "fulfilled") adjacent.value = adj.value;
  if (rel.status === "fulfilled") related.value = rel.value;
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

function openPost(id: number) {
  if (!id || id === post.value?.databaseId) return;
  uni.navigateTo({ url: `/pages/article/article?id=${id}` });
}

onLoad((options) => {
  articleId = Number((options as any)?.id || 0);
  load();
});

onShareAppMessage(() => ({
  title: post.value?.title || authorName.value,
  path: `/pages/article/article?id=${post.value?.databaseId || articleId}`,
  imageUrl: cover.value || undefined,
}));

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
  padding: 0 32rpx 64rpx;
  background: var(--c-bg);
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
  color: var(--c-fg-muted);
}

/* ── Hero ──────────────────────────────────────────────────────────── */
.hero {
  margin-top: 24rpx;
  overflow: hidden;
  border-radius: var(--r-card);
}

.hero--cover {
  position: relative;
  height: 460rpx;
  border: 1rpx solid var(--c-border);
}

.hero__img {
  position: absolute;
  top: 0;
  left: 0;
  display: block;
  width: 100%;
  height: 100%;
}

.hero__veil {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  background: linear-gradient(
    to top,
    rgba(0, 0, 0, 0.82) 0%,
    rgba(0, 0, 0, 0.45) 46%,
    rgba(0, 0, 0, 0.08) 76%,
    rgba(0, 0, 0, 0) 100%
  );
}

.hero__content {
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  padding: 32rpx;
}

.hero__title {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 4;
  overflow: hidden;
  font-size: 44rpx;
  font-weight: 800;
  line-height: 1.32;
  color: #ffffff;
  text-shadow: 0 2rpx 12rpx rgba(0, 0, 0, 0.28);
  word-break: break-word;
}

.hero--plain {
  position: relative;
  display: flex;
  align-items: center;
  min-height: 280rpx;
  background: var(--c-mint-50);
}

.hero--plain .hero__content {
  position: relative;
  padding: 40rpx 36rpx 40rpx 44rpx;
}

.hero__rule {
  position: absolute;
  top: 40rpx;
  bottom: 40rpx;
  left: 0;
  width: 6rpx;
  border-radius: var(--r-pill);
  background: var(--c-primary);
}

.hero__title--plain {
  color: var(--c-fg);
  text-shadow: none;
}

/* ── Terms ─────────────────────────────────────────────────────────── */
.terms {
  display: flex;
  flex-wrap: wrap;
  margin-top: 24rpx;
}

.terms .chip {
  margin-right: 12rpx;
  margin-bottom: 12rpx;
}

/* ── Meta ──────────────────────────────────────────────────────────── */
.meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  margin-top: 4rpx;
  padding-bottom: 24rpx;
  border-bottom: 1rpx solid var(--c-border);
}

.meta__item {
  font-size: 24rpx;
  line-height: 1.6;
  color: var(--c-fg-subtle);
}

.meta__dot {
  margin: 0 10rpx;
  font-size: 24rpx;
  color: var(--c-fg-subtle);
  opacity: 0.6;
}

/* ── Body / pager ──────────────────────────────────────────────────── */
.content {
  padding-top: 8rpx;
}

.pager {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 32rpx 0 8rpx;
}

.pager-text {
  margin: 0 24rpx;
  font-size: 24rpx;
  color: var(--c-fg-muted);
}

/* ── End tags ──────────────────────────────────────────────────────── */
.endtags {
  margin-top: 32rpx;
  padding-top: 24rpx;
  border-top: 1rpx solid var(--c-border);
}

.endtags__label {
  display: block;
  margin-bottom: 14rpx;
  font-size: 22rpx;
  font-weight: 600;
  letter-spacing: 0.08em;
  color: var(--c-fg-subtle);
}

.endtags__list {
  display: flex;
  flex-wrap: wrap;
}

.endtags__list .chip {
  margin-right: 12rpx;
  margin-bottom: 12rpx;
}

/* ── Post-end modules ──────────────────────────────────────────────── */
.post-end {
  margin-top: 32rpx;
}

.post-end__item {
  display: block;
  margin-top: 24rpx;
}
</style>
