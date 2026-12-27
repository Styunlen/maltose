import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { BlockRendererProps, SupportedBlock } from "@lib/blocks/types";
import { WEB_RENDERED_TYPES } from "@maltose/blocks";
import BlockRenderer from "../BlockRenderer";
import wpBlocks from "./";
import Unsupported from "./Unsupported";

type RenderableComponent = (props: any) => React.ReactNode;

interface BlockFixture {
  name: string;
  type: string;
  Component: RenderableComponent;
  block: SupportedBlock;
  props?: Partial<BlockRendererProps>;
  contains: string[];
}

let fixtureId = 0;

function makeBlock(
  type: string,
  attributes: Record<string, unknown> = {},
  extra: Partial<SupportedBlock> = {},
): SupportedBlock {
  fixtureId += 1;
  return {
    type,
    name: type,
    clientId: `fixture-${type}-${fixtureId}`,
    attributes,
    innerBlocks: [],
    ...extra,
  } as SupportedBlock;
}

function makeFixture(
  name: string,
  type: string,
  Component: RenderableComponent,
  attributes: Record<string, unknown>,
  contains: string[],
  extra: Partial<SupportedBlock> = {},
  props?: Partial<BlockRendererProps>,
): BlockFixture {
  return {
    name,
    type,
    Component,
    block: makeBlock(type, attributes, extra),
    props,
    contains,
  };
}

const fixtures: BlockFixture[] = [
  makeFixture(
    "CoreParagraph",
    "CoreParagraph",
    wpBlocks.CoreParagraph,
    { content: "Paragraph text" },
    ["<p", "Paragraph text"],
  ),
  makeFixture(
    "CoreHeading",
    "CoreHeading",
    wpBlocks.CoreHeading,
    { content: "Heading text", level: 2 },
    ["<h2", 'id="heading-text"', "Heading text"],
  ),
  makeFixture(
    "CoreImage",
    "CoreImage",
    wpBlocks.CoreImage,
    {
      url: "https://example.com/photo-800x600.jpg",
      alt: "Alt text",
      caption: "Caption text",
      width: 800,
      height: 600,
    },
    ["data-src=\"https://example.com/photo-800x600.jpg\"", "Alt text", "Caption text"],
  ),
  makeFixture(
    "CoreCode",
    "CoreCode",
    wpBlocks.CoreCode,
    { content: "const answer = 42;", cssClassName: "language-ts" },
    ["const answer = 42;", 'title="复制代码"', 'title="切换自动换行"'],
    { cssClassNames: ["language-ts"] },
  ),
  makeFixture(
    "CorePreformatted",
    "CorePreformatted",
    wpBlocks.CorePreformatted,
    { content: "Preformatted text" },
    ["<pre", "Preformatted text"],
  ),
  makeFixture(
    "CoreList",
    "CoreList",
    wpBlocks.CoreList,
    { ordered: true, values: "<li>One</li>" },
    ["<ol", "One"],
    { renderedHtml: "<li>One</li>" },
  ),
  makeFixture(
    "CoreListItem",
    "CoreListItem",
    wpBlocks.CoreListItem,
    { content: "List item text" },
    ["<li", "List item text"],
  ),
  makeFixture(
    "CoreQuote",
    "CoreQuote",
    wpBlocks.CoreQuote,
    { value: "<p>Quoted text</p>", citation: "Quote author" },
    ["Quoted text", "Quote author"],
  ),
  makeFixture(
    "CoreTable",
    "CoreTable",
    wpBlocks.CoreTable,
    {
      head: [
        {
          cells: [
            { align: "", content: "Head cell", colspan: "", rowspan: "", scope: "col", tag: "th" },
          ],
        },
      ],
      body: [
        {
          cells: [
            { align: "center", content: "Body cell", colspan: "", rowspan: "", scope: "", tag: "td" },
          ],
        },
      ],
      foot: [],
    },
    ["<table", "wp-block-table", "Head cell", "Body cell"],
  ),
  makeFixture(
    "Columns",
    "CoreColumns",
    wpBlocks.Columns,
    { isStackedOnMobile: true },
    ["wp-block-columns"],
  ),
  makeFixture(
    "CoreColumn",
    "CoreColumn",
    wpBlocks.CoreColumn,
    { width: "50%" },
    ["wp-block-column", "md:w-1/2"],
  ),
  makeFixture(
    "CoreGroup",
    "CoreGroup",
    wpBlocks.CoreGroup,
    { tagName: "section" },
    ["<section", "wp-block-group"],
  ),
  makeFixture(
    "CoreEmbed",
    "CoreEmbed",
    wpBlocks.CoreEmbed,
    {
      url: "https://example.com/embed",
      caption: "Embed caption",
      allowResponsive: true,
    },
    [
      '<iframe src="https://example.com/embed"',
      'title="嵌入内容"',
      "Embed caption",
    ],
  ),
  makeFixture(
    "CoreHtml",
    "CoreHtml",
    wpBlocks.CoreHtml,
    { content: "<div>Custom HTML</div>" },
    ["wp-block-html", "Custom HTML"],
  ),
  makeFixture(
    "CoreSpacer",
    "CoreSpacer",
    wpBlocks.CoreSpacer,
    { spacerHeight: "2rem" },
    ["wp-block-spacer", "2rem"],
  ),
  makeFixture(
    "CoreVideo",
    "CoreVideo",
    wpBlocks.CoreVideo,
    {
      src: "https://example.com/video.mp4",
      poster: "https://example.com/poster.jpg",
      caption: "Video caption",
    },
    ["wp-block-video", 'data-src="https://example.com/video.mp4"', "Video caption"],
  ),
  makeFixture(
    "CoreButtons",
    "CoreButtons",
    wpBlocks.CoreButtons,
    {},
    ["wp-block-buttons"],
  ),
  makeFixture(
    "CoreButton",
    "CoreButton",
    wpBlocks.CoreButton,
    { text: "Click me", url: "https://example.com" },
    ['<a href="https://example.com"', "Click me"],
  ),
  makeFixture(
    "CoreFile",
    "CoreFile",
    wpBlocks.CoreFile,
    {
      href: "https://example.com/file.pdf",
      fileName: "File.pdf",
      showDownloadButton: true,
    },
    ["wp-block-file", "File.pdf", "wp-block-file__button"],
  ),
  makeFixture(
    "CoreShortcode",
    "CoreShortcode",
    wpBlocks.CoreShortcode,
    { content: "Shortcode raw text" },
    ["Shortcode raw text"],
  ),
  makeFixture(
    "CoreSeparator",
    "CoreSeparator",
    wpBlocks.CoreSeparator,
    { opacity: true },
    ["<hr", "wp-block-separator", "opacity:0.3"],
  ),
  makeFixture(
    "CoreVerse",
    "CoreVerse",
    wpBlocks.CoreVerse,
    {},
    ["<pre", "Verse line", "text-align:center"],
    {
      renderedHtml:
        '<pre class="wp-block-verse has-text-align-center">Verse line</pre>',
    },
  ),
  makeFixture(
    "CoreAudio",
    "CoreAudio",
    wpBlocks.CoreAudio,
    {},
    ["<audio", "https://example.com/audio.mp3", "Audio caption"],
    {
      renderedHtml:
        '<figure class="wp-block-audio"><audio controls src="https://example.com/audio.mp3"></audio><figcaption>Audio caption</figcaption></figure>',
    },
  ),
  makeFixture(
    "CoreMediaText",
    "CoreMediaText",
    wpBlocks.CoreMediaText,
    {},
    [
      "wp-block-media-text",
      "has-media-on-the-right",
      'data-src="https://example.com/photo-800x600.jpg"',
      "Media text",
    ],
    {
      renderedHtml:
        '<div class="wp-block-media-text has-media-on-the-right is-stacked-on-mobile"><figure><img src="https://example.com/photo-800x600.jpg" alt="Photo"/></figure><div class="wp-block-media-text__content"><p>Media text</p></div></div>',
    },
  ),
  makeFixture(
    "Unsupported",
    "AcmeWidget",
    Unsupported,
    {},
    ["wp-block-legacy", "Legacy content"],
    { renderedHtml: "<div>Legacy content</div>" },
    { enableBlockComments: false },
  ),
];

