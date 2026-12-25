/**
 * The bar on every page of a staged site (ROADMAP E43): whose preview it is,
 * and the client's two answers, Approve and Request a change. Each is a link
 * to a page of the portal (`(admin)/staging`), where the person signs in, so
 * nothing here knows or says who they are. It is the preview page's bar, its
 * look compiled from the components themselves (`scripts/staging-bar-look.ts`).
 *
 * It runs in a page that isn't ours, so it asks nothing of the site and
 * leaves nothing on it: one same-origin script, which a site's own content
 * policy allows as it does the site's; its markup made with DOM calls and
 * kept in a shadow root, so neither's styles reach the other; and its element
 * after `<body>`, where Astro's page transitions leave it. It covers nothing
 * for good: the element is as tall as the bar, so the page scrolls that much
 * further and its end clears it. Everything it shows from outside goes in as
 * text.
 */

import { beforeBodyEnd, escapeAttr } from "@/lib/site-html";
import { BAR_CLASSES, BAR_CSS } from "./bar-look.generated";

export const BAR_PATH = "/_staging/bar.js";

/**
 * The page with the bar's script. `commit` is the version it is of, so an
 * approval names what the person saw; `answers`, the address its links start
 * with; `approvedBy`, who has approved this version.
 */
export function withStagingBar(html: string, bar: { site: string; commit: string; answers: string; approvedBy: string | null }): string {
  const data = Object.entries({ site: bar.site, commit: bar.commit, answers: bar.answers, "approved-by": bar.approvedBy ?? "" })
    .map(([name, value]) => ` data-${name}="${escapeAttr(value)}"`)
    .join("");
  return beforeBodyEnd(html, `<script src="${BAR_PATH}"${data} defer></script>`);
}

/** What `/_staging/bar.js` answers. Plain browser JavaScript, with no backslash or backtick of its own, since it is written in a template. */
export const STAGING_BAR = `(function () {
  var script = document.currentScript;
  if (!script || window.top !== window || document.querySelector("canopy-preview-bar")) return;
  var about = script.dataset;
  var look = ${JSON.stringify(BAR_CLASSES)};
  var css = ${JSON.stringify(`${BAR_CSS}:host{all:initial!important;display:block!important}`)};

  function el(tag, className, props, children) {
    var node = Object.assign(document.createElement(tag), { className: className }, props);
    node.append.apply(node, children || []);
    return node;
  }

  var host = document.createElement("canopy-preview-bar");
  var root = host.attachShadow({ mode: "closed" });
  // A constructed sheet, since a site's content policy can refuse a style element.
  try {
    var sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    root.adoptedStyleSheets = [sheet];
  } catch (e) {
    root.append(el("style", "", { textContent: css }));
  }

  function answer(className, label, kind) {
    var link = el("a", className, { textContent: label });
    // Aimed again as it is used: a site can change pages without loading one.
    function aim() {
      link.href = about.answers + encodeURIComponent(kind + "?commit=" + about.commit + "&page=" + encodeURIComponent(location.pathname));
    }
    link.onpointerdown = link.onfocus = aim;
    aim();
    return link;
  }
  var message = el("span", look.message);
  message.setAttribute("role", "status");
  var change = answer(look.other, "Request a change", "change");
  var approve = answer(look.main, "Approve", "approve");
  var done = el("button", look.main, { type: "button", textContent: "Done", onclick: function () { show(false); change.focus(); } });

  /** What the bar says: that a request was sent, until Done, or whose preview this is and who has approved it. */
  function show(sent) {
    message.textContent = sent ? "Thanks. Canopy has your request." : about.site + " · " + (about.approvedBy ? "Approved by " + about.approvedBy : "Preview");
    change.hidden = sent;
    approve.hidden = sent || !!about.approvedBy;
    done.hidden = !sent;
  }

  var bar = el("div", look.bar, {}, [message, el("span", look.buttons, {}, [change, approve, done])]);
  bar.setAttribute("role", "region");
  bar.setAttribute("aria-label", "Preview");
  var room = el("div", "");
  new ResizeObserver(function () { room.style.height = bar.offsetHeight + "px"; }).observe(bar);

  // How the portal says a request was sent. Taken off the address, so a reload doesn't say it again.
  var sent = location.hash === "#canopy-sent";
  if (sent) history.replaceState(history.state, "", location.pathname + location.search);
  show(sent);
  root.append(el("div", look.root, {}, [room, bar]));
  document.documentElement.append(host);
})();
`;
