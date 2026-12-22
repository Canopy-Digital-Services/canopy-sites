// UI: see docs/UX_PATTERNS.md for layout and component conventions.
import type { Metadata } from "next";
import { HostProductProvider } from "@/components/auth-brand-mark";
import { readConfirmLink } from "@/lib/notify-addresses";
import { getHostProduct, productMetadata } from "@/lib/product";
import { ConfirmCard } from "./confirm-card";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  // The token is in the URL: never index the page or send it onward.
  return { ...productMetadata(await getHostProduct()), robots: { index: false, follow: false }, referrer: "no-referrer" };
}

/**
 * Where an address asked to get a form's emails says yes. Outside the (auth)
 * group, whose layout sends a signed-in browser home: whoever reads a shared
 * mailbox may be signed in as themselves.
 */
export default async function ConfirmEmailPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const raw = (await searchParams).token;
  const token = typeof raw === "string" ? raw : "";
  const link = await readConfirmLink(token);
  return (
    <div
      className="flex min-h-screen items-center justify-center bg-cover bg-center bg-no-repeat px-4 py-8"
      style={{ backgroundImage: "url('/Forms%20Background.png')" }}
    >
      <div className="w-full max-w-md">
        <HostProductProvider product={await getHostProduct()}>
          <ConfirmCard token={token} link={link} />
        </HostProductProvider>
      </div>
    </div>
  );
}
