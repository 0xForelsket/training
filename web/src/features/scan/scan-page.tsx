import { useMemo, useState, type FormEvent, type ReactElement } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import dayjs from "dayjs";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardList,
  LoaderCircle,
  QrCode,
  RefreshCw,
  ScanLine,
  TriangleAlert
} from "lucide-react";
import { useAuth } from "@/app/auth-context";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { isApiRequestError } from "@/lib/api-error";
import type {
  AssetType,
  FormListResponse,
  FormSubmissionResponse,
  FormTemplateField,
  IssueCreateResponse,
  IssueListResponse,
  ScanContextResponse
} from "@/lib/api-types";

interface ScanTarget {
  assetType: AssetType;
  assetId: string;
}

type IssuePriority = "low" | "medium" | "high";
type IssueStatusFilter = "all" | "open" | "in_progress" | "resolved" | "closed";

function getQuickActionLabel(action: string): string {
  if (action === "report_issue") {
    return "Report Issue";
  }

  if (action === "start_checklist") {
    return "Start Checklist";
  }

  return action;
}

function getDefaultFieldValues(fields: FormTemplateField[]): Record<string, string> {
  const defaults: Record<string, string> = {};
  for (const field of fields) {
    defaults[field.key] = field.type === "boolean" ? "false" : "";
  }
  return defaults;
}

