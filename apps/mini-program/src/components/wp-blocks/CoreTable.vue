<template>
  <view :class="['block', 'table', extraClass]">
    <view v-for="(row, rowIndex) in rows" :key="rowIndex" class="table-row">
      <view
        v-for="(cell, cellIndex) in row.cells"
        :key="cellIndex"
        :class="['table-cell', cell.tag === 'th' ? 'table-head' : '']"
      >
        <rich-text :nodes="cell.content || ''" />
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed } from "vue";
import type { SupportedBlock, TableBlock } from "@maltose/blocks";

defineOptions({ name: "CoreTable" });

const props = defineProps<{ block: SupportedBlock; extraClass?: string }>();

const attrs = computed(() => (props.block as TableBlock).attributes);
const rows = computed(() => [
  ...(attrs.value.head || []),
  ...(attrs.value.body || []),
  ...(attrs.value.foot || []),
]);
</script>
