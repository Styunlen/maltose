<template>
  <view class="composer">
    <view class="composer__head">
      <text class="composer__title">{{ title }}</text>
      <view v-if="session" class="composer__user">
        <text class="composer__name">{{ session.user?.name || "已登录" }}</text>
        <text class="composer__logout" @click="logout">退出</text>
      </view>
    </view>

    <!-- Reply / edit context -->
    <view v-if="mode === 'reply' && replyTo" class="context">
      <view class="context__body">
        <text class="context__at">@{{ replyTo.author }}</text>
        <text class="context__excerpt">{{ replyTo.excerpt || "回复这条评论" }}</text>
      </view>
      <text class="context__cancel" hover-class="context__cancel--pressed" @click="cancelContext">取消</text>
    </view>
    <view v-else-if="mode === 'edit'" class="context context--edit">
      <view class="context__body">
        <text class="context__at">正在编辑</text>
        <text class="context__excerpt">保存后会留下编辑记录</text>
      </view>
      <text class="context__cancel" hover-class="context__cancel--pressed" @click="cancelContext">取消</text>
    </view>

    <!-- Logged-out gate: existing email OTP flow -->
    <view v-if="!session" class="login-card">
      <text class="login-hint">使用邮箱验证码登录后即可发表评论</text>
      <up-input
        v-model="email"
        placeholder="邮箱"
        type="text"
        :disabled="sending || verifying"
      />
      <up-button
        type="primary"
        size="small"
        text="发送验证码"
        :loading="sending"
        :disabled="!email || verifying"
        @click="sendCode"
      />
      <template v-if="sent">
        <up-input
          v-model="code"
          placeholder="6 位验证码"
          type="number"
          maxlength="6"
          :disabled="verifying"
        />
        <up-button
          type="primary"
          size="small"
          text="登录"
          :loading="verifying"
          :disabled="code.length !== 6"
          @click="login"
        />
      </template>
    </view>

    <template v-else>
      <view class="tabs">
        <view
          :class="['tab', !preview ? 'tab--on' : '']"
          hover-class="tab--pressed"
          @click="preview = false"
        >编辑</view>
        <view
          :class="['tab', preview ? 'tab--on' : '']"
          hover-class="tab--pressed"
          @click="preview = true"
        >预览</view>
      </view>

      <template v-if="!preview">
        <view class="toolbar" @touchstart="captureSelection">
          <view class="toolbar__inner">
            <view
              v-for="tool in TOOLS"
              :key="tool.key"
              class="tool"
              hover-class="tool--pressed"
              @tap="useTool(tool.key)"
            >
              <text class="tool__glyph">{{ tool.glyph }}</text>
              <text class="tool__label">{{ tool.label }}</text>
            </view>
          </view>
        </view>

        <textarea
          class="input"
          :value="content"
          :maxlength="2000"
          :focus="editorFocused"
          :cursor="cursorPos"
          :cursor-spacing="24"
          :disable-default-padding="true"
          placeholder="写下你的评论，支持 Markdown…"
          placeholder-style="color: rgba(0,0,0,.45); font-size: 26rpx;"
          @input="onInput"
          @focus="onFocus"
          @blur="onBlur"
        />

      </template>

      <view v-else class="preview">
        <rich-text v-if="previewHtml" class="preview__html" :nodes="previewHtml" />
        <text v-else class="preview__empty">还没有内容，回到编辑写点什么。</text>
      </view>

      <view class="editor__foot">
        <text class="editor__count">{{ content.length }}/2000</text>
        <text class="editor__hint">支持 Markdown</text>
        <view
          :class="['send', !canSend || submitting ? 'send--disabled' : '']"
          hover-class="send--pressed"
          @click="submit"
        >{{ submitLabel }}</view>
      </view>
    </template>

    <text v-if="error" class="composer__error">{{ error }}</text>
  </view>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import { useStore } from "@/composables/useStore";
import { authStore, setAuthStore, clearAuthStore } from "@/stores/auth-store";
import {
  clearAuth,
  sendOtp,
  verifyOtp,
} from "@/lib/auth";
import { renderCommentMd } from "@/lib/comment-markdown";

type ComposerMode = "new" | "reply" | "edit";

interface ReplyTarget {
  databaseId: number;
  author: string;
  excerpt?: string;
}

const props = withDefaults(
  defineProps<{
    mode?: ComposerMode;
    replyTo?: ReplyTarget | null;
    initialContent?: string;
    submitting?: boolean;
    resetSignal?: number;
  }>(),
  {
    mode: "new",
    initialContent: "",
    submitting: false,
    resetSignal: 0,
  },
);

const emit = defineEmits<{
  submit: [payload: { content: string }];
  cancel: [];
}>();

