// UI: see docs/UX_PATTERNS.md for layout and component conventions.
import { notFound } from "next/navigation";
import { Markdown } from "@/components/markdown";
import { getAllDocs, getDocBySlug, getPrevNext } from "@/lib/docs";
import { DocsBreadcrumb } from "@/components/docs/docs-breadcrumb";
import { DocTOC } from "@/components/docs/doc-toc";
import { PrevNext } from "@/components/docs/prev-next";
import { getCurrentEntitlements } from "@/lib/auth-utils";
import { productNameFor } from "@/lib/product";

interface DocPageProps {
  params: Promise<{
    slug: string;
  }>;
}

export async function generateMetadata({ params }: DocPageProps) {
  const { slug } = await params;
  const entitlements = await getCurrentEntitlements();
  const doc = await getDocBySlug(slug, entitlements.sitesEnabled);
  if (!doc) return {};
  return {
    title: `${doc.title} · ${productNameFor(entitlements)} docs`,
    description: doc.description || undefined,
  };
}

export default async function DocPage({ params }: DocPageProps) {
  const { slug } = await params;
  if (slug === "index") {
    notFound();
  }

  // A page of the other product's help isn't there for this account.
  const { sitesEnabled } = await getCurrentEntitlements();
  const allDocs = await getAllDocs(sitesEnabled);
  const doc = await getDocBySlug(slug, sitesEnabled);
  if (!doc) {
    notFound();
  }

  const { prev, next } = getPrevNext(slug, allDocs);

  return (
    <div className="flex gap-10">
      <div className="flex-1 min-w-0">
        <DocsBreadcrumb title={doc.title} group={doc.group} />

        <header className="mb-8">
          <h1 className="text-4xl font-heading font-bold tracking-tight">
            {doc.title}
          </h1>
          {doc.description ? (
            <p className="mt-3 text-lg text-muted-foreground leading-relaxed">
              {doc.description}
            </p>
          ) : null}
        </header>

        <Markdown content={doc.content} />

        <PrevNext prev={prev} next={next} />
      </div>

      <DocTOC headings={doc.headings} />
    </div>
  );
}
