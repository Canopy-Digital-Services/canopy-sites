"use client";

// UI: see docs/UX_PATTERNS.md for layout and component conventions.
import { useState, useTransition } from "react";
import { confirmFormEmails } from "@/actions/confirm-email";
import { AuthBrandMark } from "@/components/auth-brand-mark";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import type { ConfirmView } from "@/lib/notify-addresses";

export function ConfirmCard({ token, link }: { token: string; link: ConfirmView }) {
  const [confirmed, setConfirmed] = useState(link.state === "confirmed");
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();

  function confirm() {
    setError("");
    startTransition(async () => {
      const result = await confirmFormEmails(token);
      if ("error" in result) setError(result.error);
      else setConfirmed(true);
    });
  }

  const heading = link.state === "invalid" ? "This link no longer works" : confirmed ? "You're all set" : "Get form emails";
  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex justify-center py-2">
          <AuthBrandMark />
        </div>
      </CardHeader>
      <CardContent className="space-y-1 text-center">
        <h1 className="text-xl font-heading font-semibold">{heading}</h1>
        {link.state !== "invalid" ? (
          <p className="text-sm text-muted-foreground">
            {confirmed
              ? `What visitors send through ${link.sender}'s forms will be emailed to ${link.email}.`
              : `${link.sender} wants to email what visitors send through its forms to ${link.email}.`}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
      </CardContent>
      {link.state !== "invalid" && !confirmed ? (
        <CardFooter className="flex justify-center">
          <Button onClick={confirm} disabled={isPending}>
            {isPending ? "Confirming..." : "Get these emails"}
          </Button>
        </CardFooter>
      ) : null}
    </Card>
  );
}
