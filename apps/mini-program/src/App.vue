<script setup lang="ts">
import { onLaunch, onShow, onHide } from "@dcloudio/uni-app";

onLaunch(() => {
  console.log("App Launch");
});
onShow(() => {
  console.log("App Show");
});
onHide(() => {
  console.log("App Hide");
});
</script>

<style lang="scss">
/* Must stay the first rule; uview-plus needs its base styles. */
@import "uview-plus/index.scss";
@import "highlight.js/styles/atom-one-dark.css";
/* Design tokens must land in app.wxss before any block overrides them. */
@import "./styles/theme.scss";
/* Block styles must be global: mini-program components isolate their own
   WXSS, while uni-app sets `addGlobalClass`, so app.wxss is the only layer
   that reaches every block component's inner nodes. */
@import "./styles/wp-blocks.scss";

page {
  --up-primary: #00f0a0;
  --up-light-primary: #00f0a0;
}
</style>
