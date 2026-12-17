/**
 * A built page as quick edit's model reads it (`read_page`): the text a
 * visitor sees, in page order, each value an owner can change tagged with
 * its field address (the `data-canopy-field` a template puts on it, PRD
 * D35), and the site's other pages it links to. Text with no address is the
 * template's, so Canopy's to change: the model can say so instead of saying
 * it can't find what the owner quoted.
 */

import { parse } from "parse5";

interface HtmlNode {
  nodeName: string;
  value?: string;
  attrs?: { name: string; value: string }[];
  childNodes?: HtmlNode[];
}

/** Nothing a visitor reads is in these. The head gives only the title. */
const SKIP = new Set(["script", "style", "noscript", "template", "svg", "iframe", "canvas", "video", "audio", "select", "textarea"]);

/** Elements that start a line of their own. */
const BLOCK = new Set([
  "address", "article", "aside", "blockquote", "br", "dd", "details", "dialog", "div", "dl", "dt", "fieldset", "figcaption",
  "figure", "footer", "form", "h1", "h2", "h3", "h4", "h5", "h6", "header", "hr", "li", "main", "nav", "ol", "p", "pre",
  "section", "summary", "table", "td", "th", "tr", "ul", "button", "label", "option",
]);

/** The most text a page gives the model, so one long page can't fill its context. */
export const PAGE_TEXT_LIMIT = 30_000;

const attr = (node: HtmlNode, name: string) => node.attrs?.find((a) => a.name === name)?.value;

export interface PageText {
  title: string;
  /** One line per block of text; an owner-editable one starts with its address in brackets. */
  lines: string[];
  /** The site's pages this one links to, as site paths. */
  links: string[];
}

/**
 * Reads a built page. `toSitePath` turns an href into one of the site's own
 * page paths, or null for anything else (another site, a file, an anchor).
 */
export function pageText(html: string, toSitePath: (href: string) => string | null): PageText {
  const doc = parse(html) as unknown as HtmlNode;
  const lines: string[] = [];
  const links = new Set<string>();
  let title = "";
  let line = "";

  const flush = () => {
    const text = line.replace(/\s+/g, " ").replace(/ ([.,;:!?)])/g, "$1").trim();
    if (text && !/^\[[^\]]+\]$/.test(text)) lines.push(text);
    line = "";
  };

  const walk = (node: HtmlNode, inField: boolean) => {
    const name = node.nodeName;
    if (name === "#text") {
      line += node.value ?? "";
      return;
    }
    if (name === "head") {
      const el = node.childNodes?.find((c) => c.nodeName === "title");
      title = (el?.childNodes ?? []).map((c) => c.value ?? "").join("").replace(/\s+/g, " ").trim();
      return;
    }
    if (name.startsWith("#") && name !== "#document" && name !== "#document-fragment") return;
    if (SKIP.has(name) || attr(node, "hidden") !== undefined || attr(node, "aria-hidden") === "true") return;

    if (name === "a") {
      const href = attr(node, "href");
      const path = href ? toSitePath(href) : null;
      if (path) links.add(path);
    }

    const address = inField ? undefined : attr(node, "data-canopy-field");
    if (name === "img") {
      const alt = attr(node, "alt")?.trim();
      if (address || alt) {
        flush();
        line = `${address ? `[${address}] ` : ""}(image${alt ? `: ${alt}` : ""})`;
        flush();
      }
      return;
    }

    const block = BLOCK.has(name) || Boolean(address);
    if (block) flush();
    if (address) line = `[${address}] `;
    // Inline elements side by side in a flex row ("$1,500 to launch" "$80 a month") are separate words.
    if (!block) line += " ";
    for (const child of node.childNodes ?? []) walk(child, inField || Boolean(address));
    if (block) flush();
    else line += " ";
  };

  walk(doc, false);
  flush();

  // Keep the lines that fit, whole.
  let size = 0;
  const kept: string[] = [];
  for (const l of lines) {
    size += l.length + 1;
    if (size > PAGE_TEXT_LIMIT) {
      kept.push("(The rest of the page is cut off here.)");
      break;
    }
    kept.push(l);
  }
  return { title, lines: kept, links: [...links].sort() };
}
