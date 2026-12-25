"use client";
// UI: see docs/UX_PATTERNS.md for layout and component conventions.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChartLine, ClipboardList, Images, LayoutTemplate, Lightbulb, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SITES_TABS, sitesTabOf, type SitesTabId } from "@/lib/sites-tabs";

const ICONS: Record<SitesTabId, LucideIcon> = {
  "quick-edit": Lightbulb,
  editor: LayoutTemplate,
  images: Images,
  forms: ClipboardList,
  stats: ChartLine,
};

/** Top-nav items for accounts with Canopy Sites: the account's tabs, which the layout works out with `sitesTabsFor`. */
export function SitesNav({ tabs }: { tabs: readonly SitesTabId[] }) {
  const current = sitesTabOf(usePathname());

  return SITES_TABS.filter(({ id }) => tabs.includes(id)).map(({ id, href, label }) => {
    const Icon = ICONS[id];
    const active = id === current;
    return (
      <Button
        key={href}
        asChild
        variant={active ? "secondary" : "ghost"}
        size="sm"
      >
        <Link href={href} aria-current={active ? "page" : undefined}>
          {/* On a tablet's bar the labels need the icons' room; the phone's drawer has both. */}
          <Icon className="mr-2 h-4 w-4 md:hidden lg:block" />
          {label}
        </Link>
      </Button>
    );
  });
}
