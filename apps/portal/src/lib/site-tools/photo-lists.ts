import { addressMatches, jsonSchemaFor, fieldInfo, isCollectionName, resolveAddress, type RawContent, type SiteGuide } from "@canopy/site-contract";

/** One photo of a list, as the content has it. */
export interface ListPhoto {
  id: string;
  /** Its path under the repo's src/assets. */
  src: string;
  alt: string;
}

/** A list of photos the owner adds to and takes from, named by its address: the site's gallery is `gallery`. */
export interface PhotoList {
  address: string;
  label: string;
  photos: ListPhoto[];
  /** The most it may hold: the guide's count, else the contract's cap. */
  max: number | null;
}

/** The list at an address, in the content's order, or null when the content has none there. */
export function photoListAt(content: RawContent, guide: Pick<SiteGuide, "counts">, address: string): PhotoList | null {
  let node: unknown;
  try {
    node = resolveAddress(content, address).node;
  } catch {
    return null;
  }
  if (!Array.isArray(node)) return null;
  const cap = isCollectionName(address) ? jsonSchemaFor(address).maxItems : undefined;
  const caps = [cap, ...Object.entries(guide.counts).flatMap(([pattern, count]) => (addressMatches(pattern, address) ? [count] : []))];
  const known = caps.filter((n): n is number => typeof n === "number");
  return {
    address,
    label: fieldInfo(address)?.label ?? address,
    photos: (node as ListPhoto[]).map(({ id, src, alt }) => ({ id, src, alt })),
    max: known.length ? Math.min(...known) : null,
  };
}
