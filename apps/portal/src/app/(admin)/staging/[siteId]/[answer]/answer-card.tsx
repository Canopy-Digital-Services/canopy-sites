"use client";

// UI: see docs/UX_PATTERNS.md for layout and component conventions.
import { useState } from "react";
import { Loader2 } from "lucide-react";
import type { StagingRequestKind } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { answerStaging } from "@/actions/staging";
import { HELP_MESSAGE_MAX } from "@/lib/site-tools/help-request-limits";

/** Approving a staged site, or the words of a change to it, and then back to the staged page. */
export function AnswerCard({
  siteId,
  siteName,
  kind,
  commit,
  page,
  back,
}: {
  siteId: string;
  siteName: string;
  kind: StagingRequestKind;
  commit: string;
  page: string;
  back: string;
}) {
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const approving = kind === "APPROVAL";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!approving && !message.trim()) return setError("Say what you want changed.");
    setError(null);
    setIsSending(true);
    // Left sending on success: the page is on its way out.
    const result = await answerStaging(siteId, kind, { commit, page, message }).catch(() => ({ error: "That didn't send. Try again." }));
    if ("url" in result) return window.location.assign(result.url);
    setError(result.error);
    setIsSending(false);
  }

  return (
    <Card>
      <form noValidate onSubmit={submit} className="contents">
        <CardHeader>
          <CardTitle>
            <h1>{approving ? `Approve ${siteName}?` : "Request a change"}</h1>
          </CardTitle>
        </CardHeader>
        {approving && !error ? null : (
          <CardContent className="space-y-2">
            {approving ? null : (
              <>
                <Label htmlFor="change">What do you want changed?</Label>
                <Textarea
                  id="change"
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  maxLength={HELP_MESSAGE_MAX}
                  className="min-h-24"
                  aria-invalid={error && !message.trim() ? true : undefined}
                  disabled={isSending}
                  autoFocus
                />
              </>
            )}
            {error ? (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}
          </CardContent>
        )}
        <CardFooter className="justify-end gap-2">
          <Button variant="outline" asChild>
            <a href={back}>Cancel</a>
          </Button>
          <Button type="submit" disabled={isSending}>
            {isSending ? <Loader2 className="animate-spin" /> : null}
            {approving ? "Approve" : "Send"}
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
