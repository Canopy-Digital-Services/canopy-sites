"use client";

import { useState, useTransition, useRef } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Pencil,
  Check,
  Palette,
} from "lucide-react";
import { SaveIndicator } from "@/components/forms/save-indicator";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { FormProvider, useFormContext } from "@/components/forms/form-context";
import { FormPreview } from "@/components/forms/form-preview";
import { EditorFlow } from "@/components/forms/editor-flow";
import { EditorSplit } from "@/components/forms/editor-split";
import { AppearancePanel } from "@/components/forms/appearance-panel";
import { PublishContent } from "@/components/forms/publish-content";
import { SubmissionsContent } from "@/components/forms/submissions-content";
import { FormTabNav } from "@/components/forms/form-tab-nav";
import { toggleFormPublished } from "@/actions/forms";
import { getPlanErrorCode, PLAN_ERROR_CODES } from "@/lib/errors/plan-errors";
import { toast } from "sonner";
import { useThumbnailCapture } from "@/hooks/use-thumbnail-capture";

type WorkspaceForm = {
  id: string;
  name: string;
  slug: string;
  type: "HOSTED" | "EMBEDDED";
  allowedOrigins: string[];
  notifyEmails: string[];
  emailNotificationsEnabled: boolean;
  emailIncludeResponses: boolean;
  honeypotField: string | null;
  successMessage: string | null;
  redirectUrl: string | null;
  title: string | null;
  description: string | null;
  defaultTheme: unknown;
  stopAt: Date | null;
  maxSubmissions: number | null;
  published: boolean;
  fields: Array<{
    id: string;
    name: string;
    label: string;
    type: string;
    required: boolean;
    order: number;
    helpText: string | null;
    options: unknown;
    validation: unknown;
  }>;
};

type Submission = {
  id: string;
  createdAt: string;
  status: string;
  preview: string;
};

type FormWorkspaceProps = {
  apiUrl: string;
  ownerEmail: string;
  form: WorkspaceForm;
  submissions?: Submission[];
  statusFilter?: string;
  publishDisabledReason?: string;
};

export function FormWorkspace({ apiUrl, ownerEmail, form, submissions = [], statusFilter = "all", publishDisabledReason }: FormWorkspaceProps) {
  const searchParams = useSearchParams();
  const mode = searchParams.get("mode");
  const activeTab =
    mode === "submissions" ? "submissions" :
    mode === "publish" ? "publish" :
    "editor";

  return (
    <FormProvider initialForm={form} autoSaveEnabled={activeTab === "editor" || activeTab === "publish"}>
      <WorkspaceInner
        apiUrl={apiUrl}
        ownerEmail={ownerEmail}
        form={form}
        activeTab={activeTab}
        submissions={submissions}
        statusFilter={statusFilter}
        publishDisabledReason={publishDisabledReason}
      />
    </FormProvider>
  );
}

type WorkspaceInnerProps = {
  apiUrl: string;
  ownerEmail: string;
  form: WorkspaceForm;
  activeTab: string;
  submissions: Submission[];
  statusFilter: string;
  publishDisabledReason?: string;
};