describe("wp-blocks SSR rendering", () => {
  it("covers every component exported by wp-blocks/index.ts plus Unsupported", () => {
    expect(fixtures.map((fixture) => fixture.name).sort()).toEqual(
      [...Object.keys(wpBlocks), "Unsupported"].sort(),
    );
  });

  for (const fixture of fixtures) {
    it(`renders ${fixture.name} without throwing`, () => {
      const markup = renderToStaticMarkup(
        React.createElement(fixture.Component, {
          block: fixture.block,
          className: "fixture-class",
          ...fixture.props,
        }),
      );

      expect(markup.length).toBeGreaterThan(0);
      for (const expected of fixture.contains) {
        expect(markup).toContain(expected);
      }
    });
  }

  it("renders the localized empty fallback for unsupported blocks", () => {
    const markup = renderToStaticMarkup(
      React.createElement(Unsupported, {
        block: makeBlock("AcmeWidget"),
        enableBlockComments: false,
      }),
    );
    expect(markup).toContain("暂不支持的内容块（AcmeWidget）");
  });

  it("routes every WEB_RENDERED_TYPES type to a dedicated renderer", () => {
    const aliasSource: Record<string, string> = {
      CorePullquote: "CoreQuote",
      CoreFreeform: "CoreHtml",
      CoreGallery: "CoreHtml",
    };
    const byType = new Map(
      fixtures
        .filter((fixture) => fixture.name !== "Unsupported")
        .map((fixture) => [fixture.type, fixture]),
    );

    for (const type of WEB_RENDERED_TYPES) {
      const fixture = byType.get(aliasSource[type] ?? type);
      expect(fixture, `missing SSR fixture for ${type}`).toBeDefined();
      if (!fixture) continue;

      const markup = renderToStaticMarkup(
        React.createElement(BlockRenderer, {
          block: { ...fixture.block, type },
          enableBlockComments: false,
        }),
      );
      expect(markup.length, `empty markup for ${type}`).toBeGreaterThan(0);
      expect(markup, `${type} fell back to the unsupported renderer`).not.toContain(
        "wp-block-legacy",
      );
    }
  });
});
