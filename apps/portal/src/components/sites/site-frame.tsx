"use client";

import { useLayoutEffect, useRef } from "react";

/** How long the page a frame has loaded gets to answer before the frame counts as lost. */
const ANSWER_MS = 3000;
/** A page gone this soon after it loaded left by itself (a redirect), not at its person's click. */
const SOON_MS = 3000;

/**
 * A page of the site in a sandboxed srcdoc frame, as the Editor's canvas and
 * the preview page show it, and the net under it: the sandbox still lets the
 * frame navigate itself (a site script assigning `location`, `form.submit()`,
 * a meta refresh, a click the bridge missed), and what it loads then is the
 * live site, with no bridge, under a page that goes on as if it showed the
 * draft. `onLost` says the frame no longer shows the page it was given, and
 * the page showing it puts that page back.
 *
 * A frame is mounted for one document (its `key` changes with its HTML), and
 * that document fires one `load` here, shown or hidden (measured in Chromium
 * 151 and Firefox 153, 2026-12-04). So the frame is lost when:
 *
 * - a second `load` arrives: another document replaced the first (the live
 *   site, a browser's error page, the srcdoc itself reloaded or rewritten);
 * - the bridge doesn't answer a `ping` sent at the first `load`: the frame
 *   left before the page finished loading, and the one `load` was the other
 *   document's.
 *
 * Not caught: Firefox fires no `load` for a page it couldn't reach, so a
 * frame that left for an address that doesn't answer shows Firefox's error
 * page until its person picks a page. A message from the bridge's `pagehide`
 * would say so, but it arrives here with no `source` to tell which frame
 * sent it.
 */
export function SiteFrame({
  html,
  onLost,
  ...frame
}: Omit<React.ComponentProps<"iframe">, "src" | "srcDoc" | "onLoad"> & {
  html: string;
  /**
   * The frame's document is no longer the one it was given. `soon`: it never
   * was, or it left within moments of loading; a page put back that is lost
   * again `soon` is leaving by itself, and putting it back once more would
   * never end.
   */
  onLost: (soon: boolean) => void;
}) {
  const watch = useRef<{ frame: Window | null; loadedAt: number | null; lost: boolean; timer: ReturnType<typeof setTimeout> | undefined }>({
    frame: null,
    loadedAt: null,
    lost: false,
    timer: undefined,
  });
  // The answer may be three seconds after the render that sent the ping: it goes to the newest handler.
  const report = useRef(onLost);
  useLayoutEffect(() => {
    report.current = onLost;
  });

  // Listening from the commit that mounts the frame, so no answer can come before it.
  useLayoutEffect(() => {
    const w = watch.current;
    const onMessage = (e: MessageEvent) => {
      if (!w.frame || e.source !== w.frame) return;
      const m = e.data as { source?: unknown; type?: unknown } | null;
      if (m && typeof m === "object" && m.source === "canopy-canvas" && m.type === "pong") clearTimeout(w.timer);
    };
    window.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("message", onMessage);
      clearTimeout(w.timer);
    };
  }, []);

  function lose(soon: boolean) {
    const w = watch.current;
    if (w.lost) return;
    w.lost = true;
    clearTimeout(w.timer);
    report.current(soon);
  }

  return (
    <iframe
      {...frame}
      srcDoc={html}
      onLoad={(e) => {
        const w = watch.current;
        const now = performance.now();
        if (w.loadedAt !== null) {
          lose(now - w.loadedAt < SOON_MS);
          return;
        }
        w.loadedAt = now;
        w.frame = e.currentTarget.contentWindow;
        w.frame?.postMessage({ type: "ping" }, "*");
        w.timer = setTimeout(() => lose(true), ANSWER_MS);
      }}
    />
  );
}
