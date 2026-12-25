/**
 * What a click in a form's preview picks to edit, on its way to the card that
 * holds it. A pick no card on screen takes waits for the one that does, which
 * the editor's flow is on its way to.
 */
export type PreviewPick = "title" | "description" | `field:${string}`;

/** Returns whether it took the pick. */
type Taker = (pick: PreviewPick) => boolean;

export function createPicks() {
  let waiting: PreviewPick | null = null;
  const takers = new Set<Taker>();
  return {
    /** Every taker hears of it: the flow turns to its card, and the card opens it. */
    pick(pick: PreviewPick) {
      const taken = [...takers].map((take) => take(pick));
      waiting = taken.includes(true) ? null : pick;
    },
    on(take: Taker) {
      takers.add(take);
      if (waiting && take(waiting)) waiting = null;
      return () => void takers.delete(take);
    },
  };
}

/** The editor step whose card holds it. */
export const pickStep = (pick: PreviewPick) => (pick.startsWith("field:") ? "fields" : "header");

/** The field picked, and the choice of it if one was; null for the header. */
export function pickedField(pick: PreviewPick): { name: string; part: string | null } | null {
  if (!pick.startsWith("field:")) return null;
  const [name, part = null] = pick.slice(6).split("#");
  return { name, part };
}
