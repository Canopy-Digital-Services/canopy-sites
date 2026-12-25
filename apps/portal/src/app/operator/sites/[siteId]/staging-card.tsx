"use client";

// UI: see docs/UX_PATTERNS.md for layout and component conventions.
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { useRunAction } from "@/hooks/use-run-action";
import { replaceSiteStagingLink, turnOffSiteStaging, turnOnSiteStaging, updateSiteStaging } from "@/actions/admin/site-staging";
import { branchError, SITE_BRANCH_MAX_LENGTH } from "@/lib/sites";
import { CopyLinkField } from "../../copy-link-field";

/** A site's staging as its card shows it; times are formatted on the server. */
export type StagingState = {
  branch: string;
  /** Null once the environment's staging host is no longer configured. */
  link: string | null;
  build: "building" | "ready" | "failed";
  error: string | null;
  /** The end of a failed build's log. */
  logEnd: string | null;
  /** The build the link shows, which outlives a failed one after it. Null until the first succeeds. */
  shown: { commit: string; when: string } | null;
  /** The newest approval, which can be of an earlier build. */
  approved: { commit: string | null; by: string; when: string } | null;
};

const ASK_EVERY_MS = 3_000;

/**
 * The site's staging (ROADMAP E43): its in-progress branch, built by Sites
 * and shown to whoever holds the private link. The page is asked again while
 * a build runs, so the card says when it is ready.
 */
export function StagingCard({
  siteId,
  configured,
  hasRepo,
  staging,
}: {
  siteId: string;
  configured: boolean;
  hasRepo: boolean;
  staging: StagingState | null;
}) {
  const router = useRouter();
  const { run, isPending } = useRunAction();
  const building = staging?.build === "building";

  useEffect(() => {
    if (!building) return;
    const timer = setInterval(() => router.refresh(), ASK_EVERY_MS);
    return () => clearInterval(timer);
  }, [building, router]);

  if (!staging) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Staging</CardTitle>
        </CardHeader>
        {!configured ? (
          <CardContent>
            <p className="text-sm text-muted-foreground">The staging host isn&apos;t configured in this environment (STAGING_URL is not set to one).</p>
          </CardContent>
        ) : !hasRepo ? (
          <CardContent>
            <p className="text-sm text-muted-foreground">Set the site&apos;s repository first.</p>
          </CardContent>
        ) : (
          <TurnOnForm disabled={isPending} onSubmit={(branch) => run(() => turnOnSiteStaging(siteId, branch))} />
        )}
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Staging</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <dl className="grid grid-cols-[8rem_1fr] gap-y-2">
          <dt className="text-muted-foreground">Branch</dt>
          <dd className="break-all font-mono">{staging.branch}</dd>
          <dt className="text-muted-foreground">The link shows</dt>
          <dd className={staging.shown ? undefined : "text-muted-foreground"}>
            {staging.shown ? (
              <>
                <span className="font-mono">{staging.shown.commit}</span>, built {staging.shown.when}
              </>
            ) : (
              "Nothing yet"
            )}
          </dd>
          {staging.approved ? (
            <>
              <dt className="text-muted-foreground">Approved</dt>
              <dd>
                <span className="font-mono">{staging.approved.commit}</span> by {staging.approved.by}, {staging.approved.when}
              </dd>
            </>
          ) : null}
        </dl>
        {building ? (
          <p className="flex items-center gap-2 text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Building…
          </p>
        ) : null}
        {staging.build === "failed" ? (
          <div className="space-y-2">
            <p className="text-destructive">Last build failed{staging.error ? `: ${staging.error}` : "."}</p>
            {staging.logEnd ? (
              <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-md bg-muted p-3 font-mono text-xs">{staging.logEnd}</pre>
            ) : null}
          </div>
        ) : null}
        {staging.link ? (
          // Keyed, so a new link's button says Copy again.
          <CopyLinkField key={staging.link} url={staging.link} label="Staging link" />
        ) : (
          <p className="text-muted-foreground">The staging host isn&apos;t configured in this environment (STAGING_URL is not set to one).</p>
        )}
      </CardContent>
      <CardFooter className="flex flex-wrap gap-2">
        <Button disabled={isPending} onClick={() => run(() => updateSiteStaging(siteId))}>
          Update
        </Button>
        <ConfirmDialog
          title="Make a new link?"
          description="Every link sent before stops working at once."
          onConfirm={() => run(() => replaceSiteStagingLink(siteId))}
          trigger={
            <Button variant="outline" disabled={isPending}>
              New link
            </Button>
          }
        />
        <ConfirmDialog
          title="Turn off staging?"
          description="The link stops working at once. Turning staging on again makes a new one."
          onConfirm={() => run(() => turnOffSiteStaging(siteId))}
          trigger={
            <Button variant="ghost" disabled={isPending}>
              Turn off
            </Button>
          }
        />
      </CardFooter>
    </Card>
  );
}

function TurnOnForm({ disabled, onSubmit }: { disabled: boolean; onSubmit: (branch: string) => void }) {
  const [branch, setBranch] = useState("staging");
  const error = branchError(branch.trim());

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!error) onSubmit(branch.trim());
      }}
    >
      <CardContent className="space-y-2">
        <Label htmlFor="staging-branch">
          Branch<span className="ml-0.5 text-destructive">*</span>
        </Label>
        <Input
          id="staging-branch"
          value={branch}
          maxLength={SITE_BRANCH_MAX_LENGTH}
          className="font-mono"
          onChange={(e) => setBranch(e.target.value)}
          aria-invalid={!!error}
          disabled={disabled}
        />
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
      </CardContent>
      <CardFooter>
        <Button type="submit" disabled={disabled}>
          {disabled ? "Turning on…" : "Turn on staging"}
        </Button>
      </CardFooter>
    </form>
  );
}
