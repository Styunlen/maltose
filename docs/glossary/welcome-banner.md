# 术语表 (Glossary) — 首页欢迎横幅（WelcomeBanner）

## WelcomeBanner（欢迎横幅）

首页第一屏的全屏品牌横幅（`src/components/Hero.astro` 中带 `data-maltose-home-hero` 的 `.brand-hero` 区块 + 其后的固定 backdrop）。没有点击门槛；文档从 y=0 开始就在横幅上。横幅高度 H 以一个视口为基准（`100dvh`），页面纵向滚动始终由文档持有。

## 首屏区与原生吸附（banner zone / CSS Scroll Snap）

桌面端首页第 1 页（`min-width: 768px`）只有两个静止点：`0`（横幅）与 `H`（内容顶部）；内容区（`≥ H`）内部仍可自由滚动。移动端（`≤767px`）隐藏横幅，`/page/2+` 没有 Hero，均不启用首页吸附。容差 ±16px（`SNAP_EPS`）用于识别两个静止端。

`html[data-home-snap]` 使用 `scroll-snap-type: y mandatory`，`.homepage-intro`（0）与 `[data-slot="sidebar-wrapper"]`（H）设置 `scroll-snap-align: start; scroll-snap-stop: always`。**没有任何 JS 守卫、wheel/keydown 拦截或程序化翻页 `scrollTo`**；吸附、惯性、键盘翻页全部交给浏览器。旧的手动速度阈值控制器已移除。

已知行为差异（纯 CSS 原生吸附的代价）：

- 慢滚不再能停在 Hero 半路；浏览器会吸回最近的 `0` 或 `H`。
- 单次很大的滚轮可能越过 `H` 停在内容区中间，而不是每次精确落在 `H`。
- 从内容深处向上滚若以大增量越过 `H`，可能直接回到 Hero，不再严格保证“先吸收在 H、下一次手势才回 Hero”。
- 键盘 `PageUp`/`PageDown`/`Space`/方向键使用浏览器原生滚动 + CSS Snap，不再自定义整页切换。
- `prefers-reduced-motion: reduce` 下仍保留原生吸附（不启用 Lenis、无 JS 动画）。
- 不支持 CSS Scroll Snap 的浏览器退回普通原生滚动，不执行任何 JS 吸附逻辑。

兼容性：CSS Scroll Snap 自 Chrome/Android Chrome 69+、Edge 79+、Firefox 68+、Safari/iOS Safari 11+、Opera 64+ 起可用；IE/旧 EdgeHTML/Safari 9–10 仅旧规范或部分支持。`scroll-snap-stop` 为渐进增强。站点现有 `oklch()` / `color-mix()` / `100dvh` 已要求更现代的浏览器，因此当前设计可见的浏览器均支持 CSS Scroll Snap。

## 背景轮播（backdrop carousel）

横幅固定 backdrop 内的图片轮播层：**优先**读取运行时 `public/banner-urls.json`（http(s) URL 数组；支持 `{url}`；去重、上限 40；按文件 mtime 缓存，改文件即生效、无需重启/重建；`BANNER_URLS_FILE` 可覆盖路径），为空或不可读时回退到 `src/assets/banner/` 的构建期占位图。每个请求随机打乱顺序、全部轮播，每张约 5.5s、1.2s 交叉淡化（仅 opacity）；图片由访客浏览器直连远程 CDN（`referrerpolicy="no-referrer"`），服务器不转发图片；加载失败的图标记挑过；页签隐藏或横幅滚出视口时暂停；reduced-motion 下保持单张静态图。图片层（z-index -2）上方叠品牌渐变遮罩 veil（z-index -1，~0.68 透明度），效果层在最上。`scripts/bing-wallpapers.mjs` 可从必应 `HPImageArchive` 生成该 JSON。图片层不接收指针事件且 `aria-hidden`。

## Lenis（非首页第 1 页的平滑滚动）

参考站同款平滑滚动库（`src/scripts/smooth-scroll.ts`）：桌面端除首页第 1 页外保持 Lenis 平滑滚轮（duration 1.2s、默认 easing），触摸保持原生（`syncTouch: false`），`prefers-reduced-motion` 下完全不初始化；实例暴露为 `window.__lenis`，并在 ClientRouter 导航前后 stop/start/resize。桌面首页第 1 页（`data-home-snap` 且 `min-width: 768px`）销毁/跳过 Lenis，改由纯 CSS Scroll Snap 处理分页。内滚容器标注 `data-lenis-prevent`（纵向）或 `data-lenis-prevent-horizontal`（横向）；程序化滚动走 `src/lib/scroll.ts`（优先 `lenis.scrollTo`）。见 ADR-0041 及其 2026-12-27 更新。