const session = useStore(authStore);

const email = ref("");
const code = ref("");
const sent = ref(false);
const sending = ref(false);
const verifying = ref(false);
const error = ref("");

const content = ref("");
const preview = ref(false);
const editorFocused = ref(false);
const cursorPos = ref(-1);
const lastCursor = ref(0);
let pendingSelection: Promise<{ start: number; end: number } | null> | null = null;

const TOOLS = [
  { key: "bold", glyph: "B", label: "粗体" },
  { key: "italic", glyph: "I", label: "斜体" },
  { key: "code", glyph: "`", label: "代码" },
  { key: "codeblock", glyph: "```", label: "代码块" },
  { key: "quote", glyph: ">", label: "引用" },
  { key: "link", glyph: "[]", label: "链接" },
  { key: "image", glyph: "▧", label: "图片" },
  { key: "list", glyph: "−", label: "列表" },
] as const;

const title = computed(() => {
  if (props.mode === "edit") return "编辑评论";
  if (props.mode === "reply") return "回复评论";
  return "发表评论";
});

const submitLabel = computed(() => {
  if (props.mode === "edit") return "保存";
  if (props.mode === "reply") return "回复";
  return "发表";
});

const canSend = computed(() => content.value.trim().length > 0);

const previewHtml = computed(() => {
  if (!content.value.trim()) return "";
  // rich-text does not inherit page CSS for inner nodes: cap images inline.
  return renderCommentMd(content.value).replace(
    /<img\b/gi,
    '<img style="max-width:100%;height:auto;"',
  );
});

watch(
  () => [props.mode, props.replyTo?.databaseId ?? 0, props.initialContent] as const,
  () => {
    if (props.mode === "edit") {
      content.value = props.initialContent ?? "";
    } else if (props.mode === "reply" && props.replyTo) {
      content.value = `@${props.replyTo.author} `;
    } else {
      content.value = "";
    }
    preview.value = false;
    editorFocused.value = false;
    error.value = "";
  },
  { immediate: true },
);

watch(
  () => props.resetSignal,
  () => {
    content.value = "";
    preview.value = false;
    error.value = "";
    editorFocused.value = false;
    cursorPos.value = -1;
  },
);

async function sendCode() {
  error.value = "";
  if (!email.value.trim()) {
    error.value = "请输入邮箱";
    return;
  }
  sending.value = true;
  try {
    await sendOtp(email.value);
    sent.value = true;
    code.value = "";
  } catch (err) {
    error.value = err instanceof Error ? err.message : "验证码发送失败";
  } finally {
    sending.value = false;
  }
}

async function login() {
  error.value = "";
  verifying.value = true;
  try {
    const result = await verifyOtp(email.value, code.value);
    setAuthStore(result);
    code.value = "";
    sent.value = false;
  } catch (err) {
    error.value = err instanceof Error ? err.message : "登录失败";
  } finally {
    verifying.value = false;
  }
}

function logout() {
  clearAuth();
  clearAuthStore();
  content.value = "";
  editorFocused.value = false;
  emit("cancel");
}

function cancelContext() {
  content.value = "";
  preview.value = false;
  editorFocused.value = false;
  emit("cancel");
}

function submit() {
  if (props.submitting) return;
  if (!session.value?.authToken) {
    error.value = "请先登录";
    return;
  }
  if (!canSend.value) return;
  error.value = "";
  emit("submit", { content: content.value.trim() });
}

/* ── Markdown toolbar ────────────────────────────────────────────────
   WeChat gives no selection range on blur, so read it on touchstart
   (the textarea is still focused) and apply on the following tap. */
function readSelection(): Promise<{ start: number; end: number } | null> {
  return new Promise((resolve) => {
    const api = (uni as any).getSelectedTextRange;
    if (typeof api !== "function") {
      resolve(null);
      return;
    }
    api({
      success: (res: { start?: number; end?: number }) => {
        const start = Number(res?.start);
        const end = Number(res?.end);
        if (Number.isFinite(start) && Number.isFinite(end)) {
          resolve({ start, end });
        } else {
          resolve(null);
        }
      },
      fail: () => resolve(null),
    });
  });
}

function captureSelection() {
  // getSelectedTextRange only answers while the textarea is focused. Calling
  // it otherwise leaves the promise pending, which would swallow the tap.
  if (!editorFocused.value) {
    pendingSelection = Promise.resolve(null);
    return;
  }
  pendingSelection = readSelection();
}

async function resolveRange(): Promise<{ start: number; end: number }> {
  const captured = pendingSelection ? await pendingSelection : null;
  pendingSelection = null;
  if (captured) return captured;
  const pos = Math.min(Math.max(lastCursor.value, 0), content.value.length);
  return { start: pos, end: pos };
}

