<template>
  <CodeBlock
    :class="['block', extraClass]"
    :code="code"
    :lang-hint="langHint"
  />
</template>

<script setup lang="ts">
import { computed } from "vue";
import type { CodeBlock as CodeBlockModel, SupportedBlock } from "@maltose/blocks";
import CodeBlock from "../blocks/CodeBlock.vue";

defineOptions({ name: "CoreCode" });

const props = defineProps<{ block: SupportedBlock; extraClass?: string }>();

const attrs = computed(() => (props.block as CodeBlockModel).attributes);
const code = computed(() => attrs.value.content || "");
const langHint = computed(
  () => attrs.value.cssClassName || props.block.renderedHtml || "",
);
</script>
