import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FindingList } from "../src/FindingList.js";
import { labelsFor } from "../src/labels/index.js";
import { Legend } from "../src/Legend.js";
import { Plate } from "../src/Plate.js";
import { Scores } from "../src/Scores.js";
import { finding, item, page } from "./support/fixtures.js";

// No docblock: this file runs in Node with no document and no window, as the printed report does.
const en = labelsFor("en");
const one = finding(1, "critical", { title: "Low contrast", box: [300, 200, 200, 60] });
const shot = page([item(one)]);

describe("the components render in Node, with no browser", () => {
  it("has no document and no window here", () => {
    expect(typeof document).toBe("undefined");
    expect(typeof window).toBe("undefined");
  });

  it("renders the plate with its circle and its button", () => {
    const html = renderToStaticMarkup(
      <Plate
        src="/shot.png"
        page={shot}
        findings={[one]}
        language="en"
        labels={en}
        selectedId={one.id}
      />,
    );
    expect(html).toContain('<img class="fd-plate__image" src="/shot.png"');
    expect(html).toContain('fill="#c8331f"');
    expect(html).toContain('aria-label="Problem 1, Critical: Low contrast"');
    expect(html).toContain('aria-current="true"');
  });

  it("renders the list, the legend and the scores", () => {
    const list = renderToStaticMarkup(<FindingList page={shot} labels={en} selectedId={null} />);
    expect(list).toContain("Low contrast");
    expect(renderToStaticMarkup(<Legend labels={en} />)).toContain("Critical");
    expect(renderToStaticMarkup(<Scores labels={en} score={70} band="needs_work" />)).toContain(
      "Needs work",
    );
  });

  it("renders the same markup twice, so that the printed report is the same every time", () => {
    const once = () =>
      renderToStaticMarkup(<FindingList page={shot} labels={en} selectedId={null} />);
    expect(once()).toBe(once());
  });
});
