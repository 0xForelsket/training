import { useMemo, useState, type ReactElement } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import dayjs from "dayjs";
import { CalendarRange, Clock3, GripVertical, RefreshCw, TriangleAlert } from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { useAuth } from "@/app/auth-context";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { isApiRequestError } from "@/lib/api-error";
import type {
  MesChangeoverRunCreateResponse,
  MesChangeoverRunListResponse,
  MesChangeoverRunUpdateResponse,
  MesChangeoverStandardCreateResponse,
  MesChangeoverStandardListResponse,
  MesChangeoverStandardUpdateResponse,
  MesDispatchBoardResponse
} from "@/lib/api-types";
import { hasSessionPermission } from "@/lib/permissions";

const SLOT_MINUTES = 30;
const HORIZON_HOURS = 12;

function getLineScopes(scopes: Array<{ scopeType: string; scopeValue: string }> | undefined): string[] {
  if (!scopes) {
    return [];
  }
  const lines = scopes.filter((scope) => scope.scopeType === "line").map((scope) => scope.scopeValue);
  return Array.from(new Set(lines));
}

function floorToSlotAnchor(value: dayjs.Dayjs): dayjs.Dayjs {
  const minute = value.minute();
  const flooredMinute = minute - (minute % SLOT_MINUTES);
  return value.minute(flooredMinute).second(0).millisecond(0);
}

function toDatetimeLocal(value: string | null | undefined): string {
  if (!value) {
    return "";
  }
  return dayjs(value).format("YYYY-MM-DDTHH:mm");
}

function runStatusBadgeClass(status: string): string {
  if (status === "planned") {
    return "border-zinc-300 bg-zinc-100 text-zinc-700";
  }
  if (status === "in_progress") {
    return "border-blue-300 bg-blue-50 text-blue-700";
  }
  if (status === "completed") {
    return "border-emerald-300 bg-emerald-50 text-emerald-700";
  }
  return "border-red-300 bg-red-50 text-red-700";
}

