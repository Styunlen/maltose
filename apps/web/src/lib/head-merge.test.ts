import { describe, expect, it } from "vitest";
import {
  astroShouldRender,
  injectableHeadTags,
  type HeadPolicy,
  type HeadTag,
} from "./head-merge";

const pluginFirst: HeadPolicy = { default: "plugin", overrides: {} };
const astroFirst: HeadPolicy = {
  default: "astro",
  overrides: { "meta:robots": "astro" },
};

const tags: HeadTag[] = [
  { key: "title", kind: "title", source: "plugin", html: "<title>WP</title>" },
  {
    key: "meta:description",
    kind: "meta",
    source: "plugin",
    html: '<meta name="description" content="WP desc">',
  },
  {
    key: "link:stylesheet:https://wp.test/theme.css",
    kind: "link",
    source: "theme",
    html: '<link rel="stylesheet" href="https://wp.test/theme.css">',
  },
  {
    key: "link:stylesheet:https://wp.test/plugin.css",
    kind: "link",
    source: "plugin",
    html: '<link rel="stylesheet" href="https://wp.test/plugin.css">',
  },
  {
    key: "link:stylesheet:https://wp.test/wp-includes/css/dist/block-library/style.min.css",
    kind: "link",
    source: "core",
    html: '<link rel="stylesheet" href="https://wp.test/wp-includes/css/dist/block-library/style.min.css">',
  },
  {
    key: "script:https://wp.test/wp-includes/js/jquery/jquery.min.js",
    kind: "script",
    source: "core",
    html: '<script src="https://wp.test/wp-includes/js/jquery/jquery.min.js"></script>',
  },
  {
    key: "script:https://cdn.test/analytics.js",
    kind: "script",
    source: "external",
    html: '<script src="https://cdn.test/analytics.js"></script>',
  },
  {
    key: "script-id:kadence-blocks-progress-bar-js-extra",
    kind: "script",
    source: "inline",
    html: '<script id="kadence-blocks-progress-bar-js-extra">var x=1;</script>',
  },
  {
    key: "inline:script:abc",
    kind: "script",
    source: "inline",
    html: "<script>analytics()</script>",
  },
  {
    key: "style-id:global-styles-inline-css",
    kind: "style",
    source: "inline",
    html: "<style id=\"global-styles-inline-css\">body{}</style>",
  },
  {
    key: "meta:og:title",
    kind: "meta",
    source: "plugin",
    html: '<meta property="og:title" content="WP">',
  },
  {
    key: "meta:generator",
    kind: "meta",
    source: "core",
    html: '<meta name="generator" content="WordPress 7.2">',
  },
];

describe("head merge", () => {
  it("plugin-first keeps WP title and suppresses Astro", () => {
    expect(astroShouldRender("title", tags, pluginFirst)).toBe(false);
    expect(injectableHeadTags(tags, pluginFirst).map((t) => t.key)).toContain(
      "title",
    );
  });

  it("astro-first drops WP title but keeps plugin-only tags", () => {
    expect(astroShouldRender("title", tags, astroFirst)).toBe(true);
    const keys = injectableHeadTags(tags, astroFirst).map((t) => t.key);
    expect(keys).not.toContain("title");
    expect(keys).toContain("meta:og:title");
  });

  it("assetBridge drops styles, stylesheets, generator and non-config inline scripts", () => {
    const keys = injectableHeadTags(tags, pluginFirst, {
      styleMode: "assetBridge",
    }).map((t) => t.key);
    expect(keys).not.toContain("link:stylesheet:https://wp.test/theme.css");
    expect(keys).not.toContain("link:stylesheet:https://wp.test/plugin.css");
    expect(keys).not.toContain(
      "link:stylesheet:https://wp.test/wp-includes/css/dist/block-library/style.min.css",
    );
    expect(keys).not.toContain("style-id:global-styles-inline-css");
    expect(keys).not.toContain("meta:generator");
    expect(keys).not.toContain("inline:script:abc");
    expect(keys).toContain("script-id:kadence-blocks-progress-bar-js-extra");
  });

  it("wordpressHead keeps WordPress CSS and drops duplicated WP scripts", () => {
    const keys = injectableHeadTags(tags, pluginFirst, {
      styleMode: "wordpressHead",
    }).map((t) => t.key);
    expect(keys).toContain("link:stylesheet:https://wp.test/plugin.css");
    expect(keys).toContain(
      "link:stylesheet:https://wp.test/wp-includes/css/dist/block-library/style.min.css",
    );
    expect(keys).toContain("style-id:global-styles-inline-css");
    expect(keys).not.toContain("link:stylesheet:https://wp.test/theme.css");
    // JS stays on the asset bridge; wp_head copies would double-load jQuery.
    expect(keys).not.toContain(
      "script:https://wp.test/wp-includes/js/jquery/jquery.min.js",
    );
    expect(keys).toContain("script:https://cdn.test/analytics.js");
    expect(keys).toContain("script-id:kadence-blocks-progress-bar-js-extra");
  });

  it("wordpressHead can opt into theme styles", () => {
    const keys = injectableHeadTags(tags, pluginFirst, {
      styleMode: "wordpressHead",
      includeThemeStyles: true,
    }).map((t) => t.key);
    expect(keys).toContain("link:stylesheet:https://wp.test/theme.css");
  });
});
