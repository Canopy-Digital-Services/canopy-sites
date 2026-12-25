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

it("gives each row one link to its page, and every other cell the same link for the pointer alone", () => {
  const rows = table((row) => `/things/${row}`).split("<tr").slice(2);
  expect(rows).toHaveLength(2);
  rows.forEach((row, i) => {
    const links = row.match(/<a [^>]*>/g)!;
    expect(links.map((a) => a.match(/href="([^"]*)"/)![1])).toEqual(Array(2).fill(`/things/${["one", "two"][i]}`));
    expect(links.filter((a) => !a.includes("aria-hidden"))).toHaveLength(1);
    expect(links.filter((a) => !a.includes('tabindex="-1"'))).toHaveLength(1);
  });
  expect(table()).not.toContain("<a ");
});
