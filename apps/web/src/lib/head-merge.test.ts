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
  {
    key: "meta:charset",
    kind: "meta",
    source: "core",
    html: '<meta charset="UTF-8">',
  },
  {
    key: "meta:viewport",
    kind: "meta",
    source: "core",
    html: '<meta name="viewport" content="width=device-width">',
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
    expect(keys).not.toContain("meta:description");
    expect(keys).toContain("meta:og:title");
  });

  it("keeps theme, plugin and core styles/stylesheets/scripts", () => {
    const keys = injectableHeadTags(tags, pluginFirst).map((t) => t.key);
    expect(keys).toContain("link:stylesheet:https://wp.test/theme.css");
    expect(keys).toContain("link:stylesheet:https://wp.test/plugin.css");
    expect(keys).toContain(
      "link:stylesheet:https://wp.test/wp-includes/css/dist/block-library/style.min.css",
    );
    expect(keys).toContain("style-id:global-styles-inline-css");
    expect(keys).toContain(
      "script:https://wp.test/wp-includes/js/jquery/jquery.min.js",
    );
    expect(keys).toContain("script:https://cdn.test/analytics.js");
    expect(keys).toContain("inline:script:abc");
  });

  it("always drops generator, charset and viewport", () => {
    const keys = injectableHeadTags(tags, pluginFirst).map((t) => t.key);
    expect(keys).not.toContain("meta:generator");
    expect(keys).not.toContain("meta:charset");
    expect(keys).not.toContain("meta:viewport");
  });
});
