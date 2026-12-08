<template>
  <view class="composer">
    <view class="composer-head">
      <text class="composer-title">发表评论</text>
      <view v-if="session" class="composer-user">
        <text class="composer-name">{{ session.user?.name || "已登录" }}</text>
        <text class="composer-logout" @click="logout">退出</text>
      </view>
    </view>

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

    <view v-else class="editor">
      <up-textarea
        v-model="content"
        placeholder="写下你的评论…"
        :maxlength="2000"
        count
      />
      <view class="editor-actions">
        <text class="editor-count">{{ content.length }}/2000</text>
        <up-button
          type="primary"
          size="small"
          text="发表"
          :loading="submitting"
          :disabled="!content.trim()"
          @click="submit"
        />
      </view>
    </view>

    <text v-if="error" class="composer-error">{{ error }}</text>
  </view>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { useStore } from "@/composables/useStore";
import { authStore, setAuthStore, clearAuthStore } from "@/stores/auth-store";
import {
  clearAuth,
  sendOtp,
  verifyOtp,
  type AuthSession,
} from "@/lib/auth";
import { createComment } from "@/api/comments";

const props = defineProps<{ postDatabaseId: number }>();
const emit = defineEmits<{ submitted: [] }>();

const session = useStore(authStore);

const email = ref("");
const code = ref("");
const sent = ref(false);
const sending = ref(false);
const verifying = ref(false);
const submitting = ref(false);
const content = ref("");
const error = ref("");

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
}

async function submit() {
  error.value = "";
  if (!session.value?.authToken) {
    error.value = "请先登录";
    return;
  }
  if (!content.value.trim()) {
    error.value = "评论内容不能为空";
    return;
  }
  submitting.value = true;
  try {
    await createComment(props.postDatabaseId, content.value.trim());
    content.value = "";
    emit("submitted");
  } catch (err) {
    error.value = err instanceof Error ? err.message : "评论提交失败";
  } finally {
    submitting.value = false;
  }
}
</script>

<style>
.composer {
  margin-top: 40rpx;
  padding: 24rpx;
  background: #ffffff;
  border: 1rpx solid #e2e8f0;
  border-radius: 20rpx;
}

.composer-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16rpx;
}

.composer-title {
  font-size: 30rpx;
  font-weight: 600;
  color: #0f172a;
}

.composer-user {
  display: flex;
  align-items: center;
}

.composer-name {
  font-size: 24rpx;
  color: #64748b;
}

.composer-logout {
  margin-left: 16rpx;
  font-size: 22rpx;
  color: #0f766e;
}

.login-card,
.editor {
  display: flex;
  flex-direction: column;
}

.login-hint {
  margin-bottom: 16rpx;
  font-size: 24rpx;
  color: #94a3b8;
}

.login-card :deep(.u-input),
.login-card :deep(.u-button) {
  margin-bottom: 12rpx;
}

.editor-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 12rpx;
}

.editor-count {
  font-size: 22rpx;
  color: #94a3b8;
}

.composer-error {
  display: block;
  margin-top: 12rpx;
  font-size: 24rpx;
  color: #dc2626;
}
</style>
