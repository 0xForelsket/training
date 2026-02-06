import { useMemo, useState, type FormEvent, type ReactElement } from "react";
import { useQuery } from "@tanstack/react-query";
import dayjs from "dayjs";
import {
  AlertTriangle,
  Gauge,
  Minus,
  RefreshCw,
  SignalHigh,
  TrendingDown,
  TrendingUp
} from "lucide-react";
import { useAuth } from "@/app/auth-context";
import { isApiRequestError } from "@/lib/api-error";
import { mesKpiStatusLabel, mesKpiTrendLabel } from "@/lib/labels";
import type { MesKpiItem, MesKpiSnapshotResponse } from "@/lib/api-types";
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

function getLineScopes(scopes: Array<{ scopeType: string; scopeValue: string }> | undefined): string[] {
  if (!scopes) {
    return [];
  }
  const lines = scopes.filter((scope) => scope.scopeType === "line").map((scope) => scope.scopeValue);
  return Array.from(new Set(lines));
}

function formatKpiValue(value: number, unit: string): string {
  if (unit === "percent") {
    return `${value.toFixed(1)}%`;
  }
  if (unit === "units_per_hour") {
    return `${Math.round(value)}`;
  }
  return String(value);
}

function formatKpiUnit(unit: string): string {
  if (unit === "percent") {
    return "%";
  }
  if (unit === "units_per_hour") {
    return "units/hr";
  }
  return unit;
}

function statusBadgeClass(status: MesKpiItem["status"]): string {
  if (status === "on_track") {
    return "border-emerald-200 bg-emerald-50 text-emerald-700";
  }
  if (status === "watch") {
    return "border-amber-200 bg-amber-50 text-amber-700";
  }
  return "border-red-200 bg-red-50 text-red-700";
}

function progressClass(status: MesKpiItem["status"]): string {
  if (status === "on_track") {
    return "bg-emerald-500";
  }
  if (status === "watch") {
    return "bg-amber-500";
  }
  return "bg-red-500";
}

function TrendIcon({ trend }: { trend: MesKpiItem["trend"] }): ReactElement {
  if (trend === "up") {
    return <TrendingUp className="h-3.5 w-3.5 text-emerald-600" />;
  }
  if (trend === "down") {
    return <TrendingDown className="h-3.5 w-3.5 text-red-600" />;
  }
  return <Minus className="h-3.5 w-3.5 text-zinc-500" />;
}

