import { describe, expect, it } from "vitest";
import { draftLabel, previewBuilding, previewFailed } from "./draft-build";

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

describe("what a draft is called", () => {
  it("is unpublished changes once it can be previewed, named when someone else made them", () => {
    expect(draftLabel({ status: "PREVIEWED", buildStatus: "SUCCEEDED", by: null })).toBe("Unpublished changes");
    expect(draftLabel({ status: "PREVIEWED", buildStatus: "SUCCEEDED", by: "Sam" })).toBe("Sam's unpublished changes");
  });

  it("says where its preview is until then", () => {
    expect(draftLabel({ status: "DRAFT", buildStatus: "RUNNING", by: null })).toBe("Preparing preview");
    expect(draftLabel({ status: "DRAFT", buildStatus: "FAILED", by: null })).toBe("Preview failed");
  });
});
