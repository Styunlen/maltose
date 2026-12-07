<template>
  <view class="code-block">
    <view class="code-header">
      <text class="code-lang">{{ languageLabel }}</text>
      <text class="code-copy" @click="copy">复制</text>
    </view>
    <scroll-view scroll-x class="code-scroll">
      <view class="code-body">
        <view v-if="showLineNumbers" class="line-numbers">
          <text v-for="line in lineCount" :key="line" class="line-number">{{ line }}</text>
        </view>
        <rich-text class="code-html" :nodes="highlightedHtml" />
      </view>
    </scroll-view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import hljs from "highlight.js/lib/core";
import javascript from "highlight.js/lib/languages/javascript";
import typescript from "highlight.js/lib/languages/typescript";
import xml from "highlight.js/lib/languages/xml";
import css from "highlight.js/lib/languages/css";
import json from "highlight.js/lib/languages/json";
import bash from "highlight.js/lib/languages/bash";
import python from "highlight.js/lib/languages/python";
import go from "highlight.js/lib/languages/go";
import rust from "highlight.js/lib/languages/rust";
import java from "highlight.js/lib/languages/java";
import c from "highlight.js/lib/languages/c";
import cpp from "highlight.js/lib/languages/cpp";
import sql from "highlight.js/lib/languages/sql";
import yaml from "highlight.js/lib/languages/yaml";
import markdown from "highlight.js/lib/languages/markdown";

const props = withDefaults(
  defineProps<{
    code: string;
    langHint?: string;
    showLineNumbers?: boolean;
  }>(),
  {
    langHint: "",
    showLineNumbers: true,
  },
);

hljs.registerLanguage("javascript", javascript);
hljs.registerLanguage("typescript", typescript);
hljs.registerLanguage("xml", xml);
hljs.registerLanguage("css", css);
hljs.registerLanguage("json", json);
hljs.registerLanguage("bash", bash);
hljs.registerLanguage("python", python);
hljs.registerLanguage("go", go);
hljs.registerLanguage("rust", rust);
hljs.registerLanguage("java", java);
hljs.registerLanguage("c", c);
hljs.registerLanguage("cpp", cpp);
hljs.registerLanguage("sql", sql);
hljs.registerLanguage("yaml", yaml);
hljs.registerLanguage("markdown", markdown);

const ALIASES: Record<string, string> = {
  js: "javascript",
  ts: "typescript",
  html: "xml",
  vue: "xml",
  sh: "bash",
  shell: "bash",
  py: "python",
  yml: "yaml",
  md: "markdown",
};

const language = computed(() => {
  const hint = props.langHint.match(/language-([\w-]+)/i)?.[1]?.toLowerCase();
  if (!hint) return "";
  const normalized = ALIASES[hint] || hint;
  return hljs.getLanguage(normalized) ? normalized : "";
});

const languageLabel = computed(() => language.value || "text");
const sourceCode = computed(() =>
  (props.code || "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&"),
);
const lineCount = computed(() => Math.max(1, sourceCode.value.split("\n").length));

const highlightedHtml = computed(() => {
  const code = sourceCode.value;
  try {
    const value = language.value
      ? hljs.highlight(code, { language: language.value }).value
      : hljs.highlightAuto(code).value;
    return `<pre class="hljs"><code>${value}</code></pre>`;
  } catch {
    return `<pre class="hljs"><code>${escapeHtml(code)}</code></pre>`;
  }
});

const copied = ref(false);

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function copy() {
  uni.setClipboardData({
    data: sourceCode.value,
    success: () => {
      copied.value = true;
      setTimeout(() => {
        copied.value = false;
      }, 1200);
    },
  });
}
</script>

<style>
.code-block {
  margin: 24rpx 0;
  overflow: hidden;
  background: #1e1e2e;
  border-radius: 16rpx;
}

.code-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16rpx 24rpx;
  background: #181825;
}

.code-lang {
  font-size: 22rpx;
  color: #a6adc8;
}

.code-copy {
  font-size: 22rpx;
  color: #00f0a0;
}

.code-scroll {
  width: 100%;
}

.code-body {
  display: flex;
  padding: 20rpx 0;
}

.line-numbers {
  flex-shrink: 0;
  padding: 0 16rpx 0 20rpx;
  border-right: 1px solid #313244;
}

.line-number {
  display: block;
  height: 40rpx;
  line-height: 40rpx;
  font-size: 22rpx;
  color: #6c7086;
  text-align: right;
}

.code-html {
  flex: 1;
  padding: 0 20rpx;
  font-size: 24rpx;
  line-height: 40rpx;
  color: #cdd6f4;
  white-space: pre;
}
</style>
