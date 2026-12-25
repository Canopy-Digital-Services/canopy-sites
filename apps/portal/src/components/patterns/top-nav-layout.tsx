"use client";
// UI: see docs/UX_PATTERNS.md for layout and component conventions.

import { useRef, useState, useSyncExternalStore } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";

type TopNavLayoutProps = {
  logo: React.ReactNode;
  navItems?: React.ReactNode;
  userMenu: React.ReactNode;
  children: React.ReactNode;
};

const subscribeMounted = () => () => {};
const getMountedClient = () => true;
const getMountedServer = () => false;

export function TopNavLayout({ logo, navItems, userMenu, children }: TopNavLayoutProps) {
  const pathname = usePathname();
  const menuButton = useRef<HTMLButtonElement>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  // The layout outlives the page, so the drawer has to be told the page changed.
  const address = `${pathname}?${useSearchParams()}`;
  const [menuAddress, setMenuAddress] = useState(address);
  if (menuAddress !== address) {
    setMenuAddress(address);
    setMobileMenuOpen(false);
  }
  const mounted = useSyncExternalStore(subscribeMounted, getMountedClient, getMountedServer);

  return (
    <div className="flex flex-col min-h-screen">
      {/* Desktop nav bar */}
      <header className="hidden md:flex items-center h-14 px-6 border-b bg-muted/40 sticky top-0 z-10 backdrop-blur-sm gap-6">
        <div className="shrink-0">{logo}</div>
        <nav className="flex items-center gap-1">{navItems}</nav>
        <div className="ml-auto">{userMenu}</div>
      </header>

      {/* Mobile nav bar */}
      <header className="md:hidden flex items-center h-14 px-4 border-b bg-muted/40 sticky top-0 z-10 backdrop-blur-sm">
        <div className="shrink-0">{logo}</div>
        <div className="ml-auto">
          {navItems ? (
            <Button
              ref={menuButton}
              variant="ghost"
              size="icon-sm"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu className="h-4 w-4" />
            </Button>
          ) : (
            userMenu
          )}
        </div>
      </header>

      {/* Main content */}
      <main className="flex-1 flex flex-col">
        {children}
      </main>

      <footer className="py-4 text-center text-xs text-muted-foreground/60">
        &copy; 2026 Canopy Digital Services. All rights reserved.
      </footer>

      {/* Mobile drawer — deferred to client to keep useId() tree consistent */}
      {mounted && (
        <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
          <SheetContent
            side="left"
            className="w-64 p-6 flex flex-col gap-6"
            // The button is outside the Sheet, which would leave focus nowhere.
            onCloseAutoFocus={(e) => {
              e.preventDefault();
              menuButton.current?.focus();
            }}
            // A link to the page already showing goes nowhere, so its click closes the drawer.
            onClick={(e) => {
              const link = (e.target as Element).closest("a");
              if (link && !link.target && link.pathname === pathname) setMobileMenuOpen(false);
            }}
          >
            <SheetTitle className="sr-only">Navigation Menu</SheetTitle>
            <div className="shrink-0">{logo}</div>
            <nav className="flex flex-col gap-1 [&_a]:justify-start">{navItems}</nav>
            <div className="mt-auto pt-4 border-t border-border/50">{userMenu}</div>
          </SheetContent>
        </Sheet>
      )}
    </div>
  );
}
