/**
 * The canvas bridge (Epic 33, PRD D35, D43, D47), injected into a page of the
 * site when the Editor's canvas or the preview page loads it. It runs inside
 * a sandboxed srcdoc frame (an opaque origin) and talks to the portal only by
 * postMessage:
 *
 * - a link click becomes a navigation request, so the portal owns navigation
 *   (an in-page anchor scrolls here instead);
 * - it reports the scroll position, and when the portal swaps in a newer
 *   build of the page it restores the scroll (and on the canvas the
 *   selection) there, so an update lands in place instead of reloading;
 * - every other click behaves as on the live site (menus, accordions);
 * - it answers the portal's `ping`, sent when the frame has loaded. The
 *   sandbox still lets the frame navigate itself, to the live site, where
 *   this bridge isn't: no answer, or a second load, and the portal puts the
 *   page back (`SiteFrame`, components/sites/site-frame.tsx).
 *
 * In "edit" mode (the canvas) it also marks every element carrying
 * `data-canopy-field`, reports a click on one, selects the field the Editor
 * names, and edits its text in place when the Editor asks, copying each
 * keystroke to the field's other appearances on the page and marking any
 * text past the limit the Editor sends. Enter, or Done in the Editor, commits
 * the field with the text it holds. A click inside the field being edited
 * is the caret's alone, never the site's: a link round the field is neither
 * followed nor dragged while the field is open. A
 * click on another field while one is being edited is reported too: the
 * Editor finishes the open one as Done would, or leaves it open while Done
 * can't. A field that is an image is marked with a dotted outline, and shows
 * a picture the Editor sends in its place ("image") until the draft's build
 * has it, or puts back its own.
 *
 * On a list the template marks (`data-canopy-list`, on the element whose
 * children are the items; PRD D71), it reports the item the owner points at
 * or taps, for the Editor to put its controls on, and moves or takes away an
 * item in the page as the Editor asks. A new item is a copy of the last one
 * with everything in it emptied, its fields prompting for what goes in them,
 * under an id the Editor gives it until it is saved. A click outside it is
 * reported ("away"). The prompts are drawn here and are never content.
 *
 * In "view" mode (the preview page) nothing is
 * marked or selectable.
 *
 * Nothing the page sends can write: the portal saves and publishes through
 * server actions, which check everything again.
 */
// The underline is set on everything inside a field as well as the field: a text decoration doesn't pass into an
// inline-block, so a heading whose template wraps each word in one showed the dots only between its words.
const MARKS = `<style>
[data-canopy-field]{cursor:pointer!important;border-radius:2px;transition:background-color .15s ease,outline-color .15s ease}
[data-canopy-field],[data-canopy-field] *{text-decoration:underline dotted rgba(95,212,140,.95)!important;text-decoration-thickness:2px!important;text-underline-offset:4px!important}
img[data-canopy-field],[data-canopy-field]:has(> img:only-child){outline:2px dotted rgba(95,212,140,.95);outline-offset:3px}
[data-canopy-field]:hover{outline:2px solid #005f6a;outline-offset:3px;background-color:rgba(95,212,140,.16)}
[data-canopy-field].canopy-selected,[data-canopy-field].canopy-editing{outline:2px solid #005f6a;outline-offset:3px;background-color:rgba(95,212,140,.12)}
[data-canopy-field]:is(.canopy-selected,.canopy-editing),[data-canopy-field]:is(.canopy-selected,.canopy-editing) *{text-decoration:none!important}
[data-canopy-field].canopy-editing{cursor:text!important}
::highlight(canopy-over){color:oklch(0.5 0.2 25);background-color:oklch(0.68 0.21 25 / .2)}
[data-canopy-prompt]:empty{text-decoration:none!important}
[data-canopy-prompt]:empty::before{content:attr(data-canopy-prompt);opacity:.5}
@media (prefers-reduced-motion:reduce){[data-canopy-field]{transition:none}}
</style>`;

