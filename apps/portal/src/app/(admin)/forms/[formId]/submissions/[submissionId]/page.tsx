import { Mail, Phone } from "lucide-react";
import { getCurrentAccountId, getCurrentEntitlements } from "@/lib/auth-utils";
import { getSession } from "@/lib/session";
import { isActing } from "@/lib/act-as";
import { markSubmissionRead } from "@/lib/data-access/notifications";
import { getOwnedForm } from "@/lib/data-access/forms";
import { setSubmissionSpam, setSubmissionStatus } from "@/actions/submissions";
import { prisma } from "@/lib/db";
import { notFound } from "next/navigation";
import { answerHasParts, formatCompositeValue } from "@/lib/composite-format";
import { PageHeader } from "@/components/patterns/page-header";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageContent } from "@/components/patterns/page-content";
import { SPAM_REASONS, type SpamReason } from "@/lib/site-forms/spam";
import { LocalTime } from "@/components/local-time";

export default async function SubmissionDetailPage({
  params,
}: {
  params: Promise<{ formId: string; submissionId: string }>;
}) {
  const { formId, submissionId } = await params;
  const accountId = await getCurrentAccountId();

  let form;
  try {
    form = await getOwnedForm(formId, accountId);
  } catch {
    notFound();
  }

  const found = await prisma.submission.findFirst({
    where: {
      id: submissionId,
      formId: form.id,
    },
  });

  if (!found) {
    notFound();
  }

  // Opening a submission reads it, whichever way it was reached, which takes
  // it out of the bell and the form's "new" count. An operator acting as the
  // client leaves it unread for the owner. Rendered only on a real visit: a
  // dynamic page has no loading boundary here, so a link's prefetch doesn't
  // render it.
  let submission = found;
  if (found.status === "NEW" && !isActing(await getSession())) {
    if (await markSubmissionRead(accountId, form.id, found.id)) {
      submission = { ...found, status: "READ" };
    }
  }

  // Build field lookup map (label, type, options) for pretty rendering
  const fieldMap = new Map(
    form.fields.map((f) => [
      f.name,
      { label: f.label, type: f.type, options: f.options },
    ])
  );

  const data = submission.data as Record<string, unknown>;

  // Display entries in the form's current field order, then append any
  // orphan keys (from fields that have since been removed from the form).
  const orderedFieldNames = [...form.fields]
    .sort((a, b) => a.order - b.order)
    .map((f) => f.name);
  const orphanKeys = Object.keys(data).filter((k) => !fieldMap.has(k));
  const displayKeys = [
    ...orderedFieldNames.filter((name) => name in data),
    ...orphanKeys,
  ];
  const meta = submission.meta as {
    ipHash?: string;
    userAgent?: string;
    referrer?: string;
    origin?: string;
  };

  const spamReason = SPAM_REASONS[submission.spamReason as SpamReason];

  // Set only for a Sites account, whose owner answers from here.
  const { email, phone } = (await getCurrentEntitlements()).sitesEnabled ? submission : { email: null, phone: null };

  return (
    <PageContent>
    <div className="space-y-6">
      <PageHeader
        title="Submission Details"
        description={form.name}
        backHref={`/forms/${formId}?mode=submissions`}
        actions={
          email || phone ? (
            <>
              {email && (
                <Button asChild>
                  <a href={`mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(`Re: ${form.name}`)}`}>
                    <Mail className="h-4 w-4" />
                    Reply by email
                  </a>
                </Button>
              )}
              {phone && (
                <Button variant={email ? "outline" : "default"} asChild>
                  <a href={`tel:${phone}`}>
                    <Phone className="h-4 w-4" />
                    Call
                  </a>
                </Button>
              )}
            </>
          ) : undefined
        }
      />

      <div className="flex items-center gap-3">
        <Badge variant={submission.status === "NEW" ? "default" : "secondary"}>
          {submission.status}
        </Badge>
        {submission.isSpam && <Badge variant="destructive">SPAM</Badge>}
        {spamReason && <span className="text-sm text-muted-foreground">Marked as spam: {spamReason}</span>}
        <span className="text-sm text-muted-foreground">
          <LocalTime value={submission.createdAt} />
        </span>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Form Data</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {displayKeys.map((key) => {
              const value = data[key];
              const fieldInfo = fieldMap.get(key);
              const label = fieldInfo?.label || key;
              return (
                <div key={key}>
                  <div className="text-sm font-medium text-muted-foreground">
                    {label}
                  </div>
                  <div className="text-sm mt-1">
                    {typeof value === "boolean"
                      ? value ? "Yes" : "No"
                      : Array.isArray(value)
                      ? (value as string[]).join(", ")
                      : typeof value === "object" && value !== null
                      ? fieldInfo && answerHasParts(fieldInfo.type)
                        ? formatCompositeValue(
                            fieldInfo.type,
                            value as Record<string, unknown>,
                            fieldInfo.options
                          )
                        : JSON.stringify(value, null, 2)
                      : String(value)}
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Metadata</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3 text-sm">
            <div>
              <div className="font-medium text-muted-foreground">IP Hash</div>
              <code className="text-xs bg-muted px-2 py-1 rounded-md">
                {meta.ipHash}
              </code>
            </div>
            <div>
              <div className="font-medium text-muted-foreground">
                User Agent
              </div>
              <div>{meta.userAgent || "N/A"}</div>
            </div>
            <div>
              <div className="font-medium text-muted-foreground">Referrer</div>
              <div>{meta.referrer || "N/A"}</div>
            </div>
            <div>
              <div className="font-medium text-muted-foreground">Origin</div>
              <div>{meta.origin || "N/A"}</div>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Actions</CardTitle>
        </CardHeader>
        <CardFooter>
          <div className="flex flex-wrap gap-2">
            <form action={setSubmissionStatus.bind(null, formId, submissionId, "READ")}>
              <Button
                type="submit"
                variant={submission.status === "NEW" ? "default" : "outline"}
                disabled={submission.status === "READ"}
              >
                Mark as Read
              </Button>
            </form>
            <form
              action={setSubmissionStatus.bind(null, formId, submissionId, "ARCHIVED")}
            >
              <Button
                type="submit"
                variant="outline"
                disabled={submission.status === "ARCHIVED"}
              >
                Archive
              </Button>
            </form>
            <form action={setSubmissionStatus.bind(null, formId, submissionId, "NEW")}>
              <Button
                type="submit"
                variant="outline"
                disabled={submission.status === "NEW"}
              >
                Mark as New
              </Button>
            </form>
            <form
              action={setSubmissionSpam.bind(null, formId, submissionId, !submission.isSpam)}
            >
              <Button
                type="submit"
                variant={submission.isSpam ? "default" : "outline"}
              >
                {submission.isSpam ? "Not Spam" : "Mark as Spam"}
              </Button>
            </form>
          </div>
        </CardFooter>
      </Card>
    </div>
    </PageContent>
  );
}
