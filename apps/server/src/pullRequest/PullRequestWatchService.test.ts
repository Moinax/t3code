import {
  ProjectId,
  ProviderInstanceId,
  ThreadId,
  PullRequestOperationError,
  PullRequestUnavailableError,
  type PullRequestCheck,
  type PullRequestDetail,
  type OrchestrationV2ServerCommand as OrchestrationCommand,
  type OrchestrationProjectShell,
  type ThreadPullRequestLink,
  SourceControlProviderKind,
} from "@t3tools/contracts";
import { assert, describe, expect, it } from "@effect/vitest";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";

import * as Orchestrator from "../orchestration-v2/Orchestrator.ts";
import { evaluatePullRequestWatch } from "../orchestration-v2/pullRequestWatch.ts";
import {
  type PullRequestTestThread,
  v2PullRequestThread,
} from "../orchestration-v2/testkit/pullRequestFixtures.ts";
import * as PullRequestService from "./PullRequestService.ts";
import * as PullRequestWatchService from "./PullRequestWatchService.ts";
import type { PullRequestTarget } from "./pullRequestTarget.ts";

const PROJECT_ID = ProjectId.make("project-1");
const THREAD_ID = ThreadId.make("thread-1");
const testCrypto = SecureRandom.make((size) => new Uint8Array(size).fill(7));

function makeProject(
  repositoryIdentity: OrchestrationProjectShell["repositoryIdentity"] = {
    canonicalKey: "github.com/t3tools/t3code",
    locator: {
      source: "git-remote",
      remoteName: "origin",
      remoteUrl: "git@github.com:T3Tools/T3Code.git",
    },
    provider: SourceControlProviderKind.make("github"),
    displayName: "T3Tools/T3Code",
    owner: "T3Tools",
    name: "T3Code",
  },
): OrchestrationProjectShell {
  return {
    id: PROJECT_ID,
    title: "Project",
    workspaceRoot: "/workspace/project",
    defaultModelSelection: null,
    scripts: [],
    repositoryIdentity,
    createdAt: "2026-08-01T00:00:00.000Z",
    updatedAt: "2026-08-01T00:00:00.000Z",
  };
}

function makeThread(pullRequests: ReadonlyArray<ThreadPullRequestLink>): PullRequestTestThread {
  return {
    id: THREAD_ID,
    projectId: PROJECT_ID,
    title: "Thread",
    modelSelection: { instanceId: ProviderInstanceId.make("codex"), model: "gpt-5" },
    runtimeMode: "full-access",
    interactionMode: "default",
    branch: null,
    worktreePath: null,
    pullRequests,
    createdAt: "2026-08-01T00:00:00.000Z",
    updatedAt: "2026-08-20T00:00:00.000Z",
    archivedAt: null,
    settledOverride: null,
    settledAt: null,
    latestUserMessageAt: "2026-08-20T00:00:00.000Z",
  };
}

function makeLink(
  number: number,
  overrides: Partial<ThreadPullRequestLink> & {
    readonly headBranch?: string;
    readonly baseBranch?: string;
  } = {},
): ThreadPullRequestLink {
  const { headBranch, baseBranch, ...rest } = overrides;
  return {
    host: "github.com",
    repository: "t3tools/t3code",
    number,
    url: `https://github.com/t3tools/t3code/pull/${number}`,
    source: "manual",
    linkedAt: "2026-08-10T00:00:00.000Z",
    snapshot:
      headBranch === undefined
        ? null
        : {
            state: "open",
            title: `PR ${number}`,
            headBranch,
            baseBranch: baseBranch ?? "main",
            isDraft: false,
            updatedAt: null,
            syncedAt: "2026-08-27T00:00:00.000Z",
          },
    stack: null,
    ...rest,
  };
}

interface HarnessOptions {
  readonly thread?: PullRequestTestThread | null;
  readonly project?: OrchestrationProjectShell | null;
  readonly readFailure?: PullRequestService.PullRequestError;
  readonly readState?: PullRequestDetail["state"];
  readonly readChecks?: ReadonlyArray<PullRequestCheck>;
  /** Holds only the first project lookup, so a later call can finish first. */
  readonly holdProject?: {
    readonly reached: Deferred.Deferred<void>;
    readonly release: Deferred.Deferred<void>;
  };
  /** Holds every detail read until this many reads are in flight at once. */
  readonly holdReadsUntil?: number;
  readonly snoozedUntil?: string;
}

const pullRequestDetail = (
  checks: ReadonlyArray<PullRequestCheck>,
  state: PullRequestDetail["state"] = "open",
): PullRequestDetail =>
  ({
    state,
    headSha: "abc123",
    checks,
    mergeability: "mergeable",
    capabilities: {},
  }) as PullRequestDetail;

