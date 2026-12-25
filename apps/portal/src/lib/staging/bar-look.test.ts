import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { LOOK_FILE, stagingBarLook } from "../../../scripts/staging-bar-look";

it("is the look of the portal's preview bar and buttons as they are now (npm run staging-bar:build)", async () => {
  expect(readFileSync(LOOK_FILE, "utf8")).toBe(await stagingBarLook());
});
