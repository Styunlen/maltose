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

page {
  --up-primary: #00f0a0;
  --up-light-primary: #00f0a0;
}
</style>
