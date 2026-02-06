import { useMemo, useState, type FormEvent, type ReactElement } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { AlertCircle, CheckCircle2, LoaderCircle, QrCode, TriangleAlert } from "lucide-react";
import { useAuth } from "@/app/auth-context";
import { isApiRequestError } from "@/lib/api-error";
import type { AssetType, IssueCreateResponse, ScanContextResponse } from "@/lib/api-types";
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
import { Textarea } from "@/components/ui/textarea";

interface ScanTarget {
  assetType: AssetType;
  assetId: string;
}

type IssuePriority = "low" | "medium" | "high";

export function ScanPage(): ReactElement {
  const { apiFetch } = useAuth();

  const [assetType, setAssetType] = useState<AssetType>("machine");
  const [assetId, setAssetId] = useState("M-100");
  const [submittedTarget, setSubmittedTarget] = useState<ScanTarget>({
    assetType: "machine",
    assetId: "M-100"
  });

  const [category, setCategory] = useState("safety");
  const [priority, setPriority] = useState<IssuePriority>("high");
  const [title, setTitle] = useState("Guard appears loose");
  const [description, setDescription] = useState("Observed movement near left guard during startup checks.");

  const scanQuery = useQuery({
    queryKey: ["scan-context", submittedTarget],
    queryFn: () => apiFetch<ScanContextResponse>(`/scan/${submittedTarget.assetType}/${submittedTarget.assetId}`),
    staleTime: 30_000
  });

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

  const machineId = scanQuery.data?.asset.id ?? "";

  const scanErrorMessage = useMemo(() => {
    if (!scanQuery.error) {
      return null;
    }

    if (isApiRequestError(scanQuery.error)) {
      return `${scanQuery.error.code}: ${scanQuery.error.message}`;
    }

    return "Unexpected error while resolving scan context.";
  }, [scanQuery.error]);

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

  return (
    <div className="space-y-6">
      <section className="ui-surface px-5 py-5 md:px-6">
        <p className="ui-kicker">Operator Workflow</p>
        <h1 className="ui-page-title mt-2">Scan & Execute</h1>
        <p className="ui-subtitle mt-2 max-w-2xl">
          Resolve machine context, open the current instruction, and report issues without leaving the station flow.
        </p>
      </section>

      <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
        <div className="space-y-6">
          <Card className="ui-surface-strong">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-zinc-950">
                <QrCode className="h-5 w-5" />
                Scan Context
              </CardTitle>
              <CardDescription>Resolve machine context in under 2 seconds for operator workflows.</CardDescription>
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
                  <Label htmlFor="asset-id">Asset ID</Label>
                  <Input
                    id="asset-id"
                    value={assetId}
                    onChange={(event) => setAssetId(event.target.value)}
                    placeholder="M-100"
                    required
                  />
                </div>
                <div className="self-end">
                  <Button type="submit" className="w-full md:w-auto">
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
              <CardContent className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  {scanQuery.data.quickActions.map((quickAction) => (
                    <Badge key={quickAction} variant="secondary" className="rounded-full border border-zinc-300 bg-zinc-100 px-3 py-1 text-xs text-zinc-700">
                      {quickAction}
                    </Badge>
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