export function MesPage(): ReactElement {
  const { apiFetch, session } = useAuth();

  const lineOptions = useMemo(() => getLineScopes(session?.user.scopes), [session?.user.scopes]);
  const [selectedLineState, setSelectedLineState] = useState("");
  const selectedLine = selectedLineState || lineOptions[0] || "";

  const [machineDraft, setMachineDraft] = useState("");
  const [machineFilter, setMachineFilter] = useState("");
  const [windowMinutesDraft, setWindowMinutesDraft] = useState("60");
  const [windowMinutes, setWindowMinutes] = useState("60");
  const [autoRefreshSeconds, setAutoRefreshSeconds] = useState("30");

  const snapshotQuery = useQuery({
    queryKey: ["mes-kpi", selectedLine, machineFilter, windowMinutes],
    enabled: selectedLine.length > 0,
    refetchInterval: autoRefreshSeconds === "off" ? false : Number(autoRefreshSeconds) * 1000,
    refetchIntervalInBackground: true,
    queryFn: () => {
      const params = new URLSearchParams({
        line: selectedLine,
        windowMinutes
      });
      if (machineFilter) {
        params.set("machineId", machineFilter);
      }
      return apiFetch<MesKpiSnapshotResponse>(`/mes/kpis?${params.toString()}`);
    }
  });

  const errorMessage = useMemo(() => {
    if (!snapshotQuery.error) {
      return null;
    }

    if (isApiRequestError(snapshotQuery.error)) {
      return snapshotQuery.error.message;
    }

    return "Unexpected error while loading KPI snapshot.";
  }, [snapshotQuery.error]);

  const snapshot = snapshotQuery.data;

  function handleApplyFilters(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const parsedWindow = Number.parseInt(windowMinutesDraft, 10);
    const normalizedWindow = Number.isFinite(parsedWindow) ? Math.min(720, Math.max(5, parsedWindow)) : 60;
    setWindowMinutesDraft(String(normalizedWindow));
    setWindowMinutes(String(normalizedWindow));
    setMachineFilter(machineDraft.trim());
  }

  if (lineOptions.length === 0) {
    return (
      <Alert variant="destructive">
        <AlertTriangle />
        <AlertTitle>No line scope available</AlertTitle>
        <AlertDescription>MES KPI dashboard requires at least one assigned line scope.</AlertDescription>
      </Alert>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-zinc-950">MES KPI Pulse</h1>
          <p className="text-sm text-zinc-600">Live performance pulse by line with machine-level drill-in filters.</p>
        </div>
        <Button type="button" variant="outline" size="sm" className="gap-2" onClick={() => void snapshotQuery.refetch()}>
          <RefreshCw className="h-4 w-4" />
          Refresh
        </Button>
      </div>

      <Card className="border-zinc-200 bg-gradient-to-br from-zinc-50 via-white to-emerald-50">
        <CardHeader>
          <CardTitle className="text-base">Filter Window</CardTitle>
          <CardDescription>Control line, machine focus, lookback range, and refresh cadence.</CardDescription>
        </CardHeader>
        <CardContent>
          <form className="grid gap-3 md:grid-cols-[1fr_1fr_160px_160px_auto]" onSubmit={handleApplyFilters}>
            <div className="space-y-2">
              <Label htmlFor="mes-line-filter">Line</Label>
              <Select value={selectedLine} onValueChange={setSelectedLineState}>
                <SelectTrigger id="mes-line-filter" className="w-full">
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
              <Label htmlFor="mes-machine-filter">Machine (optional)</Label>
              <Input
                id="mes-machine-filter"
                value={machineDraft}
                onChange={(event) => setMachineDraft(event.target.value)}
                placeholder="e.g. M-100"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="mes-window-filter">Window (min)</Label>
              <Input
                id="mes-window-filter"
                type="number"
                min={5}
                max={720}
                step={5}
                value={windowMinutesDraft}
                onChange={(event) => setWindowMinutesDraft(event.target.value)}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="mes-auto-refresh">Auto Refresh</Label>
              <Select value={autoRefreshSeconds} onValueChange={setAutoRefreshSeconds}>
                <SelectTrigger id="mes-auto-refresh" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="off">Off</SelectItem>
                  <SelectItem value="15">15s</SelectItem>
                  <SelectItem value="30">30s</SelectItem>
                  <SelectItem value="60">60s</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-end">
              <Button type="submit" className="w-full md:w-auto">Apply Filters</Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardContent className="py-4">
            <p className="text-xs uppercase tracking-wide text-zinc-500">On Track</p>
            <p className="mt-1 text-2xl font-semibold text-emerald-700">{snapshot?.summary.onTrack ?? 0}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-4">
            <p className="text-xs uppercase tracking-wide text-zinc-500">Watch</p>
            <p className="mt-1 text-2xl font-semibold text-amber-700">{snapshot?.summary.watch ?? 0}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-4">
            <p className="text-xs uppercase tracking-wide text-zinc-500">Off Track</p>
            <p className="mt-1 text-2xl font-semibold text-red-700">{snapshot?.summary.offTrack ?? 0}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-4">
            <p className="text-xs uppercase tracking-wide text-zinc-500">Source</p>
            <p className="mt-1 flex items-center gap-2 text-sm font-semibold text-zinc-900">
              <SignalHigh className="h-4 w-4 text-zinc-500" />
              {snapshot?.source.driver ?? "n/a"}
            </p>
            <p className="mt-1 text-[11px] text-zinc-500">
              Attempts {snapshot?.source.attempts ?? 0}/{snapshot?.source.maxAttempts ?? 0} · Timeout {snapshot?.source.timeoutMs ?? 0}ms
            </p>
          </CardContent>
        </Card>
      </div>

      {snapshotQuery.isFetching ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      ) : null}

      {errorMessage ? (
        <Alert variant="destructive">
          <AlertTitle>Snapshot unavailable</AlertTitle>
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}

      {snapshot?.items.length ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {snapshot.items.map((item) => {
            const progress = item.target > 0 ? Math.max(0, Math.min(100, (item.value / item.target) * 100)) : 0;
            return (
              <Card key={item.kpiKey} className="border-zinc-200">
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <CardTitle className="text-base">{item.label}</CardTitle>
                      <CardDescription className="mt-1 text-[11px] uppercase tracking-wide">
                        {item.kpiKey.replaceAll("_", " ")}
                      </CardDescription>
                    </div>
                    <Badge variant="outline" className={statusBadgeClass(item.status)}>
                      {mesKpiStatusLabel(item.status)}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex items-end justify-between gap-2">
                    <div className="flex items-end gap-2">
                      <p className="text-3xl font-semibold text-zinc-950">{formatKpiValue(item.value, item.unit)}</p>
                      <p className="pb-1 text-xs text-zinc-500">{formatKpiUnit(item.unit)}</p>
                    </div>
                    <div className="flex items-center gap-1 text-xs text-zinc-600">
                      <TrendIcon trend={item.trend} />
                      {mesKpiTrendLabel(item.trend)}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-zinc-500">
                      <span>Target {formatKpiValue(item.target, item.unit)}</span>
                      <span>{progress.toFixed(0)}%</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-zinc-200">
                      <div className={`h-full ${progressClass(item.status)}`} style={{ width: `${progress}%` }} />
                    </div>
                  </div>

                  <p className="text-[11px] text-zinc-500">
                    {item.machineId ? `Machine ${item.machineId}` : "Line aggregate"} · {dayjs(item.capturedAt).format("MMM D, YYYY h:mm A")}
                  </p>
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card className="border-dashed">
          <CardContent className="py-10 text-center text-sm text-zinc-500">
            <Gauge className="mx-auto mb-2 h-5 w-5 text-zinc-400" />
            No KPI items in the current view.
          </CardContent>
        </Card>
      )}

      <p className="text-xs text-zinc-500">
        Snapshot captured {snapshot ? dayjs(snapshot.capturedAt).format("MMM D, YYYY h:mm:ss A") : "n/a"} for {selectedLine}
        {snapshot?.machineId ? ` · machine ${snapshot.machineId}` : ""}.
      </p>
    </div>
  );
}