export function canvasBridge(mode: "edit" | "view"): string {
  return `${mode === "edit" ? MARKS : ""}<script>
(function () {
  if (window.parent === window) return;
  var VIEW = ${mode === "view"};
  var FIELD = "[data-canopy-field]";
  var selected = null;
  var editing = null;

  function post(msg) {
    msg.source = "canopy-canvas";
    window.parent.postMessage(msg, "*");
  }
  function rectOf(el) {
    var r = el.getBoundingClientRect();
    return { x: r.left, y: r.top, width: r.width, height: r.height };
  }
  function fieldsAt(address) {
    return document.querySelectorAll('[data-canopy-field="' + CSS.escape(address) + '"]');
  }
  function select(el) {
    if (selected) selected.classList.remove("canopy-selected");
    selected = el;
    if (el) el.classList.add("canopy-selected");
  }
  // A picture the owner picked, shown in the field's place until the draft's build has it. src null puts back what was there.
  var pictures = [];
  function showImage(address, src) {
    pictures = pictures.filter(function (p) {
      if (p.address !== address) return true;
      p.restore();
      return false;
    });
    if (typeof src !== "string") return;
    fieldsAt(address).forEach(function (o) {
      var img = o.tagName === "IMG" ? o : o.querySelector("img");
      if (!img) return;
      var was = { src: img.getAttribute("src"), srcset: img.getAttribute("srcset"), sources: [] };
      var picture = img.parentElement && img.parentElement.tagName === "PICTURE" ? img.parentElement : null;
      if (picture) picture.querySelectorAll("source").forEach(function (el) {
        was.sources.push({ el: el, srcset: el.getAttribute("srcset") });
        el.setAttribute("srcset", src);
      });
      img.removeAttribute("srcset");
      img.setAttribute("src", src);
      pictures.push({ address: address, restore: function () {
        was.sources.forEach(function (x) { if (x.srcset === null) x.el.removeAttribute("srcset"); else x.el.setAttribute("srcset", x.srcset); });
        if (was.srcset !== null) img.setAttribute("srcset", was.srcset);
        if (was.src === null) img.removeAttribute("src"); else img.setAttribute("src", was.src);
      } });
    });
  }

  // Lists (list() in the contract). An item is a child of the marked element with one of the list's fields in it.
  var LIST = "[data-canopy-list]";
  var over = null; // { list: element, id } of the item the owner is on
  var fresh = null; // the new item's element
  var EMPTY = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect width="48" height="48" fill="#8882"/><path d="M24 18v12M18 24h12" stroke="#888" stroke-width="2" stroke-linecap="round"/></svg>');
  function fieldsIn(el) {
    var all = Array.prototype.slice.call(el.querySelectorAll(FIELD));
    return el.matches(FIELD) ? [el].concat(all) : all;
  }
  function listsAt(address) {
    return document.querySelectorAll('[data-canopy-list="' + CSS.escape(address) + '"]');
  }
  function itemsOf(list) {
    var base = list.getAttribute("data-canopy-list") + "/";
    var out = [];
    Array.prototype.forEach.call(list.children, function (el) {
      var f = fieldsIn(el).find(function (o) { return o.getAttribute("data-canopy-field").indexOf(base) === 0; });
      if (f) out.push({ el: el, id: f.getAttribute("data-canopy-field").slice(base.length).split("/")[0] });
    });
    return out;
  }
  function itemState() {
    if (!over || fresh || !over.list.isConnected) return null;
    var items = itemsOf(over.list);
    var at = items.findIndex(function (i) { return i.id === over.id; });
    if (at < 0) return null;
    var el = items[at].el;
    var name = fieldsIn(el).find(function (o) { return o.textContent.trim(); });
    var a = items[0].el.getBoundingClientRect();
    var b = items.length > 1 ? items[1].el.getBoundingClientRect() : null;
    return {
      list: over.list.getAttribute("data-canopy-list"),
      id: over.id,
      ids: items.map(function (i) { return i.id; }),
      name: name ? name.textContent.replace(/\\s+/g, " ").trim() : "",
      row: Boolean(b && b.top < a.bottom && a.top < b.bottom),
      rect: rectOf(el),
      last: rectOf(items[items.length - 1].el)
    };
  }
  function pointAt(t) {
    var list = t.closest(LIST);
    if (!list) {
      if (over) { over = null; post({ type: "item", item: null }); }
      return;
    }
    var item = itemsOf(list).find(function (i) { return i.el.contains(t); });
    if (!item || (over && over.list === list && over.id === item.id)) return;
    over = { list: list, id: item.id };
    post({ type: "item", item: itemState() });
  }
  if (!VIEW) document.addEventListener("pointerover", function (e) {
    if (e.target instanceof Element) pointAt(e.target);
  }, true);
  function moveItem(address, id, before) {
    listsAt(address).forEach(function (list) {
      var items = itemsOf(list);
      var item = items.find(function (i) { return i.id === id; });
      if (!item) return;
      var next = items.find(function (i) { return i.id === before; });
      list.insertBefore(item.el, next ? next.el : items[items.length - 1].el.nextSibling);
    });
  }
  function removeItem(address, id) {
    listsAt(address).forEach(function (list) {
      itemsOf(list).forEach(function (i) { if (i.id === id) i.el.remove(); });
    });
  }
  function openField(el) {
    var address = el.getAttribute("data-canopy-field");
    post({ type: "select", address: address, index: Array.prototype.indexOf.call(fieldsAt(address), el), value: el.textContent, rect: rectOf(el) });
  }
  function addItem(address, id, prompts) {
    var list = over && over.list.getAttribute("data-canopy-list") === address ? over.list : listsAt(address)[0];
    var items = list ? itemsOf(list) : [];
    if (!items.length) return;
    var last = items[items.length - 1];
    var was = address + "/" + last.id + "/";
    fresh = last.el.cloneNode(true);
    fresh.removeAttribute("id");
    fresh.querySelectorAll("[id]").forEach(function (o) { o.removeAttribute("id"); });
    // What belongs to the item it is copied from goes: its words, its pictures, and links and buttons of its own.
    fresh.querySelectorAll("a,button").forEach(function (o) { if (!o.querySelector(FIELD) && !o.closest(FIELD)) o.remove(); });
    fresh.querySelectorAll("source").forEach(function (o) { o.remove(); });
    (fresh.tagName === "IMG" ? [fresh] : Array.prototype.slice.call(fresh.querySelectorAll("img"))).forEach(function (o) {
      o.removeAttribute("srcset");
      o.setAttribute("src", EMPTY);
      o.setAttribute("alt", "");
    });
    var texts = document.createTreeWalker(fresh, NodeFilter.SHOW_TEXT);
    var text;
    while ((text = texts.nextNode())) text.data = "";
    fieldsIn(fresh).forEach(function (o) {
      var at = o.getAttribute("data-canopy-field");
      if (at.indexOf(was) !== 0) return;
      var key = at.slice(was.length);
      o.setAttribute("data-canopy-field", address + "/" + id + "/" + key);
      o.classList.remove("canopy-selected", "canopy-editing");
      if (o.tagName === "IMG" || o.querySelector("img")) return;
      o.textContent = "";
      if (Object.prototype.hasOwnProperty.call(prompts, key)) o.setAttribute("data-canopy-prompt", prompts[key]);
    });
    last.el.after(fresh);
    over = { list: list, id: id };
    post({ type: "item", item: null });
    fresh.scrollIntoView({ block: "nearest" });
    var first = fieldsIn(fresh).find(function (o) { return o.hasAttribute("data-canopy-prompt"); }) || fieldsIn(fresh)[0];
    if (first) openField(first);
  }
  // The new item is saved: it takes its own id, and its prompts go.
  function keepItem(from, to) {
    if (!fresh) return;
    fieldsIn(fresh).forEach(function (o) {
      var at = o.getAttribute("data-canopy-field");
      if (at.indexOf(from + "/") === 0) o.setAttribute("data-canopy-field", to + at.slice(from.length));
      o.removeAttribute("data-canopy-prompt");
    });
    fresh = null;
  }

  function finish(value) {
    if (!editing) return;
    var e = editing;
    editing = null;
    markOver();
    e.el.removeAttribute("contenteditable");
    e.el.classList.remove("canopy-editing");
    if (e.link) {
      if (e.drag === null) e.link.removeAttribute("draggable");
      else e.link.setAttribute("draggable", e.drag);
    }
    var text = typeof value === "string" ? value : e.original;
    fieldsAt(e.address).forEach(function (o) { o.textContent = text; });
  }

  // A press on another field, or on a link, keeps the caret in the one being edited, for when the Editor keeps it open.
  document.addEventListener("mousedown", function (e) {
    var t = e.target instanceof Element ? e.target : null;
    if (VIEW || !editing || !t || editing.el.contains(t)) return;
    if (t.closest(FIELD) || t.closest("a[href]")) e.preventDefault();
  }, true);

  // A marked field asks the Editor to select it; a link asks it to navigate; anything else is the site's own.
  document.addEventListener("click", function (e) {
    var t = e.target instanceof Element ? e.target : null;
    if (!t) return;
    // In the field being edited a click places the caret and does nothing else. The field can sit inside a link
    // (a card that is one link): left alone, the click follows it and the frame loads the live site, with no bridge.
    if (editing && editing.el.contains(t)) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    var field = VIEW ? null : t.closest(FIELD);
    if (field) {
      e.preventDefault();
      e.stopPropagation();
      var address = field.getAttribute("data-canopy-field");
      var index = Array.prototype.indexOf.call(fieldsAt(address), field);
      post({ type: "select", address: address, index: index, value: field.textContent, rect: rectOf(field) });
      return;
    }
    var a = t.closest("a[href]");
    if (fresh && (!a || fresh.contains(t))) {
      e.preventDefault();
      e.stopPropagation();
      if (!fresh.contains(t)) post({ type: "away" });
      return;
    }
    if (!a) return;
    e.preventDefault();
    e.stopPropagation();
    var url;
    try { url = new URL(a.getAttribute("href"), document.baseURI); } catch (err) { return; }
    var here = new URL(document.baseURI);
    if (url.origin !== here.origin) { post({ type: "external", href: url.href }); return; }
    if (url.pathname === here.pathname) {
      var target = url.hash ? document.getElementById(decodeURIComponent(url.hash.slice(1))) : null;
      if (target) target.scrollIntoView({ block: "start" }); else window.scrollTo(0, 0);
      return;
    }
    post({ type: "navigate", path: url.pathname + url.hash });
  }, true);
  document.addEventListener("submit", function (e) { e.preventDefault(); }, true);

  // Where the text passes the limit, counted as the Editor counts it: each run
  // of whitespace as one space, none at either end. -1 while it fits.
  function overflowStart(text, limit) {
    var count = 0;
    var space = -1;
    for (var i = 0; i < text.length; i++) {
      if (/\\s/.test(text[i])) {
        if (count > 0 && space < 0) space = i;
        continue;
      }
      if (space >= 0) {
        count++;
        if (count > limit) return space;
        space = -1;
      }
      count++;
      if (count > limit) return i;
    }
    return -1;
  }
  // Marks the text past the limit in the field itself, where the owner is typing.
  function markOver() {
    if (!window.CSS || !CSS.highlights || typeof Highlight === "undefined") return;
    CSS.highlights.delete("canopy-over");
    if (!editing || !editing.limit) return;
    var start = overflowStart(editing.el.textContent, editing.limit);
    if (start < 0) return;
    var range = document.createRange();
    var walker = document.createTreeWalker(editing.el, NodeFilter.SHOW_TEXT);
    var seen = 0;
    var placed = false;
    var last = null;
    var node;
    while ((node = walker.nextNode())) {
      if (!placed && start < seen + node.data.length) {
        range.setStart(node, start - seen);
        placed = true;
      }
      seen += node.data.length;
      last = node;
    }
    if (!placed) return;
    range.setEnd(last, last.data.length);
    CSS.highlights.set("canopy-over", new Highlight(range));
  }

  // Enter in the field, or Done in the Editor, which asks. The commit carries the text the field holds: the Editor's
  // copy comes from the input messages below and can be keystrokes behind when Done is clicked.
  function commit() {
    post(editing ? { type: "commit", address: editing.address, value: editing.el.textContent } : { type: "commit" });
  }

  // In-place editing: plain text, one line. Typing past a limit is allowed, so
  // text can be written first and trimmed after; the overflow shows marked.
  document.addEventListener("beforeinput", function (e) {
    if (!editing || e.target !== editing.el) return;
    if (e.inputType === "insertParagraph" || e.inputType === "insertLineBreak") {
      e.preventDefault();
      commit();
    }
  }, true);
  document.addEventListener("input", function (e) {
    if (!editing || e.target !== editing.el) return;
    var value = editing.el.textContent;
    // A browser leaves a line break in a field emptied by hand, and the prompt shows only in one with nothing in it.
    if (!value && editing.el.hasAttribute("data-canopy-prompt")) editing.el.textContent = "";
    fieldsAt(editing.address).forEach(function (o) { if (o !== editing.el) o.textContent = value; });
    markOver();
    post({ type: "input", address: editing.address, value: value, rect: rectOf(editing.el) });
  }, true);
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") post({ type: editing ? "cancel" : "deselect" });
  }, true);

  // Keep the Editor's panel beside the field as the page scrolls or reflows.
  var queued = false;
  function report() {
    queued = false;
    var el = editing ? editing.el : selected;
    if (el) post({ type: "rect", rect: rectOf(el) });
    if (over) post({ type: "item", item: itemState() });
    post({ type: "scroll", y: window.scrollY });
  }
  function queue() { if (!queued) { queued = true; requestAnimationFrame(report); } }
  window.addEventListener("scroll", queue, { passive: true });
  window.addEventListener("resize", queue, { passive: true });

  window.addEventListener("message", function (e) {
    if (e.source !== window.parent || !e.data || typeof e.data !== "object") return;
    var m = e.data;
    if (m.type === "edit" && !VIEW && selected && selected.getAttribute("data-canopy-field") === m.address) {
      editing = { el: selected, address: m.address, original: selected.textContent, limit: m.limit || 0, link: null, drag: null };
      // A link round the field can be dragged, and a press on something that can be starts a drag, not a caret or a
      // selection (Firefox places no caret at all). The link can't be dragged while the field is open.
      var link = selected.parentElement ? selected.parentElement.closest("a[href]") : null;
      if (link) {
        editing.link = link;
        editing.drag = link.getAttribute("draggable");
        link.setAttribute("draggable", "false");
      }
      markOver();
      selected.setAttribute("contenteditable", "plaintext-only");
      selected.classList.add("canopy-editing");
      selected.focus();
      var range = document.createRange();
      range.selectNodeContents(selected);
      var sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    } else if (m.type === "select" && !VIEW && typeof m.address === "string") {
      var those = fieldsAt(m.address);
      select(those[m.index || 0] || those[0] || null);
    } else if (m.type === "commit") {
      commit();
    } else if (m.type === "finish") {
      finish(m.value);
    } else if (m.type === "image" && !VIEW && typeof m.address === "string") {
      showImage(m.address, m.src);
      queue();
    } else if (m.type === "move-item" && !VIEW) {
      moveItem(m.list, m.id, m.before);
      queue();
    } else if (m.type === "remove-item" && !VIEW) {
      removeItem(m.list, m.id);
      queue();
    } else if (m.type === "add-item" && !VIEW) {
      addItem(m.list, m.id, m.prompts || {});
    } else if (m.type === "drop-item") {
      if (fresh) fresh.remove();
      fresh = null;
      queue();
    } else if (m.type === "keep-item") {
      keepItem(m.from, m.to);
      queue();
    } else if (m.type === "open-field") {
      var asked = fresh ? fieldsIn(fresh).find(function (o) { return o.getAttribute("data-canopy-field") === m.address; }) : null;
      if (asked) openField(asked);
    } else if (m.type === "patch" && typeof m.value === "string") {
      fieldsAt(m.address).forEach(function (o) { o.textContent = m.value; });
    } else if (m.type === "deselect") {
      finish();
      select(null);
    } else if (m.type === "scroll-to") {
      var to = fieldsAt(m.address)[0];
      if (to) to.scrollIntoView({ block: "center" });
    } else if (m.type === "restore") {
      // A newer build of the same page, about to replace the one on screen.
      var done = false;
      var apply = function () {
        if (done) return;
        done = true;
        window.scrollTo(0, m.y || 0);
        var rect = null;
        if (typeof m.address === "string") {
          var all = fieldsAt(m.address);
          var el = all[m.index || 0] || all[0];
          if (el) {
            select(el);
            // Keep the field where the owner last saw it, whatever changed above it.
            if (typeof m.top === "number") window.scrollBy(0, el.getBoundingClientRect().top - m.top);
            rect = rectOf(el);
          }
        }
        // The controls stay on the item the owner is on.
        var list = m.item ? listsAt(m.item.list)[0] : null;
        if (list) over = { list: list, id: m.item.id };
        post({ type: "restored", rect: rect, item: itemState() });
      };
      if (document.readyState === "complete") apply();
      else {
        window.addEventListener("load", apply, { once: true });
        setTimeout(apply, 1500);
      }
    } else if (m.type === "scroll-hash" && typeof m.hash === "string") {
      var anchor = document.getElementById(decodeURIComponent(m.hash));
      if (anchor) anchor.scrollIntoView({ block: "start" });
    } else if (m.type === "ping") {
      // Asked once the frame has loaded: an answer says the page in it is still this one (components/sites/site-frame.tsx).
      post({ type: "pong" });
    }
  });

  post({ type: "ready", path: new URL(document.baseURI).pathname, title: document.title, fields: document.querySelectorAll(FIELD).length });
})();
</script>`;
}
