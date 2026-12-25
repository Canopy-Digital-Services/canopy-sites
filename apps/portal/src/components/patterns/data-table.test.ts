import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { DataTable } from "./data-table";

const table = (rowHref?: (row: string) => string) =>
  renderToStaticMarkup(
    createElement(DataTable<string>, {
      columns: [
        { key: "name", header: "Name", cell: (row) => row },
        { key: "actions", header: "Actions", cell: () => createElement("button", null, "Delete") },
      ],
      data: ["one", "two"],
      rowHref,
    }),
  );

it("makes each row's first column the link to its page, and leaves the other cells alone", () => {
  const links = [...table((row) => `/things/${row}`).matchAll(/<a [^>]*href="([^"]*)"[^>]*>(.*?)<\/a>/g)].map((m) => [m[1], m[2]]);
  expect(links).toEqual([["/things/one", "one"], ["/things/two", "two"]]);
  expect(table()).not.toContain("<a ");
});
