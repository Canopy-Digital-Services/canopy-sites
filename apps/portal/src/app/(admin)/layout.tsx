// UI: see docs/UX_PATTERNS.md for layout and component conventions.
import { Suspense } from "react";
import type { Metadata } from "next";
import { requireAuth, getCurrentAccountId, getCurrentEntitlements } from "@/lib/auth-utils";
import Link from "next/link";
import { BrandMark } from "@/components/brand-mark";
import { TopNavLayout } from "@/components/patterns/top-nav-layout";
import { UserMenu } from "@/components/patterns/user-menu";
import { NotificationBell } from "@/components/notification-bell";
import { HelpBubble } from "@/components/help-bubble";
import { prisma } from "@/lib/db";
import { PlanResolutionDialog } from "@/components/plan/plan-resolution-dialog";
import { SitesNav } from "@/components/sites/sites-nav";
import { DraftStatus } from "@/components/sites/draft-status";
import { ActingBanner } from "@/components/acting-banner";
import { homePathFor, productFor, productMetadata, requireHomeHost } from "@/lib/product";
import { welcomeVideosFor } from "@/lib/welcome-video";
import { accountHasForm } from "@/lib/data-access/forms";
import { isActing } from "@/lib/act-as";
import { sitesTabsFor } from "@/lib/sites-tabs";
import { accountHasGallery } from "@/lib/site-tools";
import { listNotificationsForAccount } from "@/lib/data-access/notifications";

export async function generateMetadata(): Promise<Metadata> {
  return productMetadata(productFor(await getCurrentEntitlements()));
}

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requireAuth();
  const accountId = await getCurrentAccountId();
  const entitlements = await getCurrentEntitlements();
  // Each account lives on its own product's host (PRD D22).
  await requireHomeHost(entitlements);
  // The account's products pick the chrome and the title; the hostname plays no part.
  const product = productFor(entitlements);
  const welcome = product === "sites" ? await welcomeVideosFor(session, accountId) : [];
  const notifications = await listNotificationsForAccount(accountId);
  const [hasGallery, hasForm] = product === "sites" ? await Promise.all([accountHasGallery(accountId), accountHasForm(accountId)]) : [false, false];
  const sitesTabs = product === "sites" ? sitesTabsFor({ hasGallery, hasForm, acting: isActing(session) }) : [];

  // When a downgrade has unpublished all of the account's forms, block every
  // admin route with the resolution dialog. The user picks which forms stay
  // published (up to the new cap) before anything else is possible.
  const resolutionForms = entitlements.requiresPlanResolution
    ? await prisma.form.findMany({
        where: { accountId },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          name: true,
          title: true,
          createdAt: true,
          _count: { select: { submissions: true } },
        },
      })
    : [];

  return (
    <div
      className="min-h-screen bg-cover bg-center bg-no-repeat"
      style={{ backgroundImage: "url('/Forms%20Just%20Swoops.png')" }}
    >
      <ActingBanner />
      <TopNavLayout
        logo={
          <Link href={homePathFor(entitlements)}>
            <BrandMark size="sm" product={product} className="gap-2" />
          </Link>
        }
        navItems={product === "sites" ? <SitesNav tabs={sitesTabs} /> : undefined}
        userMenu={
          <div className="flex items-center gap-3">
            {product === "sites" ? <DraftStatus /> : null}
            <NotificationBell initialItems={notifications} />
            <UserMenu
              email={session.user?.email}
              name={session.user?.name}
              isGlobalAdmin={session.user?.role === "GLOBAL_ADMIN"}
            />
          </div>
        }
      >
        {children}
      </TopNavLayout>
      <Suspense fallback={null}>
        <HelpBubble accountEmail={session.user?.email ?? ""} sitesEnabled={entitlements.sitesEnabled} welcome={welcome} />
      </Suspense>
      {entitlements.requiresPlanResolution && (
        <PlanResolutionDialog
          planDisplayName={entitlements.planDisplayName}
          maxPublishedForms={entitlements.maxPublishedForms}
          forms={resolutionForms.map((f) => ({
            id: f.id,
            name: f.name,
            title: f.title,
            submissionsCount: f._count.submissions,
            createdAt: f.createdAt.toISOString(),
          }))}
        />
      )}
    </div>
  );
}
