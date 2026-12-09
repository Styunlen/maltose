<template>
  <CodeBlock
    :class="['block', extraClass]"
    :code="code"
    :show-line-numbers="false"
  />
</template>

<script setup lang="ts">
import { computed } from "vue";
import type { PreformattedBlock, SupportedBlock } from "@maltose/blocks";
import CodeBlock from "../blocks/CodeBlock.vue";

defineOptions({ name: "CorePreformatted" });

const props = defineProps<{ block: SupportedBlock; extraClass?: string }>();

const attrs = computed(() => (props.block as PreformattedBlock).attributes);
const code = computed(() => attrs.value.content || "");
</script>
