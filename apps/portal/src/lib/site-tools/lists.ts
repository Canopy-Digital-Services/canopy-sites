import { addressMatches, fieldInfo, FIXED_EVERYWHERE, resolveAddress, type RawContent, type SiteGuide } from "@canopy/site-contract";

/**
 * The lists an owner adds to, takes from, and reorders on the Editor's canvas (PRD D71): what the canvas needs to
 * know to offer it. A site's template opts a list in with the contract's `list()` mark, so this says only what each
 * list of entries allows, and the page says which are shown. These rules decide what the canvas offers; the tool
 * layer's guardrails (`saveDraft`) refuse whatever doesn't fit.
 */
export interface CanvasList {
  /** The fewest entries it keeps: the site guide's minimum, and never under one, since a new item is made from one that is there. */
  min: number;
  /** The most it holds: the site guide's count. */
  max: number | null;
  /** The fields of an entry the canvas has an input for. */
  fields: ListField[];
  /** Every entry holds something the canvas has no input for (a class's sessions), so Quick Edit adds to this one. */
  ask: boolean;
}

export interface ListField {
  /** Its address inside the entry, as `title` or `image/src`. */
  key: string;
  kind: "text" | "image";
  label: string;
  /** Every entry has it, so a new one needs it. */
  required: boolean;
}

type Entry = { id: string; [key: string]: unknown };

const TEXT_KINDS = new Set(["text", "paragraph", "price"]);

const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
const isEntry = (v: unknown): v is Entry => isObject(v) && typeof v.id === "string";

/** What stands at each address inside an entry, an object's own fields in place of it, without what Canopy sets. */
function parts(entry: Entry, address: string): Map<string, { kind: string | null; label: string }> {
  const out = new Map<string, { kind: string | null; label: string }>();
  const visit = (node: Record<string, unknown>, at: string[]) => {
    for (const [key, value] of Object.entries(node)) {
      if (value === undefined || value === null) continue;
      const path = [...at, key];
      const info = fieldInfo([address, entry.id, ...path].join("/"));
      if (info?.canopy) continue;
      if (!info && isObject(value)) visit(value, path);
      else out.set(path.join("/"), { kind: typeof value === "string" ? (info?.kind ?? null) : null, label: info?.label ?? key });
    }
  };
  visit(entry, []);
  return out;
}

/** An image's alt text is written for it as it is saved, so it is never asked for. */
const isAlt = (key: string, all: ReadonlyMap<string, unknown>) => /(^|\/)alt$/.test(key) && all.has(key.replace(/alt$/, "src"));

function describe(entries: Entry[], address: string): Pick<CanvasList, "fields" | "ask"> {
  const each = entries.map((e) => parts(e, address));
  const all = new Map(each.flatMap((m) => [...m]));
  const fields: ListField[] = [];
  let ask = false;
  for (const [key, { kind, label }] of all) {
    if (isAlt(key, all)) continue;
    const required = each.every((m) => m.has(key));
    if (kind === "image" || TEXT_KINDS.has(kind ?? "")) fields.push({ key, kind: kind === "image" ? "image" : "text", label, required });
    else if (required) ask = true;
  }
  return { fields, ask: ask || fields.length === 0 };
}

/** Whether a lock covers the list: it names the list, something above it, or something in it. */
function lockTouches(lock: string, list: string): boolean {
  const l = lock.split("/");
  const a = list.split("/");
  const n = Math.min(l.length, a.length);
  return addressMatches(l.slice(0, n).join("/"), a.slice(0, n).join("/"));
}

/** Every list of entries the owner may change, by its address. */
export function canvasLists(
  content: RawContent,
  guide: Pick<SiteGuide, "counts" | "minimums">,
  rules: { lockedFields: readonly string[]; fixedLists: readonly string[] },
): Record<string, CanvasList> {
  const fixed = [...FIXED_EVERYWHERE, ...rules.fixedLists];
  const out: Record<string, CanvasList> = {};
  const matching = (counts: Record<string, number>, address: string) =>
    Object.entries(counts).flatMap(([pattern, n]) => (addressMatches(pattern, address) ? [n] : []));
  const visit = (node: unknown, address: string) => {
    if (Array.isArray(node)) {
      if (!node.every(isEntry)) return;
      if (node.length && !fixed.some((p) => addressMatches(p, address)) && !rules.lockedFields.some((p) => lockTouches(p, address))) {
        const most = matching(guide.counts, address);
        out[address] = {
          min: Math.max(1, ...matching(guide.minimums, address)),
          max: most.length ? Math.min(...most) : null,
          ...describe(node, address),
        };
      }
      for (const e of node) visit(e, `${address}/${e.id}`);
    } else if (isObject(node)) {
      for (const [key, value] of Object.entries(node)) visit(value, `${address}/${key}`);
    }
  };
  for (const [name, value] of Object.entries(content)) visit(value, name);
  return out;
}

/** The ids of the entries of the list at an address; null when the content has no list there. */
export function entryIds(content: RawContent, address: string): string[] | null {
  try {
    const { node } = resolveAddress(content, address);
    return Array.isArray(node) && node.every(isEntry) ? node.map((e) => e.id) : null;
  } catch {
    return null;
  }
}

/** An id for a new entry, from its text, unlike any the list has: "wheel-truing", then "wheel-truing-2". */
export function entryId(text: string, taken: readonly string[]): string {
  const words = text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().match(/[a-z0-9]+/g) ?? [];
  let base = (words[0] ?? "item").slice(0, 40);
  for (const word of words.slice(1)) {
    if (base.length + word.length + 1 > 40) break;
    base += `-${word}`;
  }
  let id = base;
  for (let n = 2; taken.includes(id); n++) id = `${base}-${n}`;
  return id;
}

/** An entry from its values by address inside it (`image/src`), its id first as content files have it. */
export function newEntry(id: string, values: ReadonlyArray<readonly [key: string, value: string]>): Entry {
  const entry: Entry = { id };
  for (const [key, value] of values) {
    const path = key.split("/");
    let node: Record<string, unknown> = entry;
    for (const segment of path.slice(0, -1)) node = (node[segment] ??= {}) as Record<string, unknown>;
    node[path[path.length - 1]] = value;
  }
  return entry;
}