const makeHarness = Effect.fn("makePullRequestWatchHarness")(function* (
  options: HarnessOptions = {},
) {
  const commands = yield* Ref.make<ReadonlyArray<OrchestrationCommand>>([]);
  const thread = options.thread === undefined ? makeThread([]) : options.thread;
  const project = options.project === undefined ? makeProject() : options.project;
  let projectLookups = 0;
  const { holdReadsUntil } = options;
  let reads = 0;
  const readsArrived = yield* Deferred.make<void>();
  const dependencies = Layer.mergeAll(
    Layer.mock(Orchestrator.OrchestratorV2)({
      getThreadShell: (id) =>
        Effect.succeed(
          id === thread?.id
            ? {
                ...v2PullRequestThread(thread),
                ...(options.snoozedUntil !== undefined && {
                  snoozedUntil: DateTime.makeUnsafe(options.snoozedUntil),
                }),
              }
            : null,
        ),
      dispatch: (command) =>
        Ref.update(commands, (recorded) => [...recorded, command]).pipe(
          Effect.as({ sequence: 1, storedEvents: [] }),
        ),
    }),
    Layer.mock(PullRequestService.PullRequestService)({
      addressedProject: () =>
        (options.holdProject === undefined || projectLookups++ > 0
          ? Effect.void
          : Deferred.succeed(options.holdProject.reached, undefined).pipe(
              Effect.andThen(Deferred.await(options.holdProject.release)),
            )
        ).pipe(Effect.as(project ?? undefined)),
      invalidate: () => Effect.void,
      detail: () =>
        (holdReadsUntil === undefined
          ? Effect.void
          : Effect.suspend(() =>
              ++reads >= holdReadsUntil
                ? Deferred.succeed(readsArrived, undefined)
                : Deferred.await(readsArrived),
            )
        ).pipe(
          Effect.andThen(() =>
            options.readFailure !== undefined
              ? Effect.fail(options.readFailure)
              : Effect.succeed(pullRequestDetail(options.readChecks ?? [], options.readState)),
          ),
        ),
    }),
    Layer.succeed(SecureRandom.SecureRandom, testCrypto),
  );
  const service = yield* PullRequestWatchService.PullRequestWatchService.pipe(
    Effect.provide(PullRequestWatchService.layer.pipe(Layer.provide(dependencies))),
  );
  return {
    commands,
    setWatching: (watching: boolean, target: PullRequestTarget) =>
      service.setWatching({ threadId: THREAD_ID, target, watching }),
  };
});