function onInput(e: any) {
  content.value = e?.detail?.value ?? "";
  const cursor = Number(e?.detail?.cursor);
  if (Number.isFinite(cursor)) lastCursor.value = cursor;
}

function onFocus() {
  editorFocused.value = true;
}

function onBlur(e: any) {
  editorFocused.value = false;
  const cursor = Number(e?.detail?.cursor);
  if (Number.isFinite(cursor)) lastCursor.value = cursor;
}

async function setEditorContent(next: string, cursor: number) {
  content.value = next;
  lastCursor.value = Math.min(Math.max(cursor, 0), next.length);
  if (editorFocused.value) {
    editorFocused.value = false;
    await nextTick();
  }
  cursorPos.value = -1;
  await nextTick();
  cursorPos.value = lastCursor.value;
  editorFocused.value = true;
}

async function applyInline(before: string, after: string) {
  const range = await resolveRange();
  const selected = content.value.slice(range.start, range.end);
  const next =
    content.value.slice(0, range.start) +
    before +
    selected +
    after +
    content.value.slice(range.end);
  const cursor = selected
    ? range.start + before.length + selected.length + after.length
    : range.start + before.length;
  await setEditorContent(next, cursor);
}

async function applyLinePrefix(prefix: string) {
  const range = await resolveRange();
  const value = content.value;
  const lineStart =
    range.start > 0 ? value.lastIndexOf("\n", range.start - 1) + 1 : 0;
  let lineEnd = value.indexOf("\n", range.end);
  if (lineEnd === -1) lineEnd = value.length;
  const block = value.slice(lineStart, lineEnd);
  const prefixed = block
    .split("\n")
    .map((line) => `${prefix}${line}`)
    .join("\n");
  const next =
    value.slice(0, lineStart) + prefixed + value.slice(lineEnd);
  await setEditorContent(next, lineStart + prefixed.length);
}

async function applyCodeBlock() {
  const range = await resolveRange();
  const selected = content.value.slice(range.start, range.end);
  const block = "```\n" + selected + "\n```";
  const next =
    content.value.slice(0, range.start) +
    block +
    content.value.slice(range.end);
  await setEditorContent(next, range.start + 4 + selected.length);
}

async function applyLink() {
  const range = await resolveRange();
  const selected = content.value.slice(range.start, range.end);
  const next =
    content.value.slice(0, range.start) +
    "[" +
    selected +
    "]()" +
    content.value.slice(range.end);
  const cursor = selected
    ? range.start + selected.length + 3
    : range.start + 1;
  await setEditorContent(next, cursor);
}

async function applyImage() {
  const range = await resolveRange();
  const selected = content.value.slice(range.start, range.end);
  uni.showModal({
    title: "插入图片",
    editable: true,
    placeholderText: "粘贴图片链接 https://…",
    success: async (res) => {
      const url = (res.content || "").trim();
      if (!res.confirm || !url) return;
      if (!/^https?:\/\//i.test(url)) {
        uni.showToast({ title: "请输入以 http 开头的图片链接", icon: "none" });
        return;
      }
      const alt = selected || "图片";
      const token = `![${alt}](${url})`;
      const next =
        content.value.slice(0, range.start) +
        token +
        content.value.slice(range.end);
      await setEditorContent(next, range.start + token.length);
    },
  });
}

async function useTool(key: (typeof TOOLS)[number]["key"]) {
  switch (key) {
    case "bold":
      await applyInline("**", "**");
      break;
    case "italic":
      await applyInline("*", "*");
      break;
    case "code":
      await applyInline("`", "`");
      break;
    case "codeblock":
      await applyCodeBlock();
      break;
    case "quote":
      await applyLinePrefix("> ");
      break;
    case "link":
      await applyLink();
      break;
    case "image":
      await applyImage();
      break;
    case "list":
      await applyLinePrefix("- ");
      break;
  }
}
</script>

<style>
.composer {
  margin-top: 40rpx;
  padding: 28rpx;
  background: var(--c-bg);
  border: 1rpx solid var(--c-border);
  border-radius: var(--r-card);
}

.composer__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 20rpx;
}

.composer__title {
  font-size: 30rpx;
  font-weight: 700;
  color: var(--c-fg);
}

.composer__user {
  display: flex;
  align-items: center;
}

.composer__name {
  font-size: 22rpx;
  color: var(--c-fg-muted);
}

.composer__logout {
  margin-left: 16rpx;
  font-size: 22rpx;
  color: var(--c-mint-700);
}

