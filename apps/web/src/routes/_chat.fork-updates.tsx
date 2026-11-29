import { ForkMaintenancePanel } from "../components/ForkMaintenancePanel";
import {
  FORK_AUTO_UPDATE_DEFAULT,
  FORK_AUTO_UPDATE_KEY,
  useForkMaintenance,
} from "../state/forkMaintenance";
import { useLocalStorage } from "../hooks/useLocalStorage";
import * as Schema from "effect/Schema";
import { createFileRoute } from "@tanstack/react-router";
import { CheckIcon, ExternalLinkIcon, GitCommitHorizontalIcon, RefreshCwIcon } from "lucide-react";
import { part, plural, T, useGT } from "gt-react";
import { useState } from "react";
import { WorkspacePageContainer } from "../components/WorkspacePageContainer";
import { WorkspacePageHeader } from "../components/WorkspacePageHeader";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { Switch } from "../components/ui/switch";
import { SidebarInset } from "../components/ui/sidebar";
import { isElectron } from "../env";
import { useForkUpdates } from "../state/forkUpdates";
import { nextNightlyPhrase, upstreamCommitUrl } from "../lib/forkUpdates";

function ForkUpdatesPage() {
  const gt = useGT();
  const { data, loading, error, refresh } = useForkUpdates();
  const [autoUpdate, setAutoUpdate] = useLocalStorage(
    FORK_AUTO_UPDATE_KEY,
    FORK_AUTO_UPDATE_DEFAULT,
    Schema.Boolean,
  );
  const [query, setQuery] = useState("");
  const search = query.trim().toLocaleLowerCase();
  const commits =
    data?.commits.filter((commit) =>
      `${commit.message} ${commit.author} ${commit.sha}`.toLocaleLowerCase().includes(search),
    ) ?? [];

  return (
    <SidebarInset className="h-dvh min-h-0 overflow-hidden">
      <WorkspacePageHeader electron={isElectron}>
        <GitCommitHorizontalIcon className="size-4 text-muted-foreground" />
        <h1 className="text-sm font-medium">
          <T>Fork updates</T>
        </h1>
      </WorkspacePageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <WorkspacePageContainer>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-2">
              <h2 className="text-2xl font-semibold tracking-tight">
                {data
                  ? data.count === 0
                    ? gt`Your fork is up to date`
                    : gt`${plural(
                        { count: data.count },
                        {
                          one: part`${{ count: data.count }} upstream commit to catch up on`,
                          other: part`${{ count: data.count }} upstream commits to catch up on`,
                        },
                      )}`
                  : gt`Upstream commits`}
              </h2>
              <p className="text-sm text-muted-foreground">
                {/* oxlint-disable-next-line t3code/no-untranslated-copy -- repository and branch names */}
                {`pingdotgg/t3code · ${data ? data.nightly.tag : gt`latest nightly`} → Moinax/t3code · moinax`}
              </p>
              <p className="text-xs text-muted-foreground">
                <T>
                  Up to upstream's newest built nightly, not the tip of main: commits past it are in
                  no build upstream has run. Compared with the published fork on GitHub; local
                  changes are not included.
                </T>
              </p>
            </div>
            <div className="flex items-center gap-2">
              {isElectron && (
                <Label className="me-2">
                  <Switch checked={autoUpdate} onCheckedChange={setAutoUpdate} />
                  <T>Auto-update</T>
                </Label>
              )}
              <Button
                variant="outline"
                size="sm"
                disabled={!data}
                render={
                  <a href={data ? data.compareUrl : undefined} target="_blank" rel="noreferrer" />
                }
              >
                <ExternalLinkIcon /> <T>Compare</T>
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={loading}
                onClick={() => {
                  void refresh(true);
                  void useForkMaintenance.getState().request("status");
                }}
              >
                <RefreshCwIcon /> {loading ? <T>Checking…</T> : <T>Refresh</T>}
              </Button>
            </div>
          </div>
          <ForkMaintenancePanel />
          <div className="space-y-2" aria-live="polite">
            <p className="text-xs text-muted-foreground">
              {data
                ? `${gt`Last checked ${{ time: new Date(data.checkedAt).toLocaleString() }}.`} `
                : ""}
              {autoUpdate ? (
                <T>
                  Checks every 15 minutes while the app is active, and prepares each new nightly on
                  its own when the checkout is clean, including over one still waiting to be
                  restarted onto.
                </T>
              ) : (
                <T>
                  Checks every 15 minutes while the app is active. Auto-update is off on this
                  machine: it installs the fork another machine publishes and leaves upstream
                  updates to you.
                </T>
              )}
            </p>
            {data && (
              <p className="text-xs text-muted-foreground">
                {data.nightly.publishedAt
                  ? `${gt`${{ tag: data.nightly.tag }} was published ${{ time: new Date(data.nightly.publishedAt).toLocaleString() }}.`} `
                  : ""}
                {gt`Upstream holds six hours between nightlies and only releases at :08 and :38, so there is ${{ next: nextNightlyPhrase(data.nightly.eligibleAt) }}.`}{" "}
                <T>
                  A maintainer can publish one by hand at any time, so this is the earliest, never a
                  promise.
                </T>
              </p>
            )}
            {error && (
              <p role="alert" className="text-sm text-warning">
                {error}
                {data ? ` ${gt`Showing the last successful check.`}` : ""}
              </p>
            )}
            {!data && loading && (
              <p className="text-sm text-muted-foreground">
                <T>Checking upstream commits…</T>
              </p>
            )}
          </div>
          {data && data.count > 0 && (
            <>
              <Input
                aria-label={gt`Search commits`}
                placeholder={gt`Search commits, authors or SHA…`}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                {gt`${{ shown: commits.length }} of ${{ count: data.count }} commits · Newest first`}
              </p>
              <ol className="divide-y divide-border rounded-lg border border-border">
                {commits.map((commit) => (
                  <li key={commit.sha}>
                    <a
                      href={upstreamCommitUrl(commit.sha)}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-start gap-3 px-4 py-3 hover:bg-muted/50 focus-visible:outline-ring"
                    >
                      <GitCommitHorizontalIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="break-words text-sm font-medium">{commit.title}</p>
                        <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                          <span>{commit.author}</span>
                          {commit.date && (
                            <time dateTime={commit.date}>
                              {new Date(commit.date).toLocaleString()}
                            </time>
                          )}
                          <span className="font-mono">{commit.sha.slice(0, 7)}</span>
                        </p>
                      </div>
                      <ExternalLinkIcon className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                    </a>
                  </li>
                ))}
              </ol>
              {commits.length === 0 && (
                <p className="text-sm text-muted-foreground">
                  <T>No commits match your search.</T>
                </p>
              )}
            </>
          )}
          {data?.count === 0 && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <CheckIcon className="size-4 text-success" />
              <T>All upstream commits are in the published fork.</T>
            </p>
          )}
        </WorkspacePageContainer>
      </div>
    </SidebarInset>
  );
}

export const Route = createFileRoute("/_chat/fork-updates")({ component: ForkUpdatesPage });