describe("PullRequestWatchService", () => {
  it.effect("links an unlinked watch even while the host has a transient read failure", () =>
    Effect.gen(function* () {
      const ci = { name: "ci", description: null, url: null, required: true } as const;
      const cases: ReadonlyArray<readonly [HarnessOptions, boolean | undefined]> = [
        [{ readChecks: [{ ...ci, status: "pending" }] }, true],
        [{ readChecks: [{ ...ci, status: "failure" }] }, false],
        // No checks yet: the watch waits for CI to register.
        [{}, true],
        [
          {
            readFailure: new PullRequestOperationError({
              operation: "summary",
              detail: "The host is temporarily unavailable.",
            }),
          },
          undefined,
        ],
      ];
      for (const [options, checksPending] of cases) {
        const harness = yield* makeHarness(options);
        const result = yield* harness.setWatching(true, {
          url: "https://github.com/t3tools/t3code/pull/9",
        });
        expect(result).toMatchObject({ number: 9, wasWatching: false });
        const commands = yield* Ref.get(harness.commands);
        expect(commands).toMatchObject([
          {
            type: "thread.pull-request.watch",
            number: 9,
            watching: true,
            link: { url: "https://github.com/t3tools/t3code/pull/9", source: "agent" },
          },
        ]);
        const [command] = commands;
        // The watch's own read seeds whether CI was pending at the start.
        expect(
          command?.type === "thread.pull-request.watch" ? command.baseline?.checksPending : null,
        ).toBe(checksPending);
      }
    }),
  );

  it.effect(
    "starts a new watch from the checks it reports, so ones finishing later still wake",
    () =>
      Effect.gen(function* () {
        const ci = { name: "ci", description: null, url: null, required: true } as const;
        const target = { repository: "t3tools/t3code", number: 9 };
        const running = yield* makeHarness({ readChecks: [{ ...ci, status: "pending" }] });
        expect((yield* running.setWatching(true, target)).checksState).toBe("pending");
        const [command] = yield* Ref.get(running.commands);
        assert(command?.type === "thread.pull-request.watch" && command.baseline !== undefined);
        const green = pullRequestDetail([{ ...ci, status: "success" }]);
        const later = Date.parse(command.baseline.startedAt) + 60_000;
        expect(evaluatePullRequestWatch(command.baseline, green, null, later).changes).toEqual([
          { kind: "checks-passed", count: 1, required: true },
        ]);

        const passed = yield* makeHarness({ readChecks: [{ ...ci, status: "success" }] });
        expect(yield* passed.setWatching(true, target)).toMatchObject({
          wasWatching: false,
          checksState: "passing",
        });
      }),
  );

  it.effect("reports merged PRs without watching and keeps an active watch usable offline", () =>
    Effect.gen(function* () {
      const freshMerged = yield* makeHarness({ readState: "merged" });
      expect(
        yield* freshMerged.setWatching(true, { repository: "t3tools/t3code", number: 1 }),
      ).toMatchObject({ number: 1, watching: false, wasWatching: false, state: "merged" });
      expect(yield* Ref.get(freshMerged.commands)).toEqual([]);

      const watch = {
        startedAt: "2026-08-20T00:00:00.000Z",
        headSha: null,
        failedChecks: [],
        passed: false,
        passedChecks: [],
        remarksThrough: "2026-08-20T00:00:00.000Z",
        remarkIds: [],
        conflicting: false,
        wakes: 0,
      };
      const merged = makeLink(1, { headBranch: "done" });
      const harness = yield* makeHarness({
        readFailure: new PullRequestUnavailableError({ reason: "cli-missing" }),
        thread: makeThread([
          { ...merged, snapshot: merged.snapshot && { ...merged.snapshot, state: "merged" } },
          makeLink(2, { headBranch: "idle" }),
          makeLink(3, { headBranch: "watched", watch }),
        ]),
      });
      expect(
        yield* harness.setWatching(true, { repository: "t3tools/t3code", number: 1 }),
      ).toMatchObject({ number: 1, watching: false, state: "merged" });
      expect(
        yield* harness.setWatching(true, { repository: "t3tools/t3code", number: 3 }),
      ).toMatchObject({ watching: true, wasWatching: true });
      expect(
        yield* harness.setWatching(false, { repository: "t3tools/t3code", number: 3 }),
      ).toMatchObject({ wasWatching: true });
      expect(yield* Ref.get(harness.commands)).toMatchObject([
        { type: "thread.pull-request.watch", number: 3, watching: true },
        { type: "thread.pull-request.watch", number: 3, watching: false },
      ]);
    }),
  );

  it.effect("watches a PR linked before a repository rename on its existing link", () =>
    Effect.gen(function* () {
      // link_pull_request on the old name stores the old repository with the URL the host reports.
      const linked = makeLink(9, {
        repository: "t3tools/old-name",
        url: "https://github.com/t3tools/new-name/pull/9",
        source: "agent",
        headBranch: "feature",
      });
      const harness = yield* makeHarness({ thread: makeThread([linked]) });
      yield* harness.setWatching(true, { url: "https://github.com/t3tools/new-name/pull/9" });
      expect(yield* Ref.get(harness.commands)).toMatchObject([
        {
          type: "thread.pull-request.watch",
          host: "github.com",
          repository: "t3tools/old-name",
          number: 9,
          watching: true,
        },
      ]);
    }),
  );

  it.effect("refuses a watch from a subagent thread, whose parent owns the pull request", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({
        thread: {
          ...makeThread([makeLink(1, { headBranch: "feature" })]),
          lineage: {
            rootThreadId: ThreadId.make("parent"),
            parentThreadId: ThreadId.make("parent"),
            relationshipToParent: "subagent",
          },
        },
      });
      const error = yield* harness
        .setWatching(true, { repository: "t3tools/t3code", number: 1 })
        .pipe(Effect.flip);
      expect(error).toMatchObject({ _tag: "PullRequestWatchFromSubagentError" });
      expect(yield* Ref.get(harness.commands)).toEqual([]);
    }),
  );

  it.effect("does not end a watch silently on a thread snoozed with no end time", () =>
    Effect.gen(function* () {
      const watch = {
        startedAt: "2026-08-20T00:00:00.000Z",
        headSha: null,
        failedChecks: [],
        passed: false,
        passedChecks: [],
        remarksThrough: "2026-08-20T00:00:00.000Z",
        remarkIds: [],
        conflicting: false,
        wakes: 0,
      };
      const harness = yield* makeHarness({
        thread: makeThread([makeLink(3, { headBranch: "approved", watch })]),
        snoozedUntil: "9999-12-31T23:59:59.000Z",
      });
      const result = yield* harness.setWatching(false, {
        repository: "t3tools/t3code",
        number: 3,
      });
      expect(result).toMatchObject({ wasWatching: true });
      // The watch was the only thing that could bring this thread back, so ending it must either
      // wake the thread or tell the agent it is still snoozed.
      const wokeThread = (yield* Ref.get(harness.commands)).some(
        (command) => command.type === "thread.unsnooze",
      );
      const toldStillSnoozed = JSON.stringify(result).toLowerCase().includes("snooze");
      expect({ wokeThread, toldStillSnoozed }).not.toEqual({
        wokeThread: false,
        toldStillSnoozed: false,
      });
    }),
  );
});
