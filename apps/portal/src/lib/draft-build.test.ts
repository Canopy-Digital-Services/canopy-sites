import { describe, expect, it } from "vitest";
import { previewBuilding, previewFailed } from "./draft-build";

describe("where a draft is with its preview build", () => {
  it("is building while its build is queued, running, superseded, or not yet started", () => {
    for (const buildStatus of ["QUEUED", "RUNNING", "SUPERSEDED", null]) {
      expect(previewBuilding({ status: "DRAFT", buildStatus })).toBe(true);
      expect(previewFailed({ status: "DRAFT", buildStatus })).toBe(false);
    }
  });

  it("is ready to preview once the build has succeeded", () => {
    expect(previewBuilding({ status: "PREVIEWED", buildStatus: "SUCCEEDED" })).toBe(false);
    expect(previewFailed({ status: "PREVIEWED", buildStatus: "SUCCEEDED" })).toBe(false);
  });

  it("has failed when its build failed, which is finished, not building", () => {
    expect(previewFailed({ status: "DRAFT", buildStatus: "FAILED" })).toBe(true);
    expect(previewBuilding({ status: "DRAFT", buildStatus: "FAILED" })).toBe(false);
  });

  it("is not building once the change itself has failed", () => {
    expect(previewBuilding({ status: "FAILED", buildStatus: null })).toBe(false);
  });
});