export function MesPlannerPage(): ReactElement {
  const { apiFetch, session } = useAuth();
  const queryClient = useQueryClient();

  const canPlan = useMemo(() => hasSessionPermission(session, "mes:plan"), [session]);
  const canExecute = useMemo(() => hasSessionPermission(session, "mes:execute"), [session]);

  const lineOptions = useMemo(() => getLineScopes(session?.user.scopes), [session?.user.scopes]);
  const [selectedLineState, setSelectedLineState] = useState("");
  const selectedLine = selectedLineState || lineOptions[0] || "";

  const [timelineAnchorIso, setTimelineAnchorIso] = useState(() =>
    floorToSlotAnchor(dayjs()).toISOString()
  );
  const timelineAnchor = dayjs(timelineAnchorIso);

  const [draggedWorkOrderId, setDraggedWorkOrderId] = useState<string | null>(null);

  const [standardName, setStandardName] = useState("");
  const [standardMachineId, setStandardMachineId] = useState("");
  const [standardExpectedMinutes, setStandardExpectedMinutes] = useState("30");
  const [standardDescription, setStandardDescription] = useState("");
  const [standardSteps, setStandardSteps] = useState("");

  const [planRunStandardId, setPlanRunStandardId] = useState("");
  const [planRunWorkOrderId, setPlanRunWorkOrderId] = useState("");
  const [planRunMachineId, setPlanRunMachineId] = useState("");
  const [planRunExpectedMinutes, setPlanRunExpectedMinutes] = useState("");
  const [planRunStartAt, setPlanRunStartAt] = useState("");
  const [planRunNote, setPlanRunNote] = useState("");

  const [runNoteDrafts, setRunNoteDrafts] = useState<Record<string, string>>({});

  const dispatchQuery = useQuery({
    queryKey: ["mes-planner-dispatch", selectedLine],
    enabled: selectedLine.length > 0,
    queryFn: () =>
      apiFetch<MesDispatchBoardResponse>(
        `/mes/dispatch/board?${new URLSearchParams({
          line: selectedLine,
          includeCompleted: "true",
          limit: "150"
        }).toString()}`
      )
  });

  const standardsQuery = useQuery({
    queryKey: ["mes-changeover-standards", selectedLine],
    enabled: selectedLine.length > 0,
    queryFn: () =>
      apiFetch<MesChangeoverStandardListResponse>(
        `/mes/changeover-standards?${new URLSearchParams({
          line: selectedLine,
          limit: "100"
        }).toString()}`
      )
  });

  const runsQuery = useQuery({
    queryKey: ["mes-changeover-runs", selectedLine],
    enabled: selectedLine.length > 0,
    queryFn: () =>
      apiFetch<MesChangeoverRunListResponse>(
        `/mes/changeover-runs?${new URLSearchParams({
          line: selectedLine,
          limit: "100"
        }).toString()}`
      )
  });

  const scheduleMutation = useMutation({
    mutationFn: (payload: {
      workOrderId: string;
      machineId: string | null;
      scheduledStartAt: string;
      plannedDurationMinutes: number | null;
      dueAt: string | null;
      priority: number;
      schedulerNote: string | null;
    }) =>
      apiFetch(`/mes/dispatch/work-orders/${payload.workOrderId}/schedule`, {
        method: "PATCH",
        body: {
          machineId: payload.machineId,
          scheduledStartAt: new Date(payload.scheduledStartAt).toISOString(),
          plannedDurationMinutes: payload.plannedDurationMinutes,
          dueAt: payload.dueAt,
          priority: payload.priority,
          schedulerNote: payload.schedulerNote
        }
      }),
    onSuccess: () => {
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: ["mes-planner-dispatch", selectedLine] }),
        queryClient.invalidateQueries({ queryKey: ["mes-changeover-runs", selectedLine] })
      ]);
      toast.success("Schedule updated from planner grid.");
    },
    onError: (error) => {
      if (isApiRequestError(error)) {
        toast.error("Planner schedule update failed", { description: error.message });
        return;
      }
      toast.error("Planner schedule update failed", { description: "Unexpected scheduling error." });
    }
  });

  const createStandardMutation = useMutation({
    mutationFn: () => {
      const parsedExpected = Number.parseInt(standardExpectedMinutes, 10);
      const expectedMinutes = Number.isFinite(parsedExpected) ? Math.max(1, parsedExpected) : 30;
      const parsedSteps = standardSteps
        .split("\n")
        .map((step) => step.trim())
        .filter((step) => step.length > 0);

      return apiFetch<MesChangeoverStandardCreateResponse>("/mes/changeover-standards", {
        method: "POST",
        body: {
          line: selectedLine,
          machineId: standardMachineId.trim() || undefined,
          name: standardName.trim(),
          description: standardDescription.trim() || undefined,
          expectedMinutes,
          steps: parsedSteps.length > 0 ? parsedSteps : undefined
        }
      });
    },
    onSuccess: (created) => {
      toast.success("Changeover standard created", {
        description: `${created.name} (${created.expectedMinutes}m) added.`
      });
      setStandardName("");
      setStandardDescription("");
      setStandardSteps("");
      setStandardExpectedMinutes("30");
      void queryClient.invalidateQueries({ queryKey: ["mes-changeover-standards", selectedLine] });
    },
    onError: (error) => {
      if (isApiRequestError(error)) {
        toast.error("Could not create standard", { description: error.message });
        return;
      }
      toast.error("Could not create standard", { description: "Unexpected error while creating standard." });
    }
  });

  const updateStandardMutation = useMutation({
    mutationFn: (payload: { standardId: string; active: boolean }) =>
      apiFetch<MesChangeoverStandardUpdateResponse>(`/mes/changeover-standards/${payload.standardId}`, {
        method: "PATCH",
        body: {
          active: payload.active
        }
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["mes-changeover-standards", selectedLine] });
    }
  });

  const createRunMutation = useMutation({
    mutationFn: () => {
      const parsedExpected = Number.parseInt(planRunExpectedMinutes, 10);
      const expectedMinutes = Number.isFinite(parsedExpected) ? parsedExpected : undefined;
      return apiFetch<MesChangeoverRunCreateResponse>("/mes/changeover-runs", {
        method: "POST",
        body: {
          line: selectedLine,
          standardId: planRunStandardId.trim() || undefined,
          workOrderId: planRunWorkOrderId.trim() || undefined,
          machineId: planRunMachineId.trim() || undefined,
          plannedStartAt: planRunStartAt ? new Date(planRunStartAt).toISOString() : undefined,
          expectedMinutes,
          note: planRunNote.trim() || undefined
        }
      });
    },
    onSuccess: (created) => {
      toast.success("Changeover run planned", {
        description: `Run ${created.runId} planned (${created.expectedMinutes}m expected).`
      });
      setPlanRunStandardId("");
      setPlanRunExpectedMinutes("");
      setPlanRunNote("");
      void queryClient.invalidateQueries({ queryKey: ["mes-changeover-runs", selectedLine] });
    },
    onError: (error) => {
      if (isApiRequestError(error)) {
        toast.error("Could not plan changeover run", { description: error.message });
        return;
      }
      toast.error("Could not plan changeover run", { description: "Unexpected run planning error." });
    }
  });

  const startRunMutation = useMutation({
    mutationFn: (payload: { runId: string; note?: string }) =>
      apiFetch<MesChangeoverRunUpdateResponse>(`/mes/changeover-runs/${payload.runId}/start`, {
        method: "PATCH",
        body: {
          note: payload.note
        }
      }),
    onSuccess: (updated) => {
      toast.success("Changeover started", { description: `Run ${updated.runId} is in progress.` });
      void queryClient.invalidateQueries({ queryKey: ["mes-changeover-runs", selectedLine] });
    }
  });

  const completeRunMutation = useMutation({
    mutationFn: (payload: { runId: string; note?: string }) =>
      apiFetch<MesChangeoverRunUpdateResponse>(`/mes/changeover-runs/${payload.runId}/complete`, {
        method: "PATCH",
        body: {
          note: payload.note
        }
      }),
    onSuccess: (updated) => {
      toast.success("Changeover completed", {
        description: `Actual ${updated.actualMinutes ?? 0}m · setup loss ${updated.setupLossMinutes ?? 0}m.`
      });
      setRunNoteDrafts((current) => ({ ...current, [updated.runId]: "" }));
      void queryClient.invalidateQueries({ queryKey: ["mes-changeover-runs", selectedLine] });
    }
  });

  const dispatchItems = useMemo(() => dispatchQuery.data?.items ?? [], [dispatchQuery.data?.items]);
  const standards = useMemo(() => standardsQuery.data?.items ?? [], [standardsQuery.data?.items]);
  const runs = useMemo(() => runsQuery.data?.items ?? [], [runsQuery.data?.items]);

  const slotCount = (HORIZON_HOURS * 60) / SLOT_MINUTES;
  const slots = useMemo(
    () =>
      Array.from({ length: slotCount }, (_, idx) =>
        timelineAnchor.add(idx * SLOT_MINUTES, "minute")
      ),
    [slotCount, timelineAnchor]
  );

  const machineRows = useMemo(() => {
    const machineSet = new Set<string>();
    for (const item of dispatchItems) {
      if (item.machineId) {
        machineSet.add(item.machineId);
      }
    }
    for (const standard of standards) {
      if (standard.machineId) {
        machineSet.add(standard.machineId);
      }
    }
    for (const run of runs) {
      if (run.machineId) {
        machineSet.add(run.machineId);
      }
    }
    if (machineSet.size === 0) {
      machineSet.add("M-100");
    }
    return Array.from(machineSet).sort();
  }, [dispatchItems, runs, standards]);

  const backlogItems = useMemo(
    () => dispatchItems.filter((item) => item.status === "planned" && !item.scheduledStartAt),
    [dispatchItems]
  );

  const scheduledByMachineAndSlot = useMemo(() => {
    const mapping = new Map<string, Map<number, typeof dispatchItems>>();
    for (const item of dispatchItems) {
      if (!item.scheduledStartAt || !item.machineId) {
        continue;
      }
      const diffMinutes = dayjs(item.scheduledStartAt).diff(timelineAnchor, "minute");
      const slotIndex = Math.floor(diffMinutes / SLOT_MINUTES);
      if (slotIndex < 0 || slotIndex >= slotCount) {
        continue;
      }
      const machineMapping = mapping.get(item.machineId) ?? new Map<number, typeof dispatchItems>();
      const list = machineMapping.get(slotIndex) ?? [];
      list.push(item);
      machineMapping.set(slotIndex, list);
      mapping.set(item.machineId, machineMapping);
    }
    return mapping;
  }, [dispatchItems, slotCount, timelineAnchor]);

  function findWorkOrder(workOrderId: string): (typeof dispatchItems)[number] | undefined {
    return dispatchItems.find((item) => item.workOrderId === workOrderId);
  }

  async function handleDropOnSlot(machineId: string, slotIndex: number): Promise<void> {
    if (!draggedWorkOrderId || !canPlan) {
      return;
    }

    const workOrder = findWorkOrder(draggedWorkOrderId);
    if (!workOrder) {
      return;
    }

    const scheduledStartAt = timelineAnchor
      .add(slotIndex * SLOT_MINUTES, "minute")
      .format("YYYY-MM-DDTHH:mm");

    await scheduleMutation.mutateAsync({
      workOrderId: workOrder.workOrderId,
      machineId,
      scheduledStartAt,
      plannedDurationMinutes: workOrder.plannedDurationMinutes,
      dueAt: workOrder.dueAt,
      priority: workOrder.priority,
      schedulerNote: workOrder.schedulerNote
    });
  }

  if (lineOptions.length === 0) {
    return (
      <Alert variant="destructive">
        <TriangleAlert />
        <AlertTitle>No line scope available</AlertTitle>
        <AlertDescription>Planner mode requires at least one assigned line scope.</AlertDescription>
      </Alert>
    );
  }

  if (!canPlan) {
    return (
      <Alert variant="destructive">
        <TriangleAlert />
        <AlertTitle>Missing planner permission</AlertTitle>
        <AlertDescription>MES planner grid requires `mes:plan` permission.</AlertDescription>
      </Alert>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold text-zinc-950">MES Planner Time Grid</h1>
          <p className="text-sm text-zinc-600">Drag planned work orders onto machine-time slots and track setup-loss around changeovers.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="secondary" size="sm">
            <Link to="/mes">Back To Control Deck</Link>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-2"
            onClick={() => {
              void Promise.all([
                dispatchQuery.refetch(),
                standardsQuery.refetch(),
                runsQuery.refetch()
              ]);
            }}
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
        </div>
      </div>

      <Card>
        <CardContent className="grid gap-3 py-4 md:grid-cols-[220px_220px_auto]">
          <div className="space-y-2">
            <Label htmlFor="planner-line">Line</Label>
            <Select value={selectedLine} onValueChange={setSelectedLineState}>
              <SelectTrigger id="planner-line">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {lineOptions.map((line) => (
                  <SelectItem key={line} value={line}>
                    {line}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="planner-anchor">Grid Anchor</Label>
            <Input
              id="planner-anchor"
              type="datetime-local"
              value={toDatetimeLocal(timelineAnchorIso)}
              onChange={(event) =>
                setTimelineAnchorIso(
                  event.target.value
                    ? floorToSlotAnchor(dayjs(event.target.value)).toISOString()
                    : floorToSlotAnchor(dayjs()).toISOString()
                )
              }
            />
          </div>
          <div className="flex items-end gap-2">
            <Badge variant="outline" className="h-10 px-3 text-xs">
              {HORIZON_HOURS}h horizon · {SLOT_MINUTES}m slots
            </Badge>
            <Button
              type="button"
              variant="outline"
              className="h-10"
              onClick={() => setTimelineAnchorIso(floorToSlotAnchor(dayjs()).toISOString())}
            >
              Now
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-6 xl:grid-cols-[1.35fr_0.65fr]">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CalendarRange className="h-5 w-5" />
              Planner Grid
            </CardTitle>
            <CardDescription>Drag each planned order chip and drop onto a machine/time cell to resequence.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {dispatchQuery.isFetching ? (
              <>
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
              </>
            ) : null}

            <div className="rounded-lg border border-dashed border-zinc-300 bg-zinc-50 p-3">
              <p className="text-xs font-medium text-zinc-700">Unscheduled Backlog</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {backlogItems.length > 0 ? (
                  backlogItems.map((item) => (
                    <button
                      key={item.workOrderId}
                      type="button"
                      draggable
                      onDragStart={() => setDraggedWorkOrderId(item.workOrderId)}
                      onDragEnd={() => setDraggedWorkOrderId(null)}
                      className="inline-flex items-center gap-1 rounded-md border border-zinc-300 bg-white px-2 py-1 text-xs text-zinc-800"
                    >
                      <GripVertical className="h-3 w-3 text-zinc-500" />
                      {item.orderCode} · P{item.priority}
                    </button>
                  ))
                ) : (
                  <p className="text-xs text-zinc-500">No unscheduled planned work orders.</p>
                )}
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-zinc-200">
              <div className="min-w-[1400px]">
                <div
                  className="grid border-b border-zinc-200 bg-zinc-50"
                  style={{ gridTemplateColumns: `180px repeat(${slotCount}, minmax(44px, 1fr))` }}
                >
                  <div className="p-2 text-xs font-medium text-zinc-700">Machine / Time</div>
                  {slots.map((slot) => (
                    <div key={slot.toISOString()} className="border-l border-zinc-200 p-1 text-[10px] text-zinc-600">
                      {slot.format("HH:mm")}
                    </div>
                  ))}
                </div>

                {machineRows.map((machineId) => (
                  <div
                    key={machineId}
                    className="grid border-b border-zinc-100"
                    style={{ gridTemplateColumns: `180px repeat(${slotCount}, minmax(44px, 1fr))` }}
                  >
                    <div className="border-r border-zinc-200 bg-white p-2 text-xs font-medium text-zinc-800">
                      {machineId}
                    </div>
                    {slots.map((slot, slotIndex) => {
                      const orders = scheduledByMachineAndSlot.get(machineId)?.get(slotIndex) ?? [];
                      return (
                        <div
                          key={`${machineId}-${slot.toISOString()}`}
                          className="min-h-12 border-l border-zinc-100 p-1"
                          onDragOver={(event) => event.preventDefault()}
                          onDrop={(event) => {
                            event.preventDefault();
                            void handleDropOnSlot(machineId, slotIndex);
                          }}
                        >
                          <div className="space-y-1">
                            {orders.map((item) => (
                              <button
                                key={item.workOrderId}
                                type="button"
                                draggable
                                onDragStart={() => setDraggedWorkOrderId(item.workOrderId)}
                                onDragEnd={() => setDraggedWorkOrderId(null)}
                                className="w-full rounded border border-blue-300 bg-blue-50 px-1 py-1 text-left text-[10px] text-blue-800"
                              >
                                <p className="truncate font-medium">{item.orderCode}</p>
                                <p className="truncate">
                                  {item.plannedDurationMinutes ?? "n/a"}m · P{item.priority}
                                </p>
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Changeover Standards</CardTitle>
              <CardDescription>Define standard setup work with expected duration.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              <Input
                value={standardName}
                onChange={(event) => setStandardName(event.target.value)}
                placeholder="Standard name"
              />
              <div className="grid gap-2 sm:grid-cols-2">
                <Input
                  value={standardMachineId}
                  onChange={(event) => setStandardMachineId(event.target.value)}
                  placeholder="Machine (optional)"
                />
                <Input
                  type="number"
                  min={1}
                  max={480}
                  value={standardExpectedMinutes}
                  onChange={(event) => setStandardExpectedMinutes(event.target.value)}
                  placeholder="Expected min"
                />
              </div>
              <Input
                value={standardDescription}
                onChange={(event) => setStandardDescription(event.target.value)}
                placeholder="Description (optional)"
              />
              <Textarea
                value={standardSteps}
                onChange={(event) => setStandardSteps(event.target.value)}
                rows={3}
                placeholder="One step per line (optional)"
              />
              <Button
                type="button"
                className="w-full"
                disabled={createStandardMutation.isPending || !standardName.trim()}
                onClick={() => void createStandardMutation.mutateAsync()}
              >
                Add Standard
              </Button>
              <div className="space-y-2">
                {standardsQuery.isFetching ? <Skeleton className="h-16 w-full" /> : null}
                {standards.slice(0, 6).map((standard) => (
                  <div key={standard.standardId} className="rounded border border-zinc-200 bg-zinc-50 p-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-medium text-zinc-800">{standard.name}</p>
                      <Badge variant={standard.active ? "secondary" : "outline"}>
                        {standard.active ? "active" : "archived"}
                      </Badge>
                    </div>
                    <p className="mt-1 text-zinc-600">
                      {standard.expectedMinutes}m · machine {standard.machineId ?? "any"}
                    </p>
                    <div className="mt-2 flex justify-end">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={updateStandardMutation.isPending}
                        onClick={() =>
                          void updateStandardMutation.mutateAsync({
                            standardId: standard.standardId,
                            active: !standard.active
                          })
                        }
                      >
                        {standard.active ? "Archive" : "Activate"}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Setup Loss Tracking</CardTitle>
              <CardDescription>Plan changeovers, then start/complete runs to capture setup loss.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              <Select value={planRunStandardId || "__none"} onValueChange={(value) => setPlanRunStandardId(value === "__none" ? "" : value)}>
                <SelectTrigger className="bg-white">
                  <SelectValue placeholder="Standard (optional)" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none">No standard</SelectItem>
                  {standards.filter((item) => item.active).map((standard) => (
                    <SelectItem key={standard.standardId} value={standard.standardId}>
                      {standard.name} ({standard.expectedMinutes}m)
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={planRunWorkOrderId || "__none"} onValueChange={(value) => setPlanRunWorkOrderId(value === "__none" ? "" : value)}>
                <SelectTrigger className="bg-white">
                  <SelectValue placeholder="Work order (optional)" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none">No work order</SelectItem>
                  {dispatchItems.map((item) => (
                    <SelectItem key={item.workOrderId} value={item.workOrderId}>
                      {item.orderCode} ({item.machineId ?? "unassigned"})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="grid gap-2 sm:grid-cols-2">
                <Input
                  value={planRunMachineId}
                  onChange={(event) => setPlanRunMachineId(event.target.value)}
                  placeholder="Machine (optional)"
                />
                <Input
                  type="number"
                  min={1}
                  max={480}
                  value={planRunExpectedMinutes}
                  onChange={(event) => setPlanRunExpectedMinutes(event.target.value)}
                  placeholder="Expected min (if no standard)"
                />
              </div>
              <Input
                type="datetime-local"
                value={planRunStartAt}
                onChange={(event) => setPlanRunStartAt(event.target.value)}
                placeholder="Planned start"
              />
              <Input
                value={planRunNote}
                onChange={(event) => setPlanRunNote(event.target.value)}
                placeholder="Note (optional)"
              />
              <Button
                type="button"
                className="w-full"
                disabled={createRunMutation.isPending}
                onClick={() => void createRunMutation.mutateAsync()}
              >
                Plan Changeover Run
              </Button>

              <div className="rounded border border-zinc-200 bg-zinc-50 p-2">
                <p className="text-xs font-medium text-zinc-700">Loss Summary</p>
                <div className="mt-1 grid grid-cols-2 gap-2 text-xs text-zinc-700">
                  <p>In Progress: {runsQuery.data?.summary.inProgress ?? 0}</p>
                  <p>Completed: {runsQuery.data?.summary.completed ?? 0}</p>
                  <p>Total Loss: {runsQuery.data?.summary.totalSetupLossMinutes ?? 0}m</p>
                  <p>Positive Loss: {runsQuery.data?.summary.positiveSetupLossMinutes ?? 0}m</p>
                </div>
              </div>

              <div className="space-y-2">
                {runsQuery.isFetching ? <Skeleton className="h-16 w-full" /> : null}
                {runs.slice(0, 8).map((run) => (
                  <div key={run.runId} className="rounded border border-zinc-200 bg-zinc-50 p-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-medium text-zinc-800">{run.standard?.name ?? "Ad-hoc changeover"}</p>
                      <Badge variant="outline" className={runStatusBadgeClass(run.status)}>
                        {run.status}
                      </Badge>
                    </div>
                    <p className="mt-1 text-zinc-600">
                      Exp {run.expectedMinutes}m · Actual {run.actualMinutes ?? "-"}m · Loss {run.setupLossMinutes ?? "-"}m
                    </p>
                    <p className="mt-1 text-zinc-500">
                      {run.machineId ?? "No machine"} · {run.workOrderId ?? "No work order"}
                    </p>
                    {canExecute && run.status !== "completed" && run.status !== "cancelled" ? (
                      <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_auto_auto]">
                        <Input
                          value={runNoteDrafts[run.runId] ?? ""}
                          onChange={(event) =>
                            setRunNoteDrafts((current) => ({
                              ...current,
                              [run.runId]: event.target.value
                            }))
                          }
                          placeholder="Run note (optional)"
                        />
                        {run.status === "planned" ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              void startRunMutation.mutateAsync({
                                runId: run.runId,
                                note: runNoteDrafts[run.runId]?.trim() || undefined
                              })
                            }
                          >
                            Start
                          </Button>
                        ) : null}
                        {run.status === "in_progress" ? (
                          <Button
                            type="button"
                            size="sm"
                            onClick={() =>
                              void completeRunMutation.mutateAsync({
                                runId: run.runId,
                                note: runNoteDrafts[run.runId]?.trim() || undefined
                              })
                            }
                          >
                            Complete
                          </Button>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      <Card className="border-zinc-200">
        <CardContent className="flex flex-wrap items-center gap-3 py-4 text-sm text-zinc-700">
          <Clock3 className="h-4 w-4 text-zinc-500" />
          <span>Drag order chips to resequence. Grid updates dispatch schedule and machine assignment in one action.</span>
        </CardContent>
      </Card>
    </div>
  );
}
