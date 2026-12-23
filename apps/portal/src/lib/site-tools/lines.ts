import { addressMatches, FIXED_EVERYWHERE, fieldInfo, type RawContent } from "@canopy/site-contract";

/**
 * The lists the Editor's canvas adds a line to and takes one from (PRD D35): a plan's features, the kinds of work a
 * business does. A list qualifies only when the site has opted it in and nothing else stands in the way:
 *
 * - the site's guide gives it a count, which is the most it holds (a list with no count gets no buttons, so Canopy
 *   decides which lists an owner grows, in the site's own repo);
 * - it is a list of entries with ids, each holding one text the canvas edits in place and nothing else (a card with
 *   a title only), so a new line is one value the owner types;
 * - it isn't fixed (`FIXED_EVERYWHERE` and the site's own), and no lock covers it, its entries, or a field in them.
 *
 * A list keeps at least one line: the canvas never removes the last. Lines are added where the owner asks and never
 * reordered. The tool layer's guardrails (the lane, the contract, the guide's limits and counts) run on every add and
 * remove as on any write; these rules only say where the canvas offers the buttons, and `addLine` and `removeLine`
 * refuse anything they don't offer.
 */
export interface LineList {
  /** The list's address, e.g. `pages/websites/sections/essentials-features/cards`. */
  address: string;
  /** The one key each entry holds beside its id: the line's text. */
  key: string;
  /** Its entries' ids, in order. */
  ids: string[];
  /** The most lines it may hold: the site guide's count. */
  max: number;
}

/** Kinds a line's text may be: the ones the canvas edits in place, short of a price. */
const LINE_KINDS = new Set(["text", "paragraph"]);

const isEntry = (v: unknown): v is Record<string, unknown> & { id: string } =>
  v !== null && typeof v === "object" && !Array.isArray(v) && typeof (v as { id?: unknown }).id === "string";

function safeInfo(address: string) {
  try {
    return fieldInfo(address);
  } catch {
    return null;
  }
}

/** The one text key every entry holds beside its id, or null when the entries hold anything else. */
function lineKey(entries: unknown[]): string | null {
  let key: string | null = null;
  for (const e of entries) {
    if (!isEntry(e)) return null;
    const keys = Object.keys(e).filter((k) => k !== "id");
    if (keys.length !== 1 || typeof e[keys[0]] !== "string") return null;
    if (key !== null && keys[0] !== key) return null;
    key = keys[0];
  }
  return key;
}

/** Whether a lock covers the list: it names the list, something above it, or anything under it. */
function lockTouches(lock: string, list: string): boolean {
  const l = lock.split("/");
  const a = list.split("/");
  const n = Math.min(l.length, a.length);
  return addressMatches(l.slice(0, n).join("/"), a.slice(0, n).join("/"));
}

/** Every list of entries in the content, by address. */
function entryLists(content: RawContent): Array<{ address: string; entries: unknown[] }> {
  const out: Array<{ address: string; entries: unknown[] }> = [];
  const visit = (node: unknown, address: string) => {
    if (Array.isArray(node)) {
      if (node.length && node.every(isEntry)) out.push({ address, entries: node });
      node.forEach((e, i) => visit(e, `${address}/${isEntry(e) ? e.id : i}`));
    } else if (node !== null && typeof node === "object") {
      for (const [k, v] of Object.entries(node)) visit(v, `${address}/${k}`);
    }
  };
  for (const [name, value] of Object.entries(content)) visit(value, name);
  return out;
}

/** The lists in the content the canvas adds lines to and removes them from, under the site's guide and its rules. */
export function lineLists(
  content: RawContent,
  counts: Record<string, number>,
  rules: { locked?: readonly string[]; fixed?: readonly string[] } = {},
): LineList[] {
  const fixed = [...FIXED_EVERYWHERE, ...(rules.fixed ?? [])];
  const out: LineList[] = [];
  for (const { address, entries } of entryLists(content)) {
    let max = Infinity;
    for (const [pattern, count] of Object.entries(counts)) if (count < max && addressMatches(pattern, address)) max = count;
    if (max === Infinity || max < 1) continue;
    if (fixed.some((p) => addressMatches(p, address))) continue;
    if ((rules.locked ?? []).some((p) => lockTouches(p, address))) continue;
    const key = lineKey(entries);
    if (!key) continue;
    const ids = entries.map((e) => (e as { id: string }).id);
    const info = safeInfo(`${address}/${ids[0]}/${key}`);
    if (!info || info.canopy || !LINE_KINDS.has(info.kind)) continue;
    out.push({ address, key, ids, max });
  }
  return out;
}

/** An id for a new line, from its text, unlike any the list has: "a-team-on-one-site", then "-2" and on. */
export function lineId(text: string, taken: readonly string[]): string {
  const words = text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
  let base = "";
  for (const w of words) {
    const next = base ? `${base}-${w}` : w;
    if (next.length > 40) break;
    base = next;
  }
  if (!base) base = (words[0] ?? "line").slice(0, 40) || "line";
  if (!taken.includes(base)) return base;
  for (let n = 2; ; n++) if (!taken.includes(`${base}-${n}`)) return `${base}-${n}`;
}
