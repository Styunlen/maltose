<template>
  <view class="page">
    <text class="title">Maltose</text>
    <text class="line">core date: {{ formatted }}</text>
    <text class="line">chat sections: {{ sectionCount }}</text>
    <button class="counter" @click="increment">count: {{ count }}</button>
  </view>
</template>

<script setup lang="ts">
import { atom } from "nanostores";
import {
  buildChatSections,
  formatPostDate,
  type FlatComment,
} from "@maltose/core";
import { useStore } from "@/composables/useStore";

const counter = atom(0);
const count = useStore(counter);

const formatted = formatPostDate("2026-12-07T09:00:00", true);

const comment = (id: number, date: string): FlatComment => ({
  id: String(id),
  databaseId: id,
  parentId: null,
  content: `sample ${id}`,
  author: {
    node: {
      name: "Alice",
      databaseId: 1,
      avatar: { url: "", size: 48 },
    },
  },
  date,
  ua: { browser: "Chrome 130", os: "macOS", device: "Desktop" },
  commentGeo: { country: "CN", province: "Zhejiang" },
  children: [],
});

const sectionCount = buildChatSections([
  comment(1, "2026-12-07T09:00:00"),
  comment(2, "2026-12-07T09:05:00"),
]).length;

function increment() {
  counter.set(counter.get() + 1);
}
</script>

<style>
.page {
  display: flex;
  flex-direction: column;
  gap: 24rpx;
  padding: 48rpx 32rpx;
}

.title {
  font-size: 44rpx;
  font-weight: 600;
  color: #0f172a;
}

.line {
  font-size: 28rpx;
  color: #475569;
}

.counter {
  margin-top: 16rpx;
  background: #00f0a0;
  color: #0f172a;
  border-radius: 12rpx;
}
</style>
