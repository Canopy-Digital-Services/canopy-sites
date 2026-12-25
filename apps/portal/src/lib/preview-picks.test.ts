import { expect, it, vi } from "vitest";
import { createPicks, pickedField, pickStep } from "./preview-picks";

it("holds a pick for the card that takes it, and gives it once", () => {
  const picks = createPicks();
  const flow = vi.fn(() => false);
  const header = vi.fn(() => false);
  picks.on(flow);
  const leave = picks.on(header);
  picks.pick("field:email");
  expect(flow).toHaveBeenCalledWith("field:email");
  leave();

  const fields = vi.fn(() => true);
  picks.on(fields);
  expect(fields).toHaveBeenCalledExactlyOnceWith("field:email");
  const later = vi.fn(() => true);
  picks.on(later);
  expect(later).not.toHaveBeenCalled();
  expect(header).toHaveBeenCalledTimes(1);
});

it("keeps only the last pick, and tells the flow of one the card on screen takes", () => {
  const picks = createPicks();
  picks.pick("title");
  picks.pick("field:name");
  const fields = vi.fn(() => true);
  picks.on(fields);
  expect(fields).toHaveBeenCalledExactlyOnceWith("field:name");
  const flow = vi.fn(() => false);
  picks.on(flow);
  picks.pick("field:email");
  expect(flow).toHaveBeenCalledWith("field:email");
});

it("knows which card holds a pick, and which choice it is", () => {
  expect([pickStep("title"), pickStep("description"), pickStep("field:title")]).toEqual(["header", "header", "fields"]);
  expect(pickedField("title")).toBeNull();
  expect(pickedField("field:pace")).toEqual({ name: "pace", part: null });
  expect(pickedField("field:pace#option-1")).toEqual({ name: "pace", part: "option-1" });
});
