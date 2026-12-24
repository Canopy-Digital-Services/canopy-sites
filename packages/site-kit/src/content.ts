import {
  validateContent,
  type Card,
  type CollectionName,
  type Page,
  type Section,
  type Site,
  type SiteContent,
} from "@canopy/site-contract";

/** The collections a site passed in, each present once valid. */
type Loaded<K extends CollectionName> = { [N in K]-?: NonNullable<SiteContent[N]> };

const NETWORK_LABELS = {
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
  google: "Google",
  yelp: "Yelp",
  x: "X",
  youtube: "YouTube",
  pinterest: "Pinterest",
} as const;

/** A social network with a name to show, which is every one but "other". */
export type NamedNetwork = keyof typeof NETWORK_LABELS;

/**
 * The one way a site's templates read its content. Takes the site's
 * src/content documents by collection and throws every contract violation at
 * once, so calling it as a module loads fails `astro build`. Returns the
 * collections, typed, with the lookups and derived facts that need them.
 */
export function loadContent<K extends CollectionName>(raw: Record<K | "site" | "pages", unknown>) {
  const result = validateContent(raw);
  if (!result.ok) {
    const list = result.issues.map((i) => `  ${i.collection}${i.path}: ${i.message}`).join("\n");
    throw new Error(`src/content does not match @canopy/site-contract:\n${list}`);
  }
  const content = result.content as Loaded<K | "site" | "pages">;
  const { site, pages }: { site: Site; pages: Page[] } = content;

  return {
    ...content,

    pageById(id: string): Page {
      const page = pages.find((p) => p.id === id);
      if (!page) throw new Error(`src/content/pages.json has no page with id "${id}"`);
      return page;
    },

    /** Every page in content order, by its menu label. */
    nav: pages.map((p) => ({ href: p.path, label: p.navLabel ?? p.title })),

    phone: site.contact.phone ? phoneForms(site.contact.phone) : undefined,

    /** The site's socials on these networks, in content order, each with its network's name. */
    socialsOn<N extends NamedNetwork>(...networks: N[]) {
      return site.socials.flatMap((s) => {
        const network = networks.find((n) => n === s.network);
        return network ? [{ ...s, network, label: NETWORK_LABELS[network] }] : [];
      });
    },
  };
}

/** A page's section, or undefined when the content leaves it out (the template then skips it). */
export function sectionById(page: Page, id: string): Section | undefined {
  return page.sections.find((s) => s.id === id);
}

export function cardById(section: Section | undefined, id: string): Card | undefined {
  return section?.cards?.find((c) => c.id === id);
}

/**
 * The phone as stored is the display form, written the way SITE_GUIDE.md's
 * `formats.phone` shows it. A ten-digit North American number also yields the
 * forms a link and structured data need; anything else is used as is.
 */
function phoneForms(phone: string) {
  const digits = phone.replace(/\D/g, "");
  const national = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  if (national.length !== 10) return { display: phone, href: `tel:${digits}`, schema: phone };
  return {
    display: phone,
    href: `tel:+1${national}`,
    schema: `+1-${national.slice(0, 3)}-${national.slice(3, 6)}-${national.slice(6)}`,
  };
}
