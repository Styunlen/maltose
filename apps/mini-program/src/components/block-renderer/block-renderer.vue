<template>
  <view v-if="isHidden" />

  <view v-else-if="block.type === 'CoreParagraph'" class="block block-paragraph">
    <rich-text :nodes="attrs.content || block.renderedHtml || ''" />
  </view>

  <view v-else-if="block.type === 'CoreHeading'" class="block">
    <view :class="['heading', headingClass]">
      <rich-text :nodes="attrs.content || block.renderedHtml || ''" />
    </view>
  </view>

  <view v-else-if="block.type === 'CoreImage'" class="block block-image">
    <image
      v-if="attrs.url"
      class="image"
      :src="attrs.url"
      mode="widthFix"
      lazy-load
    />
    <view v-if="attrs.caption" class="caption">
      <rich-text :nodes="attrs.caption" />
    </view>
  </view>

  <view v-else-if="block.type === 'CoreList' || block.type === 'CoreListItem'" class="block block-list">
    <rich-text :nodes="block.renderedHtml || attrs.values || attrs.content || ''" />
  </view>

  <view v-else-if="block.type === 'CoreQuote' || block.type === 'CorePullquote'" class="block block-quote">
    <rich-text :nodes="attrs.value || block.renderedHtml || ''" />
    <view v-if="attrs.citation" class="citation">
      <rich-text :nodes="attrs.citation" />
    </view>
  </view>

  <CodeBlock
    v-else-if="block.type === 'CoreCode'"
    class="block"
    :code="attrs.content || ''"
    :lang-hint="attrs.cssClassName || block.renderedHtml || ''"
  />

  <CodeBlock
    v-else-if="block.type === 'CorePreformatted'"
    class="block"
    :code="attrs.content || ''"
    :show-line-numbers="false"
  />

  <view v-else-if="block.type === 'CoreSeparator'" class="block separator" />

  <view
    v-else-if="block.type === 'CoreSpacer'"
    class="block"
    :style="{ height: attrs.spacerHeight || attrs.height || '1em' }"
  />

  <view v-else-if="block.type === 'CoreHtml' || block.type === 'CoreFreeform' || block.type === 'CoreGallery'" class="block">
    <rich-text :nodes="attrs.content || block.renderedHtml || ''" />
  </view>

  <view v-else-if="block.type === 'CoreTable'" class="block table">
    <view v-for="(row, rowIndex) in tableRows" :key="rowIndex" class="table-row">
      <view
        v-for="(cell, cellIndex) in row.cells"
        :key="cellIndex"
        :class="['table-cell', cell.tag === 'th' ? 'table-head' : '']"
      >
        <rich-text :nodes="cell.content || ''" />
      </view>
    </view>
  </view>

  <BlockChildren
    v-else-if="isContainer"
    :blocks="block.innerBlocks || []"
    :columns="block.type === 'CoreColumns'"
  />

  <view v-else class="block">
    <rich-text :nodes="block.renderedHtml || attrs.content || ''" />
  </view>
</template>

<script setup lang="ts">
import { computed } from "vue";
import type { SupportedBlock } from "@maltose/blocks";
import CodeBlock from "../blocks/CodeBlock.vue";
import BlockChildren from "../blocks/BlockChildren.vue";

defineOptions({ name: "BlockRenderer" });

const props = defineProps<{ block: SupportedBlock }>();

const attrs = computed<Record<string, any>>(() => props.block.attributes || {});
const isHidden = computed(() => ["CoreNextpage", "CoreMore"].includes(props.block.type));
const headingClass = computed(() => `h${attrs.value.level || 2}`);
const tableRows = computed<any[]>(() => [
  ...(attrs.value.head || []),
  ...(attrs.value.body || []),
  ...(attrs.value.foot || []),
]);
const isContainer = computed(() =>
  ["CoreGroup", "CoreColumns", "CoreColumn", "CoreButtons"].includes(
    props.block.type,
  ),
);
</script>

<style>
.block {
  margin: 24rpx 0;
}

.block-paragraph {
  font-size: 30rpx;
  line-height: 1.8;
  color: #1f2937;
}

.heading {
  margin: 40rpx 0 20rpx;
  font-weight: 600;
  line-height: 1.35;
  color: #0f172a;
}

.h1 {
  font-size: 44rpx;
}

.h2 {
  font-size: 40rpx;
}

.h3 {
  font-size: 36rpx;
}

.h4,
.h5,
.h6 {
  font-size: 32rpx;
}

.image {
  display: block;
  width: 100%;
  border-radius: 16rpx;
}

.caption {
  margin-top: 12rpx;
  font-size: 24rpx;
  color: #64748b;
  text-align: center;
}

.block-list {
  font-size: 30rpx;
  line-height: 1.8;
  color: #1f2937;
}

.block-quote {
  padding: 24rpx;
  background: #f1f5f9;
  border-left: 6rpx solid #00f0a0;
  border-radius: 12rpx;
  font-size: 28rpx;
  line-height: 1.8;
  color: #334155;
}

.citation {
  margin-top: 12rpx;
  font-size: 24rpx;
  color: #64748b;
}

.separator {
  height: 2rpx;
  background: #e2e8f0;
}

.table {
  overflow-x: auto;
  border: 1rpx solid #e2e8f0;
  border-radius: 12rpx;
}

.table-row {
  display: flex;
  border-bottom: 1rpx solid #e2e8f0;
}

.table-row:last-child {
  border-bottom: 0;
}

.table-cell {
  flex: 1;
  min-width: 160rpx;
  padding: 16rpx;
  font-size: 24rpx;
  line-height: 1.6;
  color: #334155;
  border-right: 1rpx solid #e2e8f0;
}

.table-cell:last-child {
  border-right: 0;
}

.table-head {
  font-weight: 600;
  background: #f8fafc;
}

.columns {
  display: flex;
  flex-direction: column;
}
</style>
