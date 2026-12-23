// UI: see docs/UX_PATTERNS.md for layout and component conventions.
import type { PhotoList } from "@/lib/site-tools/photo-lists";
import { photoSrc } from "@/lib/site-media/upload";

/** A list of a site's photos, in the list's order. Which list is `list.address`: nothing here is true of only one. */
export function PhotoGrid({ list, site }: { list: PhotoList; site: { id: string; commit: string } }) {
  const heading = `photos-${list.address.replaceAll("/", "-")}`;
  return (
    <section aria-labelledby={heading} className="space-y-4">
      <div className="flex items-baseline gap-3">
        <h2 id={heading} className="font-heading text-[1.375rem] font-semibold leading-tight">
          {list.label}
        </h2>
        <span className="text-sm text-muted-foreground">{list.max === null ? list.photos.length : `${list.photos.length} of ${list.max}`}</span>
      </div>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 lg:grid-cols-4">
        {list.photos.map((photo) => (
          <li key={photo.id} className="aspect-square overflow-hidden rounded-md bg-muted">
            {/* eslint-disable-next-line @next/next/no-img-element -- Behind the session, already the size it shows at */}
            <img src={photoSrc(site, photo.src)} alt={photo.alt} loading="lazy" className="h-full w-full object-cover" />
          </li>
        ))}
      </ul>
    </section>
  );
}
