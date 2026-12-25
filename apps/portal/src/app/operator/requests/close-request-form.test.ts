import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { CloseRequestForm } from "./close-request-form";

it("says who its note is emailed to", () => {
  const html = (to: string | null) => renderToStaticMarkup(createElement(CloseRequestForm, { requestId: "r1", to }));
  expect(html("Max Lee")).toContain("Note to Max Lee (optional, emailed)");
  expect(html(null)).toContain("nobody is emailed");
});
