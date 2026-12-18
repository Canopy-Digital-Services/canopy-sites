import { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPublishedForm, getFormProduct } from "@/lib/data-access/forms";
import { HostedFormPage } from "@/components/forms/hosted-form-page";
import { productMetadata } from "@/lib/product";

type Props = {
  params: Promise<{ formId: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { formId } = await params;
  const [form, product] = await Promise.all([getPublishedForm(formId), getFormProduct(formId)]);
  // The owner's product's favicon; a Sites account's visitors never see the Forms name.
  const icons = productMetadata(product ?? "sites").icons;

  if (!form) {
    return { title: product === "forms" ? "Form Not Available | Canopy Forms" : "Form Not Available", icons };
  }

  return {
    title: form.title || form.name,
    description: form.description || undefined,
    icons,
    openGraph: {
      title: form.title || form.name,
      description: form.description || undefined,
      type: "website",
    },
  };
}

/** `branded` shows the Canopy Forms logo, for a Forms account's form only. */
function FormNotAvailable({ branded }: { branded: boolean }) {
  return (
    <div className="min-h-screen bg-muted/40 flex items-center justify-center p-4">
      <div className="text-center space-y-4 max-w-md">
        {branded && (
          <div className="flex justify-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/forms-logo.svg"
              alt="Canopy Forms"
              width={48}
              height={48}
              className="opacity-60"
            />
          </div>
        )}
        <h1 className="text-2xl font-heading font-semibold tracking-tight text-foreground">
          Form Not Available
        </h1>
        <p className="text-muted-foreground">
          This form is not currently accepting responses. Please contact the
          form owner if you believe this is an error.
        </p>
      </div>
    </div>
  );
}

export default async function HostedFormRoute({ params }: Props) {
  const { formId } = await params;
  const [form, product] = await Promise.all([getPublishedForm(formId), getFormProduct(formId)]);
  // No such form is a true 404; the rest are 200s.
  if (!product) notFound();
  // Canopy Forms branding (logo, "Powered by" footer) only on a Forms account's form.
  const branded = product === "forms";

  if (!form) {
    // Form exists but is unpublished — show friendly page (200 status)
    return <FormNotAvailable branded={branded} />;
  }

  // Embedded forms aren't reachable via /f/[formId] — show the same friendly
  // page as unpublished so the response stays 200 (avoids search-engine
  // caching a 404 if a user later switches to a HOSTED form at this URL).
  if (form.type === "EMBEDDED") {
    return <FormNotAvailable branded={branded} />;
  }

  // A client component's props go to the browser whole, so it gets the
  // fields it renders from, by name, and never the row.
  return (
    <HostedFormPage
      form={{
        id: form.id,
        slug: form.slug,
        title: form.title,
        description: form.description,
        successMessage: form.successMessage,
        redirectUrl: form.redirectUrl,
        defaultTheme: form.defaultTheme,
        fields: form.fields,
      }}
      branded={branded}
    />
  );
}