/* ── Reply / edit context ─────────────────────────────────────────── */
.context {
  display: flex;
  align-items: center;
  margin-bottom: 20rpx;
  padding: 16rpx 20rpx;
  background: var(--c-surface);
  border-left: 4rpx solid var(--c-primary);
  border-radius: var(--r-sm);
}

.context--edit {
  border-left-color: var(--c-mint-700);
}

.context__body {
  flex: 1;
  min-width: 0;
}

.context__at {
  display: block;
  font-size: 24rpx;
  font-weight: 600;
  color: var(--c-mint-700);
}

.context__excerpt {
  display: block;
  margin-top: 4rpx;
  overflow: hidden;
  font-size: 22rpx;
  line-height: 1.5;
  color: var(--c-fg-subtle);
  white-space: nowrap;
  text-overflow: ellipsis;
}

.context__cancel {
  flex-shrink: 0;
  margin-left: 16rpx;
  padding: 8rpx 12rpx;
  font-size: 22rpx;
  color: var(--c-fg-muted);
}

.context__cancel--pressed {
  background: var(--c-border);
  border-radius: var(--r-sm);
}

/* ── Login gate (uview inputs keep their own skin) ────────────────── */
.login-card {
  display: flex;
  flex-direction: column;
}

.login-hint {
  margin-bottom: 16rpx;
  font-size: 24rpx;
  color: var(--c-fg-muted);
}

.login-card :deep(.u-input),
.login-card :deep(.u-button) {
  margin-bottom: 12rpx;
}

/* ── Edit / preview tabs ──────────────────────────────────────────── */
.tabs {
  display: inline-flex;
  margin-bottom: 20rpx;
  padding: 4rpx;
  background: var(--c-surface);
  border: 1rpx solid var(--c-border);
  border-radius: var(--r-pill);
}

.tab {
  min-width: 96rpx;
  padding: 8rpx 24rpx;
  font-size: 22rpx;
  font-weight: 600;
  text-align: center;
  color: var(--c-fg-muted);
  border-radius: var(--r-pill);
}

.tab--on {
  background: var(--c-mint-100);
  color: var(--c-mint-700);
}

.tab--pressed {
  opacity: 0.7;
}

/* ── Toolbar ──────────────────────────────────────────────────────── */
.toolbar {
  width: auto;
  margin: 0 -28rpx 16rpx;
  overflow-x: auto;
  white-space: nowrap;
}

.toolbar__inner {
  display: inline-flex;
  padding: 0 28rpx;
}

.tool {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  margin-right: 12rpx;
  padding: 10rpx 18rpx;
  background: var(--c-bg);
  border: 1rpx solid var(--c-border);
  border-radius: var(--r-pill);
}

.tool--pressed {
  background: var(--c-mint-50);
  border-color: var(--c-mint-100);
}

.tool__glyph {
  font-size: 22rpx;
  font-weight: 700;
  font-family: Menlo, Consolas, monospace;
  color: var(--c-mint-700);
}

.tool__label {
  margin-left: 8rpx;
  font-size: 22rpx;
  color: var(--c-fg-muted);
}

/* ── Textarea ─────────────────────────────────────────────────────── */
.input {
  width: 100%;
  height: 240rpx;
  padding: 20rpx;
  font-size: 26rpx;
  line-height: 1.7;
  color: var(--c-fg);
  background: var(--c-surface);
  border: 1rpx solid var(--c-border);
  border-radius: var(--r-sm);
  box-sizing: border-box;
}

.editor__foot {
  display: flex;
  align-items: center;
  margin-top: 16rpx;
}

.editor__count {
  font-size: 22rpx;
  color: var(--c-fg-subtle);
}

.editor__hint {
  margin-left: 16rpx;
  font-size: 22rpx;
  color: var(--c-fg-subtle);
}

.send {
  margin-left: auto;
  padding: 14rpx 36rpx;
  font-size: 26rpx;
  font-weight: 600;
  line-height: 1.2;
  color: var(--c-primary-ink);
  background: var(--c-primary);
  border-radius: var(--r-sm);
}

.send--pressed {
  opacity: 0.75;
}

.send--disabled {
  opacity: 0.4;
}

/* ── Preview ──────────────────────────────────────────────────────── */
.preview {
  min-height: 240rpx;
  padding: 20rpx;
  background: var(--c-surface);
  border: 1rpx solid var(--c-border);
  border-radius: var(--r-sm);
  box-sizing: border-box;
}

.preview__html {
  font-size: 26rpx;
  line-height: 1.7;
  color: var(--c-fg);
  word-break: break-word;
}

.preview__empty {
  font-size: 24rpx;
  color: var(--c-fg-subtle);
}

.composer__error {
  display: block;
  margin-top: 16rpx;
  font-size: 24rpx;
  color: var(--c-coral-700);
}
</style>
