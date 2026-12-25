import { expect, it } from "vitest";
import { ownPath } from "./own-path";

it("keeps a path, and refuses what a browser would take elsewhere", () => {
  expect(ownPath("/staging/abc/approve?commit=1&page=%2Fa%20b")).toBe("/staging/abc/approve?commit=1&page=%2Fa%20b");
  expect(ownPath("/a#b")).toBe("/a");
  for (const value of [null, undefined, 1, ["/a"], "", "a", "//evil.example", "/\\evil.example", "/\t/evil.example", "/..//evil.example", "/a/..//evil.example", "https://evil.example", "javascript:alert(1)"]) {
    expect(ownPath(value), String(value)).toBeNull();
  }
});
