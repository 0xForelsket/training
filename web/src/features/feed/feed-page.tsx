import { useMemo, useState, type FormEvent, type ReactElement } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import dayjs from "dayjs";
import { BellRing, LoaderCircle, Megaphone, RefreshCw, Siren, Send } from "lucide-react";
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
import { Textarea } from "@/components/ui/textarea";
import { isApiRequestError } from "@/lib/api-error";
import type { FeedCreateResponse, FeedListResponse, FeedPostType } from "@/lib/api-types";

type FeedTypeFilter = "all" | FeedPostType;

function getTypeLabel(type: FeedPostType): string {
  return type === "call_for_help" ? "Call For Help" : "Announcement";
}

function getLineScopes(scopes: Array<{ scopeType: string; scopeValue: string }> | undefined): string[] {
  if (!scopes) {
    return [];
  }

  const lines = new Set(scopes.filter((scope) => scope.scopeType === "line").map((scope) => scope.scopeValue));
  return Array.from(lines);
}

export function FeedPage(): ReactElement {
  const { apiFetch, session } = useAuth();
  const queryClient = useQueryClient();

  const lineOptions = useMemo(() => getLineScopes(session?.user.scopes), [session?.user.scopes]);
  const defaultLine = lineOptions[0] ?? "";

  const [lineFilter, setLineFilter] = useState<string>("__all");
  const [typeFilter, setTypeFilter] = useState<FeedTypeFilter>("all");

  const [postType, setPostType] = useState<FeedPostType>("call_for_help");
  const [postLine, setPostLine] = useState<string>(defaultLine);
  const [machineId, setMachineId] = useState("");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const effectiveLineFilter = lineOptions.length === 1 ? lineOptions[0] : lineFilter;
  const effectivePostLine = postLine || lineOptions[0] || "";

  const feedQuery = useQuery({
    queryKey: ["feed-posts", effectiveLineFilter, typeFilter],
    queryFn: () => {
      const params = new URLSearchParams({ limit: "50" });
      if (effectiveLineFilter !== "__all") {
        params.set("line", effectiveLineFilter);
      }
      if (typeFilter !== "all") {
        params.set("type", typeFilter);
      }

      return apiFetch<FeedListResponse>(`/feed?${params.toString()}`);
    }
  });

  const feedMutation = useMutation({
    mutationFn: () => {
      const payload = {
        type: postType,
        line: effectivePostLine.trim(),
        machineId: machineId.trim() || undefined,
        title: title.trim(),
        message: message.trim()
      };

      return apiFetch<FeedCreateResponse>("/feed", {
        method: "POST",
        body: payload
      });
    },
    onSuccess: (created) => {
      toast.success(`${getTypeLabel(created.type)} posted`, {
        description: `Post ${created.postId} is now visible on the feed.`
      });
      setTitle("");
      setMessage("");
      setMachineId("");
      void queryClient.invalidateQueries({ queryKey: ["feed-posts"] });
    },
    onError: (error) => {
      if (isApiRequestError(error)) {
        toast.error(`Feed post failed: ${error.code}`, {
          description: error.message
        });
        return;
      }

      toast.error("Feed post failed", {
        description: "Unexpected error occurred while creating the post."
      });
    }
  });

  const errorMessage = useMemo(() => {
    if (!feedQuery.error) {
      return null;
    }

    if (isApiRequestError(feedQuery.error)) {
      return `${feedQuery.error.code}: ${feedQuery.error.message}`;
    }

    return "Unexpected error while loading feed posts.";
  }, [feedQuery.error]);

  async function handleCreatePost(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!effectivePostLine.trim()) {
      toast.error("Line is required", {
        description: "Choose or enter a line before posting."
      });
      return;
    }

    if (!title.trim() || !message.trim()) {
      return;
    }

    await feedMutation.mutateAsync();
  }

  return (
    <div className="space-y-6">
      <section className="ui-surface px-5 py-5 md:px-6">
        <p className="ui-kicker">Factory Feed</p>
        <h1 className="ui-page-title mt-2">Announcements & Call For Help</h1>
        <p className="ui-subtitle mt-2 max-w-2xl">
          Share shift updates and escalation requests with line-scoped visibility.
        </p>
      </section>

      <div className="grid gap-6 lg:grid-cols-[0.95fr_1.05fr]">
        <Card className="ui-surface-strong h-fit">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-zinc-950">
              <Megaphone className="h-5 w-5" />
              Create Post
            </CardTitle>
            <CardDescription>Publish an announcement or call-for-help to the scoped feed.</CardDescription>
          </CardHeader>
          <CardContent>
            <form className="space-y-4" onSubmit={handleCreatePost}>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="post-type">Type</Label>
                  <Select value={postType} onValueChange={(value) => setPostType(value as FeedPostType)}>
                    <SelectTrigger id="post-type" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="call_for_help">Call For Help</SelectItem>
                      <SelectItem value="announcement">Announcement</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="post-line">Line</Label>
                  {lineOptions.length > 0 ? (
                    <Select value={effectivePostLine} onValueChange={setPostLine}>
                      <SelectTrigger id="post-line" className="w-full">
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
                  ) : (
                    <Input
                      id="post-line"
                      value={postLine}
                      onChange={(event) => setPostLine(event.target.value)}
                      placeholder="Line A"
                      required
                    />
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="post-machine">Machine (optional)</Label>
                <Input
                  id="post-machine"
                  value={machineId}
                  onChange={(event) => setMachineId(event.target.value)}
                  placeholder="M-100"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="post-title">Title</Label>
                <Input
                  id="post-title"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="Need supervisor support at filler"
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="post-message">Message</Label>
                <Textarea
                  id="post-message"
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  rows={5}
                  placeholder="Describe the update or escalation request."
                  required
                />
              </div>

              <Button type="submit" className="w-full gap-2" disabled={feedMutation.isPending}>
                <Send className="h-4 w-4" />
                {feedMutation.isPending ? "Posting..." : "Publish Post"}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="ui-surface-strong">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2 text-zinc-950">
                  <BellRing className="h-5 w-5" />
                  Feed Stream
                </CardTitle>
                <CardDescription>Latest posts sorted by timestamp.</CardDescription>
              </div>
              <Button type="button" variant="outline" size="sm" className="gap-2" onClick={() => void feedQuery.refetch()}>
                <RefreshCw className="h-4 w-4" />
                Refresh
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="feed-line-filter">Line</Label>
                <Select value={effectiveLineFilter} onValueChange={setLineFilter}>
                  <SelectTrigger id="feed-line-filter" className="w-full bg-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__all">all scoped lines</SelectItem>
                    {lineOptions.map((line) => (
                      <SelectItem key={line} value={line}>
                        {line}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="feed-type-filter">Type</Label>
                <Select value={typeFilter} onValueChange={(value) => setTypeFilter(value as FeedTypeFilter)}>
                  <SelectTrigger id="feed-type-filter" className="w-full bg-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">all</SelectItem>
                    <SelectItem value="call_for_help">call_for_help</SelectItem>
                    <SelectItem value="announcement">announcement</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {feedQuery.isFetching ? (
              <div className="flex items-center gap-2 rounded-xl border border-zinc-900/12 bg-zinc-50 px-3 py-4 text-sm text-zinc-600">
                <LoaderCircle className="h-4 w-4 animate-spin" />
                Loading feed posts...
              </div>
            ) : null}

            {errorMessage ? (
              <Alert variant="destructive" className="border-red-300 bg-red-50 text-red-900">
                <AlertTitle>Feed load failed</AlertTitle>
                <AlertDescription>{errorMessage}</AlertDescription>
              </Alert>
            ) : null}

            {feedQuery.data?.items.length ? (
              <div className="space-y-3">
                {feedQuery.data.items.map((item) => (
                  <div key={item.postId} className="rounded-2xl border border-zinc-900/12 bg-zinc-50/90 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-zinc-900">{item.title}</p>
                      <div className="flex items-center gap-2">
                        <Badge variant={item.type === "call_for_help" ? "default" : "secondary"} className="rounded-full text-[10px]">
                          {item.type === "call_for_help" ? (
                            <span className="inline-flex items-center gap-1">
                              <Siren className="h-3 w-3" />
                              call_for_help
                            </span>
                          ) : (
                            "announcement"
                          )}
                        </Badge>
                        <Badge variant="outline" className="rounded-full text-[10px]">
                          {item.line}
                        </Badge>
                      </div>
                    </div>
                    <p className="mt-2 text-xs text-zinc-700">{item.message}</p>
                    <p className="mt-3 text-[11px] text-zinc-500">
                      {dayjs(item.createdAt).format("YYYY-MM-DD HH:mm:ss")} · {item.author.displayName}
                      {item.machineId ? ` · ${item.machineId}` : ""}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-zinc-900/18 bg-zinc-50 px-4 py-6 text-sm text-zinc-600">
                No feed posts matched the current filters.
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
