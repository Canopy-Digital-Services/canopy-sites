"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * The form as it looks on the site, over the card's drawn thumbnail once it
 * has loaded; a form that isn't on the live site leaves the drawn one. The
 * frame is four times the card's size, shown at a quarter, so the page lays
 * out as it does on a computer.
 */
export function FormPicture({ formId }: { formId: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source && e.source === frame.current?.contentWindow && e.data?.source === "canopy-form-picture") setReady(true);
    };
    window.addEventListener("message", onMessage);
    // Asks again, for a frame that was ready before this was listening.
    frame.current?.contentWindow?.postMessage({ type: "ping" }, "*");
    return () => window.removeEventListener("message", onMessage);
  }, []);

  return (
    <iframe
      ref={frame}
      src={`/api/forms/${formId}/picture`}
      title=""
      loading="lazy"
      sandbox="allow-scripts"
      tabIndex={-1}
      className={cn("pointer-events-none absolute left-0 top-0 h-[400%] w-[400%] origin-top-left scale-25 bg-white transition-opacity", !ready && "opacity-0")}
    />
  );
}
