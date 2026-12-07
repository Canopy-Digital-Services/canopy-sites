import { expect, it } from "vitest";

// Proof that a failing test blocks a pull request to main. Never merged.
it("fails on purpose", () => {
  expect(1).toBe(2);
});