export function ScanPage(): ReactElement {
  const { apiFetch } = useAuth();
  const queryClient = useQueryClient();

  const [assetType, setAssetType] = useState<AssetType>("machine");
  const [assetId, setAssetId] = useState("M-100");
  const [submittedTarget, setSubmittedTarget] = useState<ScanTarget>({
    assetType: "machine",
    assetId: "M-100"
  });

  const [activeTab, setActiveTab] = useState("instructions");
  const [issueStatusFilter, setIssueStatusFilter] = useState<IssueStatusFilter>("all");

  const [category, setCategory] = useState("safety");
  const [priority, setPriority] = useState<IssuePriority>("high");
  const [title, setTitle] = useState("Guard appears loose");
  const [description, setDescription] = useState("Observed movement near left guard during startup checks.");

  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [formValuesByTemplate, setFormValuesByTemplate] = useState<Record<string, Record<string, string>>>({});

  const scanQuery = useQuery({
    queryKey: ["scan-context", submittedTarget],
    queryFn: () => apiFetch<ScanContextResponse>(`/scan/${submittedTarget.assetType}/${submittedTarget.assetId}`),
    staleTime: 30_000
  });

  const machineId = scanQuery.data?.asset.id ?? "";

  const issuesQuery = useQuery({
    queryKey: ["machine-issues", machineId, issueStatusFilter],
    enabled: machineId.length > 0,
    queryFn: () => {
      const params = new URLSearchParams({ machineId, limit: "25" });
      if (issueStatusFilter !== "all") {
        params.set("status", issueStatusFilter);
      }

      return apiFetch<IssueListResponse>(`/issues?${params.toString()}`);
    }
  });

  const formsQuery = useQuery({
    queryKey: ["machine-forms", machineId],
    enabled: machineId.length > 0,
    queryFn: () => {
      const params = new URLSearchParams({
        machineId,
        status: "active",
        limit: "20"
      });
      return apiFetch<FormListResponse>(`/forms?${params.toString()}`);
    }
  });

  const templateItems = useMemo(() => formsQuery.data?.items ?? [], [formsQuery.data?.items]);

  const effectiveSelectedTemplateId = useMemo(() => {
    if (templateItems.length === 0) {
      return "";
    }

    const hasSelected = templateItems.some((item) => item.templateId === selectedTemplateId);
    return hasSelected ? selectedTemplateId : templateItems[0].templateId;
  }, [selectedTemplateId, templateItems]);

  const selectedTemplate = useMemo(
    () => templateItems.find((item) => item.templateId === effectiveSelectedTemplateId) ?? null,
    [effectiveSelectedTemplateId, templateItems]
  );

  const currentFormValues = useMemo(() => {
    if (!selectedTemplate) {
      return {};
    }

    return formValuesByTemplate[selectedTemplate.templateId] ?? getDefaultFieldValues(selectedTemplate.fields);
  }, [formValuesByTemplate, selectedTemplate]);

  const issueMutation = useMutation({
    mutationFn: (payload: {
      machineId: string;
      category: string;
      priority: IssuePriority;
      title: string;
      description: string;
    }) =>
      apiFetch<IssueCreateResponse>("/issues", {
        method: "POST",
        body: payload
      }),
    onSuccess: (data) => {
      toast.success(`Issue ${data.issueId} created`, {
        description: data.notificationQueued
          ? `Notification queued via ${data.notificationDriver ?? "queue"}`
          : "Issue created, but notification queue did not confirm enqueue."
      });
      setTitle("");
      setDescription("");
      setActiveTab("issues");
      void queryClient.invalidateQueries({ queryKey: ["machine-issues", machineId] });
    },
    onError: (error) => {
      if (isApiRequestError(error)) {
        toast.error(`Issue creation failed: ${error.code}`, {
          description: error.message
        });
        return;
      }

      toast.error("Issue creation failed", {
        description: "Unexpected error occurred while creating issue."
      });
    }
  });

  const checklistMutation = useMutation({
    mutationFn: (payload: {
      templateId: string;
      machineId: string;
      values: Array<{ key: string; value: string | number | boolean }>;
    }) =>
      apiFetch<FormSubmissionResponse>(`/forms/${payload.templateId}/submissions`, {
        method: "POST",
        body: {
          machineId: payload.machineId,
          values: payload.values
        }
      }),
    onSuccess: (data) => {
      toast.success(`Checklist submitted`, {
        description: `Submission ${data.submissionId} stored with ${data.valuesStored} value(s).`
      });
      void queryClient.invalidateQueries({ queryKey: ["machine-forms", machineId] });
    },
    onError: (error) => {
      if (isApiRequestError(error)) {
        toast.error(`Checklist submission failed: ${error.code}`, {
          description: error.message
        });
        return;
      }

      toast.error("Checklist submission failed", {
        description: "Unexpected error occurred while saving checklist data."
      });
    }
  });

  const scanErrorMessage = useMemo(() => {
    if (!scanQuery.error) {
      return null;
    }

    if (isApiRequestError(scanQuery.error)) {
      return `${scanQuery.error.code}: ${scanQuery.error.message}`;
    }

    return "Unexpected error while resolving scan context.";
  }, [scanQuery.error]);

  const issuesErrorMessage = useMemo(() => {
    if (!issuesQuery.error) {
      return null;
    }

    if (isApiRequestError(issuesQuery.error)) {
      return `${issuesQuery.error.code}: ${issuesQuery.error.message}`;
    }

    return "Unexpected error while loading issues.";
  }, [issuesQuery.error]);

  const formsErrorMessage = useMemo(() => {
    if (!formsQuery.error) {
      return null;
    }

    if (isApiRequestError(formsQuery.error)) {
      return `${formsQuery.error.code}: ${formsQuery.error.message}`;
    }

    return "Unexpected error while loading checklists.";
  }, [formsQuery.error]);

  function handleScanSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const normalizedId = assetId.trim();
    if (!normalizedId) {
      return;
    }

    setSubmittedTarget({
      assetType,
      assetId: normalizedId
    });
  }

  async function handleIssueSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!machineId) {
      return;
    }

    await issueMutation.mutateAsync({
      machineId,
      category,
      priority,
      title,
      description
    });
  }

  function handleQuickAction(action: string): void {
    if (action === "report_issue") {
      setActiveTab("issues");
      return;
    }

    if (action === "start_checklist") {
      setActiveTab("forms");
    }
  }

  function handleFormValueChange(fieldKey: string, value: string): void {
    if (!selectedTemplate) {
      return;
    }

    setFormValuesByTemplate((previous) => ({
      ...previous,
      [selectedTemplate.templateId]: {
        ...currentFormValues,
        [fieldKey]: value
      }
    }));
  }

  async function handleChecklistSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();

    if (!selectedTemplate || !machineId) {
      return;
    }

    const values: Array<{ key: string; value: string | number | boolean }> = [];
    for (const field of selectedTemplate.fields) {
      const rawValue = currentFormValues[field.key] ?? "";

      if (field.type === "boolean") {
        values.push({
          key: field.key,
          value: rawValue === "true"
        });
        continue;
      }

      if (rawValue.trim().length === 0) {
        if (field.required) {
          toast.error(`Missing required field`, {
            description: `${field.label} is required before submitting.`
          });
          return;
        }
        continue;
      }

      if (field.type === "number") {
        const numericValue = Number(rawValue);
        if (!Number.isFinite(numericValue)) {
          toast.error("Invalid numeric value", {
            description: `${field.label} must be a valid number.`
          });
          return;
        }

        values.push({
          key: field.key,
          value: numericValue
        });
        continue;
      }

      values.push({
        key: field.key,
        value: rawValue.trim()
      });
    }

    await checklistMutation.mutateAsync({
      templateId: selectedTemplate.templateId,
      machineId,
      values
    });

    setFormValuesByTemplate((previous) => ({
      ...previous,
      [selectedTemplate.templateId]: getDefaultFieldValues(selectedTemplate.fields)
    }));
  }

  function renderChecklistField(field: FormTemplateField): ReactElement {
    const value = currentFormValues[field.key] ?? (field.type === "boolean" ? "false" : "");

    if (field.type === "text") {
      return (
        <Input
          id={`field-${field.key}`}
          value={value}
          onChange={(event) => handleFormValueChange(field.key, event.target.value)}
          placeholder={field.required ? "Required" : "Optional"}
          required={field.required}
        />
      );
    }

    if (field.type === "number") {
      return (
        <Input
          id={`field-${field.key}`}
          type="number"
          step="any"
          value={value}
          onChange={(event) => handleFormValueChange(field.key, event.target.value)}
          placeholder={field.required ? "Required number" : "Optional number"}
          required={field.required}
        />
      );
    }

    if (field.type === "boolean") {
      return (
        <Select value={value} onValueChange={(nextValue) => handleFormValueChange(field.key, nextValue)}>
          <SelectTrigger id={`field-${field.key}`} className="w-full bg-white">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="true">Yes</SelectItem>
            <SelectItem value="false">No</SelectItem>
          </SelectContent>
        </Select>
      );
    }

    return (
      <Select
        value={value.length > 0 ? value : undefined}
        onValueChange={(nextValue) => handleFormValueChange(field.key, nextValue)}
      >
        <SelectTrigger id={`field-${field.key}`} className="w-full bg-white">
          <SelectValue placeholder={field.required ? "Select option" : "Optional"} />
        </SelectTrigger>
        <SelectContent>
          {field.options.map((option) => (
            <SelectItem key={option} value={option}>
              {option}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }

  return (
    <div className="space-y-6">
      <section className="ui-surface px-5 py-5 md:px-6">
        <p className="ui-kicker">Operator Workflow</p>
        <h1 className="ui-page-title mt-2">Scan & Execute</h1>
        <p className="ui-subtitle mt-2 max-w-2xl">
          Resolve machine context, open the current instruction, complete checklists, and report issues without leaving the station flow.
        </p>
      </section>

      <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
        <div className="space-y-6">
          <Card className="ui-surface-strong">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-zinc-950">
                <ScanLine className="h-5 w-5" />
                Scan Asset
              </CardTitle>
              <CardDescription>
                Camera scanning is not enabled yet in this build. Use manual asset lookup below.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form className="grid gap-3 md:grid-cols-[180px_1fr_auto]" onSubmit={handleScanSubmit}>
                <div className="space-y-2">
                  <Label htmlFor="asset-type">Asset Type</Label>
                  <Select value={assetType} onValueChange={(value) => setAssetType(value as AssetType)}>
                    <SelectTrigger id="asset-type" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="machine">machine</SelectItem>
                      <SelectItem value="workstation">workstation</SelectItem>
                      <SelectItem value="line">line</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="asset-id">Manual Asset Lookup</Label>
                  <Input
                    id="asset-id"
                    value={assetId}
                    onChange={(event) => setAssetId(event.target.value)}
                    placeholder="M-100"
                    required
                  />
                </div>
                <div className="self-end">
                  <Button type="submit" className="w-full gap-2 md:w-auto">
                    <QrCode className="h-4 w-4" />
                    Resolve
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          {scanQuery.isFetching ? (
            <Card className="ui-surface">
              <CardContent className="flex items-center gap-3 py-10 text-zinc-700">
                <LoaderCircle className="h-5 w-5 animate-spin" />
                Fetching context...
              </CardContent>
            </Card>
          ) : null}

          {scanErrorMessage ? (
            <Alert variant="destructive" className="border-red-300 bg-red-50 text-red-900">
              <TriangleAlert />
              <AlertTitle>Scan failed</AlertTitle>
              <AlertDescription>{scanErrorMessage}</AlertDescription>
            </Alert>
          ) : null}

          {scanQuery.data ? (
            <Card className="ui-surface-strong">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <CardTitle className="text-zinc-950">{scanQuery.data.asset.name}</CardTitle>
                    <CardDescription>
                      {scanQuery.data.asset.type}:{scanQuery.data.asset.id} · {scanQuery.data.asset.line}
                    </CardDescription>
                  </div>
                  <Badge className="rounded-full px-3 py-1 font-mono text-xs">{scanQuery.data.asset.id}</Badge>
                </div>
              </CardHeader>
              <CardContent>
                <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
                  <TabsList className="grid h-auto w-full grid-cols-3 rounded-xl border border-zinc-900/10 bg-zinc-100 p-1">
                    <TabsTrigger value="instructions" className="py-2 text-xs md:text-sm">
                      Instructions
                    </TabsTrigger>
                    <TabsTrigger value="issues" className="py-2 text-xs md:text-sm">
                      Issues
                    </TabsTrigger>
                    <TabsTrigger value="forms" className="py-2 text-xs md:text-sm">
                      Forms
                    </TabsTrigger>
                  </TabsList>

                  <TabsContent value="instructions" className="space-y-4">
                    <div className="flex flex-wrap gap-2">
                      {scanQuery.data.quickActions.map((quickAction) => (
                        <Button
                          key={quickAction}
                          type="button"
                          size="sm"
                          variant="outline"
                          className="rounded-full bg-zinc-50"
                          onClick={() => handleQuickAction(quickAction)}
                        >
                          {getQuickActionLabel(quickAction)}
                        </Button>
                      ))}
                    </div>

                    <Separator />

                    {scanQuery.data.instructions.length === 0 ? (
                      <Alert className="border-amber-300 bg-amber-50 text-amber-900">
                        <AlertCircle />
                        <AlertTitle>No active instruction</AlertTitle>
                        <AlertDescription>Report an issue directly from this context.</AlertDescription>
                      </Alert>
                    ) : (
                      <div className="space-y-3">
                        {scanQuery.data.instructions.map((instruction) => (
                          <div
                            key={instruction.instructionId}
                            className="rounded-2xl border border-zinc-900/12 bg-zinc-50/90 p-4"
                          >
                            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                              <div>
                                <p className="text-base font-semibold text-zinc-900">{instruction.title}</p>
                                <p className="text-xs text-zinc-600">
                                  Version {instruction.version} · Status {instruction.status}
                                </p>
                              </div>
                              <div className="flex items-center gap-2">
                                <Button asChild variant="outline" size="sm">
                                  <Link to={`/audit?entityType=work_instruction&entityId=${instruction.instructionId}`}>Audit</Link>
                                </Button>
                                <Button asChild size="sm">
                                  <Link to={`/instructions/${instruction.instructionId}`}>Open Instruction</Link>
                                </Button>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </TabsContent>

                  <TabsContent value="issues" className="space-y-4">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-center gap-2">
                        <Label htmlFor="issue-status-filter" className="text-xs text-zinc-600">
                          Status
                        </Label>
                        <Select value={issueStatusFilter} onValueChange={(value) => setIssueStatusFilter(value as IssueStatusFilter)}>
                          <SelectTrigger id="issue-status-filter" className="w-[170px] bg-white">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">all</SelectItem>
                            <SelectItem value="open">open</SelectItem>
                            <SelectItem value="in_progress">in_progress</SelectItem>
                            <SelectItem value="resolved">resolved</SelectItem>
                            <SelectItem value="closed">closed</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="gap-2"
                        onClick={() => void issuesQuery.refetch()}
                      >
                        <RefreshCw className="h-4 w-4" />
                        Refresh
                      </Button>
                    </div>

                    {issuesQuery.isFetching ? (
                      <div className="flex items-center gap-2 rounded-xl border border-zinc-900/12 bg-zinc-50 px-3 py-4 text-sm text-zinc-600">
                        <LoaderCircle className="h-4 w-4 animate-spin" />
                        Loading issues...
                      </div>
                    ) : null}

                    {issuesErrorMessage ? (
                      <Alert variant="destructive" className="border-red-300 bg-red-50 text-red-900">
                        <TriangleAlert />
                        <AlertTitle>Issue list failed</AlertTitle>
                        <AlertDescription>{issuesErrorMessage}</AlertDescription>
                      </Alert>
                    ) : null}

                    {issuesQuery.data?.items.length ? (
                      <div className="space-y-3">
                        {issuesQuery.data.items.map((issue) => (
                          <div key={issue.issueId} className="rounded-2xl border border-zinc-900/12 bg-zinc-50/90 p-4">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-sm font-semibold text-zinc-900">{issue.title}</p>
                              <div className="flex items-center gap-2">
                                <Badge variant="outline" className="rounded-full font-mono text-[10px]">
                                  {issue.status}
                                </Badge>
                                <Badge className="rounded-full font-mono text-[10px]">{issue.priority}</Badge>
                              </div>
                            </div>
                            <p className="mt-2 text-xs text-zinc-700">{issue.description}</p>
                            <p className="mt-3 text-[11px] text-zinc-500">
                              {dayjs(issue.createdAt).format("YYYY-MM-DD HH:mm:ss")} · {issue.category} · {issue.reporter.displayName}
                            </p>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="rounded-xl border border-dashed border-zinc-900/18 bg-zinc-50 px-4 py-6 text-sm text-zinc-600">
                        No issues found for this machine and filter.
                      </div>
                    )}
                  </TabsContent>

                  <TabsContent value="forms" className="space-y-4">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-center gap-2 text-sm text-zinc-700">
                        <ClipboardList className="h-4 w-4" />
                        Checklist Templates
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="gap-2"
                        onClick={() => void formsQuery.refetch()}
                      >
                        <RefreshCw className="h-4 w-4" />
                        Refresh
                      </Button>
                    </div>

                    {formsQuery.isFetching ? (
                      <div className="flex items-center gap-2 rounded-xl border border-zinc-900/12 bg-zinc-50 px-3 py-4 text-sm text-zinc-600">
                        <LoaderCircle className="h-4 w-4 animate-spin" />
                        Loading checklist templates...
                      </div>
                    ) : null}

                    {formsErrorMessage ? (
                      <Alert variant="destructive" className="border-red-300 bg-red-50 text-red-900">
                        <TriangleAlert />
                        <AlertTitle>Checklist load failed</AlertTitle>
                        <AlertDescription>{formsErrorMessage}</AlertDescription>
                      </Alert>
                    ) : null}

                    {formsQuery.data?.items.length ? (
                      <div className="space-y-4">
                        <div className="space-y-2">
                          <Label htmlFor="template-selector">Template</Label>
                          <Select value={effectiveSelectedTemplateId} onValueChange={setSelectedTemplateId}>
                            <SelectTrigger id="template-selector" className="w-full bg-white">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {formsQuery.data.items.map((template) => (
                                <SelectItem key={template.templateId} value={template.templateId}>
                                  {template.title}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>

                        {selectedTemplate ? (
                          <form className="space-y-4 rounded-2xl border border-zinc-900/12 bg-zinc-50/80 p-4" onSubmit={handleChecklistSubmit}>
                            <div>
                              <p className="text-sm font-semibold text-zinc-900">{selectedTemplate.title}</p>
                              {selectedTemplate.description ? (
                                <p className="mt-1 text-xs text-zinc-600">{selectedTemplate.description}</p>
                              ) : null}
                              {selectedTemplate.latestSubmission ? (
                                <p className="mt-2 text-[11px] text-zinc-500">
                                  Last submitted {dayjs(selectedTemplate.latestSubmission.createdAt).format("YYYY-MM-DD HH:mm:ss")} by{" "}
                                  {selectedTemplate.latestSubmission.submittedBy.displayName}
                                </p>
                              ) : null}
                            </div>

                            <Separator />

                            <div className="grid gap-4 md:grid-cols-2">
                              {selectedTemplate.fields.map((field) => (
                                <div key={field.fieldId} className="space-y-2">
                                  <Label htmlFor={`field-${field.key}`}>
                                    {field.label}
                                    {field.required ? " *" : ""}
                                  </Label>
                                  {renderChecklistField(field)}
                                </div>
                              ))}
                            </div>

                            <Button type="submit" className="w-full" disabled={checklistMutation.isPending}>
                              {checklistMutation.isPending ? "Submitting checklist..." : "Submit Checklist"}
                            </Button>
                          </form>
                        ) : null}
                      </div>
                    ) : (
                      <div className="rounded-xl border border-dashed border-zinc-900/18 bg-zinc-50 px-4 py-6 text-sm text-zinc-600">
                        No active checklist templates are configured for this machine.
                      </div>
                    )}
                  </TabsContent>
                </Tabs>
              </CardContent>
            </Card>
          ) : null}
        </div>

        <Card className="ui-surface-strong h-fit">
          <CardHeader>
            <CardTitle className="text-zinc-950">Report Issue</CardTitle>
            <CardDescription>Create issue directly from resolved scan context.</CardDescription>
          </CardHeader>
          <CardContent>
            <form className="space-y-4" onSubmit={handleIssueSubmit}>
              <div className="space-y-2">
                <Label>Machine</Label>
                <Input value={machineId || "Resolve a scan first"} disabled />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="issue-category">Category</Label>
                  <Input
                    id="issue-category"
                    value={category}
                    onChange={(event) => setCategory(event.target.value)}
                    placeholder="safety"
                    required
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="issue-priority">Priority</Label>
                  <Select value={priority} onValueChange={(value) => setPriority(value as IssuePriority)}>
                    <SelectTrigger id="issue-priority" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="low">low</SelectItem>
                      <SelectItem value="medium">medium</SelectItem>
                      <SelectItem value="high">high</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="issue-title">Title</Label>
                <Input
                  id="issue-title"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="Loose guard"
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="issue-description">Description</Label>
                <Textarea
                  id="issue-description"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  rows={4}
                  placeholder="Describe observed condition"
                  required
                />
              </div>

              <Button type="submit" className="w-full" disabled={!machineId || issueMutation.isPending}>
                {issueMutation.isPending ? "Creating issue..." : "Create Issue"}
              </Button>
            </form>
          </CardContent>
          <CardFooter>
            {issueMutation.data ? (
              <div className="flex items-center gap-2 text-sm text-emerald-700">
                <CheckCircle2 className="h-4 w-4" />
                Issue {issueMutation.data.issueId} created ({issueMutation.data.status})
              </div>
            ) : (
              <p className="text-xs text-zinc-600">Issue form activates once scan context is resolved.</p>
            )}
          </CardFooter>
        </Card>
      </div>
    </div>
  );
}
