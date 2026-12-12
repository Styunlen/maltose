<template>
  <!-- mp-weixin cannot resolve <component :is>: uni-app's platform matrix
       marks it unsupported and the template compiler refuses to emit dynamic
       components. Every block therefore needs an explicit static branch here.
       `wp-blocks/index.ts` is the source of truth these branches mirror. -->
  <view v-if="isHidden" />

  <CoreParagraph
    v-else-if="componentKey === 'CoreParagraph'"
    :block="block"
    :extra-class="extraClass"
  />
  <CoreHeading
    v-else-if="componentKey === 'CoreHeading'"
    :block="block"
    :extra-class="extraClass"
  />
  <CoreImage
    v-else-if="componentKey === 'CoreImage'"
    :block="block"
    :extra-class="extraClass"
  />
  <CoreList
    v-else-if="componentKey === 'CoreList'"
    :block="block"
    :extra-class="extraClass"
  />
  <CoreQuote
    v-else-if="componentKey === 'CoreQuote'"
    :block="block"
    :extra-class="extraClass"
  />
  <CoreCode
    v-else-if="componentKey === 'CoreCode'"
    :block="block"
    :extra-class="extraClass"
  />
  <CorePreformatted
    v-else-if="componentKey === 'CorePreformatted'"
    :block="block"
    :extra-class="extraClass"
  />
  <CoreSeparator
    v-else-if="componentKey === 'CoreSeparator'"
    :block="block"
    :extra-class="extraClass"
  />
  <CoreSpacer
    v-else-if="componentKey === 'CoreSpacer'"
    :block="block"
    :extra-class="extraClass"
  />
  <CoreHtml
    v-else-if="componentKey === 'CoreHtml'"
    :block="block"
    :extra-class="extraClass"
  />
  <CoreTable
    v-else-if="componentKey === 'CoreTable'"
    :block="block"
    :extra-class="extraClass"
  />

  <CoreVideo
    v-else-if="componentKey === 'CoreVideo'"
    :block="block"
    :extra-class="extraClass"
  />
  <CoreAudio
    v-else-if="componentKey === 'CoreAudio'"
    :block="block"
    :extra-class="extraClass"
  />
  <CoreVerse
    v-else-if="componentKey === 'CoreVerse'"
    :block="block"
    :extra-class="extraClass"
  />
  <CoreMediaText
    v-else-if="componentKey === 'CoreMediaText'"
    :block="block"
    :extra-class="extraClass"
  />
  <CoreEmbed
    v-else-if="componentKey === 'CoreEmbed'"
    :block="block"
    :extra-class="extraClass"
  />
  <CoreButton
    v-else-if="componentKey === 'CoreButton'"
    :block="block"
    :extra-class="extraClass"
  />
  <CoreFile
    v-else-if="componentKey === 'CoreFile'"
    :block="block"
    :extra-class="extraClass"
  />
  <CoreShortcode
    v-else-if="componentKey === 'CoreShortcode'"
    :block="block"
    :extra-class="extraClass"
  />

  <!-- Containers keep the original layout: one `.block` wrapper from
       BlockChildren, `.columns` only for CoreColumns. A per-container
       component would add a second wrapper and double the margin. -->
  <BlockChildren
    v-else-if="isContainer"
    :blocks="innerBlocks"
    :layout="containerLayout"
  />

  <Unsupported v-else :block="block" :extra-class="extraClass" />
</template>

<script setup lang="ts">
import { computed } from "vue";
import { mergeBlockClasses, type SupportedBlock } from "@maltose/blocks";
import {
  HIDDEN_BLOCK_TYPES,
  isContainerKey,
  resolveComponentKey,
} from "./wp-blocks";
import BlockChildren from "./blocks/BlockChildren.vue";
import Unsupported from "./wp-blocks/Unsupported.vue";
import CoreParagraph from "./wp-blocks/CoreParagraph.vue";
import CoreHeading from "./wp-blocks/CoreHeading.vue";
import CoreImage from "./wp-blocks/CoreImage.vue";
import CoreList from "./wp-blocks/CoreList.vue";
import CoreQuote from "./wp-blocks/CoreQuote.vue";
import CoreCode from "./wp-blocks/CoreCode.vue";
import CorePreformatted from "./wp-blocks/CorePreformatted.vue";
import CoreSeparator from "./wp-blocks/CoreSeparator.vue";
import CoreSpacer from "./wp-blocks/CoreSpacer.vue";
import CoreHtml from "./wp-blocks/CoreHtml.vue";
import CoreTable from "./wp-blocks/CoreTable.vue";
import CoreVideo from "./wp-blocks/CoreVideo.vue";
import CoreAudio from "./wp-blocks/CoreAudio.vue";
import CoreVerse from "./wp-blocks/CoreVerse.vue";
import CoreMediaText from "./wp-blocks/CoreMediaText.vue";
import CoreEmbed from "./wp-blocks/CoreEmbed.vue";
import CoreButton from "./wp-blocks/CoreButton.vue";
import CoreFile from "./wp-blocks/CoreFile.vue";
import CoreShortcode from "./wp-blocks/CoreShortcode.vue";

// uni-app does not register a component inside its own `usingComponents`,
// so this file cannot recurse into itself; BlockChildren owns the child list
// and re-imports this component (the same two-node cycle the old renderer had).
defineOptions({ name: "BlockRenderer" });

const props = defineProps<{ block: SupportedBlock }>();

const componentKey = computed(() => resolveComponentKey(props.block.type));
const isHidden = computed(() => HIDDEN_BLOCK_TYPES.has(props.block.type));
const isContainer = computed(() => isContainerKey(componentKey.value));
const containerLayout = computed<"columns" | "buttons" | undefined>(() => {
  if (componentKey.value === "CoreColumns") return "columns";
  if (componentKey.value === "CoreButtons") return "buttons";
  return undefined;
});
const innerBlocks = computed(() => props.block.innerBlocks || []);
// Same class contract as the web renderer (Gutenberg classes + `wp-block`).
const extraClass = computed(() => mergeBlockClasses(props.block));
</script>
