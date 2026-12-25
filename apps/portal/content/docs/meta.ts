// Navigation manifest for /docs. Order here drives sidebar order, index tiles,
// and prev/next. Slugs must match filenames in content/docs/*.md (without .md).
//
// When adding a new doc page: create the .md file with frontmatter (title,
// description, icon) and add its slug to the appropriate group below.
//
// Each product has its own list. A Canopy Sites account's owner doesn't build
// forms, so it gets one page about reading them, not the builder's pages.

export type DocsNavGroup = { group: string; slugs: readonly string[] };

export const formsDocsNav: readonly DocsNavGroup[] = [
  { group: "Get started", slugs: ["index", "forms"] },
  { group: "Design & publish", slugs: ["appearance", "publishing", "hosted-forms"] },
  { group: "Operate", slugs: ["submissions", "account"] },
  { group: "Help", slugs: ["troubleshooting"] },
];

// Its "index" is sites-index.md (src/lib/docs.ts).
export const sitesDocsNav: readonly DocsNavGroup[] = [
  { group: "Get started", slugs: ["index"] },
  { group: "Your website", slugs: ["images", "photos", "editing-together", "site-forms"] },
  { group: "Your account", slugs: ["account"] },
];
