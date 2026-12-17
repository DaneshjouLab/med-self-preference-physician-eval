import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Markdown } from "@/components/Markdown";

function render(text: string) {
  return renderToStaticMarkup(createElement(Markdown, { text }));
}

describe("clinical Markdown", () => {
  it("renders inline thresholds alongside Markdown formatting", () => {
    const html = render(String.raw`women aged $\ge 50$ with **osteopenia** and \(T \le -1\)`);
    expect(html.match(/class="katex"/g)).toHaveLength(2);
    expect(html).toContain("≥");
    expect(html).toContain("≤");
    expect(html).toContain("<strong>osteopenia</strong>");
    expect(html).not.toContain("$");
  });

  it.each([["$$", "$$"], ["\\[", "\\]"]])("renders %s display math", (open, close) => {
    const html = render(`${open}\nz = \\frac{x - \\mu}{\\sigma}\n${close}`);
    expect(html).toContain('class="katex-display"');
    expect(html).toContain("<mfrac>");
  });

  it("preserves prices, literal code and ordinary numbers", () => {
    const html = render("Cost: $10–$20. Use `\\(x\\)` or `$5$`.\n\nDose: 5 mg.");
    expect(html).toContain("$10–$20");
    expect(html).toContain("<code>\\(x\\)</code>");
    expect(html).toContain("<code>$5$</code>");
    expect(html).not.toContain("katex");
  });

  it("keeps surrounding text readable for malformed math and prevents external images", () => {
    const html = render(String.raw`Before $\frac{1}{$ and $\includegraphics{https://example.org/a}$ after.`);
    expect(html).toContain("Before");
    expect(html).toContain("after.");
    expect(html).not.toContain("<img");
  });
});