function WorkspaceInner({ apiUrl, ownerEmail, form, activeTab, submissions, statusFilter, publishDisabledReason }: WorkspaceInnerProps) {
  const router = useRouter();
  const { state, saveStatus, updateName, appearanceMode, setAppearanceMode, cancelAppearance, editorStep } = useFormContext();

  const handleTabChange = (tab: string) => {
    const mode = tab === "editor" ? "edit" : tab;
    router.push(`/forms/${form.id}?mode=${mode}`);
  };
  const previewMode: "embed" | "page" = form.type === "HOSTED" ? "page" : "embed";
  const [editingName, setEditingName] = useState(false);
  const [published, setPublished] = useState(form.published);
  const [isPublishing, startPublishTransition] = useTransition();
  const previewContainerRef = useRef<HTMLDivElement>(null);

  const editing = activeTab === "editor";

  useThumbnailCapture({
    formId: form.id,
    saveStatus,
    previewRef: previewContainerRef,
    enabled: editing,
  });

  const handlePublishToggle = () => {
    const next = !published;
    startPublishTransition(async () => {
      try {
        await toggleFormPublished(form.id, next);
        setPublished(next);
        toast.success(next ? "Form published" : "Form unpublished");
      } catch (error) {
        const code = getPlanErrorCode(error);
        if (code === PLAN_ERROR_CODES.MAX_PUBLISHED_FORMS_REACHED) {
          toast.error(
            publishDisabledReason ||
              "You have reached your plan's published-form limit."
          );
        } else if (code === PLAN_ERROR_CODES.PLAN_RESOLUTION_REQUIRED) {
          toast.error(
            "Your plan changed. Choose which forms stay published first."
          );
        } else {
          toast.error("Failed to update publish status");
        }
      }
    });
  };

  return (
    <div className="flex flex-col h-[calc(100vh-3.5rem)]">
      {/* ─── Header ──────────────────────────────────────────────────── */}
      <div className="shrink-0 px-4 md:px-8 pt-4 md:pt-6 pb-0">
        <div className="max-w-5xl mx-auto space-y-3">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            {/* Left: back arrow + form name */}
            <div className="flex items-center gap-3 min-w-0">
              <Tooltip>
                <TooltipTrigger asChild>
                  <Link href="/forms">
                    <Button variant="ghost" size="icon-sm" aria-label="Back to forms">
                      <ArrowLeft className="h-4 w-4" />
                    </Button>
                  </Link>
                </TooltipTrigger>
                <TooltipContent>Back to forms</TooltipContent>
              </Tooltip>

              <div className="min-w-0">
                {editingName ? (
                  <div className="flex items-center gap-2">
                    <Input
                      autoFocus
                      value={state.name}
                      onChange={(e) => updateName(e.target.value)}
                      onBlur={() => setEditingName(false)}
                      onKeyDown={(e) => { if (e.key === "Enter") setEditingName(false); }}
                      className="text-3xl font-heading font-semibold tracking-tight h-auto"
                      placeholder="Form name"
                    />
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => setEditingName(false)}
                      aria-label="Confirm name"
                    >
                      <Check className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ) : (
                  <h1 className="text-3xl font-heading font-semibold tracking-tight flex items-center gap-2 truncate">
                    {state.name || form.name}
                    {editing && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button variant="ghost" size="icon-sm" onClick={() => setEditingName(true)} aria-label="Rename form">
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Rename form</TooltipContent>
                      </Tooltip>
                    )}
                  </h1>
                )}
              </div>
            </div>

            {/* Right: contextual actions */}
            <div className="flex items-center gap-2 shrink-0">
              {editing && <SaveIndicator status={saveStatus} />}
            </div>
          </div>

          {/* Tab navigation */}
          <FormTabNav
            formId={form.id}
            activeTab={activeTab}
            onTabChange={handleTabChange}
          />
        </div>
      </div>

      {/* ─── Body ────────────────────────────────────────────────────── */}
      {activeTab === "submissions" ? (
        <div className="flex-1 overflow-y-auto px-4 md:px-8 py-6">
          <SubmissionsContent
            formId={form.id}
            submissions={submissions}
            statusFilter={statusFilter}
          />
        </div>
      ) : activeTab === "publish" ? (
        <div className="flex-1 overflow-y-auto px-4 md:px-8 py-6">
          <div className="max-w-5xl mx-auto">
            <PublishContent
              apiUrl={apiUrl}
              form={form}
              published={published}
              isPublishing={isPublishing}
              onPublishToggle={handlePublishToggle}
              publishDisabledReason={state.fields.length === 0 ? "Add a field first." : publishDisabledReason}
            />
          </div>
        </div>
      ) : (
        /* Editor tab: one section card at a time (progressive disclosure), or
           the appearance panel in its place. The flow stays mounted under the
           panel so Done returns to the same step. */
        <EditorSplit
          resetKey={`${editorStep}:${appearanceMode}`}
          preview={
            <>
              <div className="shrink-0 flex items-center px-2 py-1 border-b bg-muted/30">
                <AppearanceToggle />
              </div>
              <div ref={previewContainerRef} className="flex-1 overflow-y-auto flex flex-col">
                <FormPreview live mode={previewMode} />
              </div>
            </>
          }
          drawer={<FormPreview live mode={previewMode} />}
        >
          {!appearanceMode && (
            <div className="lg:hidden mb-4">
              <AppearanceToggle />
            </div>
          )}
          <div hidden={appearanceMode}>
            <EditorFlow formId={form.id} ownerEmail={ownerEmail} />
          </div>
          {appearanceMode && (
            <div className="space-y-4 editor-swoop-in">
              <AppearancePanel />
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={cancelAppearance}>
                  Cancel
                </Button>
                <Button onClick={() => setAppearanceMode(false)}>Done</Button>
              </div>
            </div>
          )}
        </EditorSplit>
      )}
    </div>
  );
}

/** Enters appearance mode, and leaves it again while pressed. */
function AppearanceToggle() {
  const { appearanceMode, setAppearanceMode } = useFormContext();
  return (
    <Button
      variant={appearanceMode ? "secondary" : "ghost"}
      size="sm"
      aria-pressed={appearanceMode}
      onClick={() => setAppearanceMode(!appearanceMode)}
    >
      <Palette className="h-4 w-4" />
      Change appearance
    </Button>
  );
}
