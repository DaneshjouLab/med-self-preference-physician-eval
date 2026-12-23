import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SummaryPanels } from "@/components/RankingPanel";

function render(noun: string, text: string) {
  return renderToStaticMarkup(createElement(SummaryPanels, {
    noun, labels: ["A"], summaries: { A: text }, onJump: () => {},
  }));
}

describe.each(["Response", "Conversation"])("%s summaries", (noun) => {
  it("uses explicit point boundaries even when a qualification has its own sentence", () => {
    const points = [
      "Favors observation. This applies only if symptoms resolve.",
      "Suggests reassessment in 48 hours",
      "Advises earlier review if symptoms recur",
    ];
    expect(render(noun, points.join("\n"))).toContain(`<li>${points.join("</li><li>")}</li>`);
  });

  it("keeps abbreviations, doses and qualifications within the original sentence", () => {
    const first = "Cites U.S. FDA guidance on vitamin D.";
    const second = "Discusses 2.5 mg; advises review with Dr. Lee before use.";
    expect(render(noun, `${first} ${second}`)).toContain(`<li>${first}</li><li>${second}</li>`);
  });

  it("keeps a single sentence as one bullet", () => {
    const text = "Suggests monitoring only if symptoms develop.";
    expect(render(noun, text)).toContain(`<li>${text}</li></ul>`);
  });
});
