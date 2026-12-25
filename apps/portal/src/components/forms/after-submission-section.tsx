"use client";

import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Checkbox } from "@/components/ui/checkbox";
import { Trash2 } from "lucide-react";
import { SaveIndicator } from "@/components/forms/save-indicator";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useFormContext, type SaveStatus } from "@/components/forms/form-context";
import { ProblemLabel, problemProps } from "@/components/forms/problem-label";
import { STEP_TITLES } from "@/components/forms/editor-steps";

const MAX_NOTIFY_EMAILS = 5;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type SubmissionSettings = {
  successMessage: string | null;
  redirectUrl: string | null;
  emailNotificationsEnabled: boolean;
  emailIncludeResponses: boolean;
  notifyEmails: string[];
  maxSubmissions: number | null;
  /** When it stops, as its box (`stopType`) writes it; "" for never. */
  stop: string;
};

/** What happens once a form is sent, who hears of it, and when it stops taking more. */
export function SubmissionSettingsCard({
  value: state,
  status,
  ownerEmail,
  stopType,
  messagePlaceholder,
  offers = {},
  unconfirmed = [],
  problems = {},
  onChange,
}: {
  value: SubmissionSettings;
  status: SaveStatus;
  /** The first recipient, when notifications go on with none listed. */
  ownerEmail: string;
  /** Whether it stops at a time, or at the end of a day. */
  stopType: "datetime-local" | "date";
  messagePlaceholder: string;
  /** What this form can't set is false: its message, going to a page instead of showing one, when it stops. */
  offers?: { message?: boolean; redirect?: boolean; limits?: boolean };
  /** The recipients who get nothing until they click the link they were emailed. */
  unconfirmed?: string[];
  /** Why a box can't save yet. */
  problems?: { message?: string; stop?: string; max?: string };
  onChange: (patch: Partial<SubmissionSettings>) => void;
}) {
  const { message: offersMessage = true, redirect: offersRedirect = true, limits: offersLimits = true } = offers;

  // UI-only state
  const [afterSubmissionType, setAfterSubmissionType] = useState<"message" | "redirect">(
    state.redirectUrl ? "redirect" : "message"
  );
  const [newEmailInput, setNewEmailInput] = useState("");
  const [emailInputTouched, setEmailInputTouched] = useState(false);

  // Derived validation for the new email input
  const trimmedNewEmail = newEmailInput.trim().toLowerCase();
  const newEmailError = emailInputTouched && trimmedNewEmail
    ? !EMAIL_REGEX.test(trimmedNewEmail)
      ? "Enter a valid email address"
      : state.notifyEmails.map(e => e.toLowerCase()).includes(trimmedNewEmail)
        ? "This email is already in the list"
        : state.notifyEmails.length >= MAX_NOTIFY_EMAILS
          ? `Maximum ${MAX_NOTIFY_EMAILS} recipients allowed`
          : null
    : null;

  const canAddEmail =
    trimmedNewEmail !== "" &&
    EMAIL_REGEX.test(trimmedNewEmail) &&
    !state.notifyEmails.map(e => e.toLowerCase()).includes(trimmedNewEmail) &&
    state.notifyEmails.length < MAX_NOTIFY_EMAILS;

  // Handle toggle on — auto-populate owner email if list is empty
  const handleToggleNotifications = (checked: boolean) => {
    if (checked && state.notifyEmails.length === 0 && ownerEmail) {
      onChange({ emailNotificationsEnabled: checked, notifyEmails: [ownerEmail] });
    } else {
      onChange({ emailNotificationsEnabled: checked });
    }
  };

  const handleAddEmail = () => {
    if (!canAddEmail) return;
    onChange({ notifyEmails: [...state.notifyEmails, trimmedNewEmail] });
    setNewEmailInput("");
    setEmailInputTouched(false);
  };

  const handleRemoveEmail = (index: number) => {
    onChange({ notifyEmails: state.notifyEmails.filter((_, i) => i !== index) });
  };

  const handleEmailInputKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleAddEmail();
    }
  };

  const handleAfterSubmissionTypeChange = (value: "message" | "redirect") => {
    setAfterSubmissionType(value);
    // Clear the inactive field
    if (value === "message") {
      onChange({ redirectUrl: null });
    } else {
      onChange({ successMessage: null });
    }
  };

  const message = (
    <Textarea
      id="successMessage"
      value={state.successMessage ?? ""}
      onChange={(e) => onChange({ successMessage: e.target.value || null })}
      rows={2}
      className="resize-none"
      placeholder={messagePlaceholder}
      {...problemProps("successMessage", problems.message)}
    />
  );

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between">
          <div>
            <CardTitle>{STEP_TITLES.settings}</CardTitle>
            <CardDescription>Control responses, notifications, and limits</CardDescription>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <SaveIndicator status={status} />
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* After Submission */}
        {offersMessage && (
          <>
            <div className="space-y-3">
              <ProblemLabel htmlFor="successMessage" problem={problems.message}>After submission</ProblemLabel>
              {offersRedirect ? (
              <RadioGroup
                value={afterSubmissionType}
                onValueChange={(v) => handleAfterSubmissionTypeChange(v as "message" | "redirect")}
                className="space-y-3"
              >
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <RadioGroupItem value="message" id="afterSubmission-message" />
                    <Label htmlFor="afterSubmission-message" className="font-normal cursor-pointer">
                      Show a message
                    </Label>
                  </div>
                  {afterSubmissionType === "message" && <div className="ml-6">{message}</div>}
                </div>

                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <RadioGroupItem value="redirect" id="afterSubmission-redirect" />
                    <Label htmlFor="afterSubmission-redirect" className="font-normal cursor-pointer">
                      Redirect to a URL
                    </Label>
                  </div>
                  {afterSubmissionType === "redirect" && (
                    <div className="ml-6">
                      <Input
                        id="redirectUrl"
                        value={state.redirectUrl ?? ""}
                        onChange={(e) => onChange({ redirectUrl: e.target.value || null })}
                        placeholder="https://example.com/thanks"
                      />
                    </div>
                  )}
                </div>
              </RadioGroup>
              ) : (
                message
              )}
            </div>

            <div className="border-t" />
          </>
        )}

        {/* Notifications */}
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <Checkbox
              id="emailNotifications"
              checked={state.emailNotificationsEnabled}
              onCheckedChange={(checked) => handleToggleNotifications(checked === true)}
            />
            <Label htmlFor="emailNotifications" className="cursor-pointer font-normal">
              Email notifications
            </Label>
          </div>

          {state.emailNotificationsEnabled && (
            <div className="space-y-3">
              {/* Email list */}
              {state.notifyEmails.length > 0 && (
                <div className="space-y-2">
                  {state.notifyEmails.map((email, index) => (
                    <div key={index} className="flex items-center gap-2">
                      <span className="text-sm flex-1 truncate">{email}</span>
                      {unconfirmed.includes(email) && (
                        <span className="text-xs text-muted-foreground shrink-0">Not confirmed yet</span>
                      )}
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => handleRemoveEmail(index)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Remove recipient</TooltipContent>
                      </Tooltip>
                    </div>
                  ))}
                </div>
              )}

              {/* Add email input */}
              {state.notifyEmails.length < MAX_NOTIFY_EMAILS && (
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Input
                      value={newEmailInput}
                      onChange={(e) => setNewEmailInput(e.target.value)}
                      onBlur={() => setEmailInputTouched(true)}
                      onKeyDown={handleEmailInputKeyDown}
                      placeholder="recipient@example.com"
                      type="email"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleAddEmail}
                      disabled={!canAddEmail}
                    >
                      Add
                    </Button>
                  </div>
                  {newEmailError && (
                    <p className="text-sm text-destructive">{newEmailError}</p>
                  )}
                </div>
              )}

              {/* Include responses */}
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="emailIncludeResponses"
                    checked={state.emailIncludeResponses}
                    onCheckedChange={(checked) =>
                      onChange({ emailIncludeResponses: checked === true })
                    }
                  />
                  <Label htmlFor="emailIncludeResponses" className="cursor-pointer font-normal">
                    Include responses in the email
                  </Label>
                </div>
                <p className="text-xs text-muted-foreground ml-6">
                  Recipients see every submitted value, and replies go to the
                  submitter when the form collects an email address.
                </p>
              </div>
            </div>
          )}
        </div>

        {offersLimits && (
          <div className="border-t pt-4">
            <div className="space-y-4">
              <div className="space-y-2">
                <ProblemLabel htmlFor="stopAt" problem={problems.stop}>Stop accepting submissions after</ProblemLabel>
                <Input
                  id="stopAt"
                  type={stopType}
                  value={state.stop}
                  onChange={(e) => onChange({ stop: e.target.value })}
                  {...problemProps("stopAt", problems.stop)}
                />
                <p className="text-xs text-muted-foreground">
                  Leave empty to accept submissions indefinitely
                </p>
              </div>

              <div className="space-y-2">
                <ProblemLabel htmlFor="maxSubmissions" problem={problems.max}>Maximum number of submissions</ProblemLabel>
                <Input
                  id="maxSubmissions"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  value={state.maxSubmissions?.toString() ?? ""}
                  onChange={(e) => onChange({ maxSubmissions: e.target.value ? parseInt(e.target.value, 10) : null })}
                  placeholder="Unlimited"
                  {...problemProps("maxSubmissions", problems.max)}
                />
                <p className="text-xs text-muted-foreground">
                  Leave empty for no limit. Spam submissions are not counted.
                </p>
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/** A date as a datetime-local box writes it (YYYY-MM-DDTHH:MM), in the viewer's own time. */
function formatDatetimeLocal(date: Date | null): string {
  if (!date) return "";
  const d = new Date(date);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`;
}

export function AfterSubmissionSection({ ownerEmail }: { ownerEmail: string }) {
  const { state, saveStatus, updateSubmissionSettings } = useFormContext();

  return (
    <SubmissionSettingsCard
      value={{ ...state, stop: formatDatetimeLocal(state.stopAt) }}
      status={saveStatus}
      ownerEmail={ownerEmail}
      stopType="datetime-local"
      messagePlaceholder="Thank you for your submission!"
      onChange={({ stop, ...patch }) =>
        updateSubmissionSettings({ ...patch, ...(stop !== undefined && { stopAt: stop ? new Date(stop) : null }) })
      }
    />
  );
}
