import { describe, expect, it } from "vitest";
import { moveBetween } from "./photo-order";

const LIST = ["a", "b", "c", "d", "e"];

describe("moveBetween", () => {
  it("finds the move behind every drag of one entry", () => {
    for (let from = 0; from < LIST.length; from++) {
      for (let to = 0; to < LIST.length; to++) {
        const now = LIST.filter((_, i) => i !== from);
        now.splice(to, 0, LIST[from]);
        const move = moveBetween(LIST, now);
        if (from === to) {
          expect(move).toBeNull();
          continue;
        }
        const { id, before } = move as { id: string; before: string | null };
        const rest = LIST.filter((x) => x !== id);
        rest.splice(before === null ? rest.length : rest.indexOf(before), 0, id);
        expect(rest).toEqual(now);
      }
    }
  });
});
