import { describe, expect, it } from "vitest";
import { sanitizeHtml } from "./sanitize";

describe("sanitizeHtml", () => {
  it("keeps plugin interaction attributes", () => {
    const html = sanitizeHtml(
      '<a href="#" role="button" data-popup-id="p1" data-kb-block="kb-1" aria-expanded="false">x</a>',
    );
    expect(html).toContain('role="button"');
    expect(html).toContain('data-popup-id="p1"');
    expect(html).toContain('data-kb-block="kb-1"');
    expect(html).toContain('aria-expanded="false"');
  });

  it("keeps interactive buttons", () => {
    const html = sanitizeHtml(
      '<button class="kt-blocks-accordion-header" type="button">Title</button>',
    );
    expect(html).toContain("<button");
    expect(html).toContain('type="button"');
  });

  it("removes scripts, handlers and javascript: URLs", () => {
    const html = sanitizeHtml(
      '<div onclick="alert(1)"><script>alert(1)</script><a href="javascript:alert(1)">x</a></div>',
    );
    expect(html).not.toContain("<script");
    expect(html).not.toContain("onclick");
    expect(html).not.toContain("javascript:");
  });
});
