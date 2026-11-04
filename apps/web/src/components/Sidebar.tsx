import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { msg, T, useGT, useMessages, plural, part } from "gt-react";
import { m } from "../i18n/messages";
import { useSearchQueryHistoryStore } from "../searchQueryHistoryStore";
import { attachSidebarTree } from "../lib/sidebarTree";
import { type EnvironmentId, type ScopedProjectRef } from "@t3tools/contracts";
import type { EnvironmentServerConfig } from "@t3tools/client-runtime/connection";
import {
  dropThreadContext,
  endThreadContextDrag,
  moveThreadContextDrag as moveThreadContextDragGhost,
} from "./chat/threadContextDrag";
import { discardComposerDraft } from "../lib/discardComposerDraft";
import { requestCustomSnooze } from "./customSnoozeDialogStore";
import { useAtomValue } from "@effect/atom-react";
import * as Option from "effect/Option";
import { Atom } from "effect/reactivity";
import * as Schema from "effect/Schema";
import {
  DndContext,
  useSensor,
  useSensors,
  type AutoScrollOptions,
  type DragEndEvent,
  type DragMoveEvent,
  type DragOverEvent,
  type CollisionDetection,
  type DragStartEvent,
  type Modifier,
} from "@dnd-kit/core";
import { SortableContext } from "@dnd-kit/sortable";
import {
  canSnooze,
  effectiveSnoozed,
  threadWokeAt,
} from "@t3tools/client-runtime/state/thread-settled";
import {
  asLaunchingThread,
  createInboxReturnTracker,
  inboxThreadSortKey,
  isThreadWorking,
} from "@t3tools/client-runtime/state/thread-inbox";
import {
  deriveThreadListShelves,
  partitionThreadList,
  PROJECT_FOLDER_PREVIEW_COUNT,
  resolveOlderSettledScopes,
  searchThreadList,
  THREAD_LIST_SETTLED_INITIAL_COUNT,
  THREAD_LIST_SETTLED_PAGE_COUNT,
} from "@t3tools/client-runtime/state/thread-list";
import { activeThreadSortKey } from "@t3tools/client-runtime/state/thread-sort";
import { resolveThreadListRowStatus } from "@t3tools/client-runtime/state/thread-status";
import {
  filterSearchableThreads,
  groupProjectIdsByEnvironment,
  nextShownOrder,
  threadSearchMatchKey,
  threadSearchSubject,
  type ShownOrder,
} from "@t3tools/client-runtime/state/thread-search";
import { foldSearchQuery, rankMessageMatches } from "@t3tools/shared/paletteSearch";
import { findForMessageMatch, openThreadFindOnQuery } from "./chat/threadFindStore";
import {
  threadRuntimeCanArchive,
  type EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/models";
import {
  parseScopedThreadKey,
  scopeProjectRef,
  scopeThreadRef,
  scopedThreadKey,
} from "@t3tools/client-runtime/environment";
import {
  AuthOrchestrationOperateScope,
  type ContextMenuSource,
  type ScopedThreadRef,
  type ThreadId,
} from "@t3tools/contracts";
import { resolveListedAncestorThreadRef } from "@t3tools/client-runtime/state/threads";

import {
  CheckIcon,
  ChevronDownIcon,
  FolderIcon,
  FolderPlusIcon,
  PlusIcon,
  SettingsIcon,
} from "lucide-react";
import {
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";
import { type AnyRouter, type HistoryState, useMatches, useRouter } from "@tanstack/react-router";

import {
  isAtomCommandInterrupted,
  settlePromise,
  squashAtomCommandFailure,
  type AtomCommandResult,
} from "@t3tools/client-runtime/state/runtime";
import { isElectron } from "../env";
import {
  resolveShortcutCommand,
  shortcutLabelForCommand,
  threadJumpCommandForIndex,
  threadJumpIndexFromCommand,
  threadTraversalDirectionFromCommand,
} from "../keybindings";
import { isModelPickerOpen } from "../modelPickerVisibility";
import { isMacPlatform, randomUUID } from "~/lib/utils";
import { readLocalApi } from "../localApi";
import { configuredHostedAppUrl } from "../hostedPairing";
import { useSidebarPendingFileDropStore } from "../sidebarPendingFileDropStore";
import { SidebarFolderDrop } from "./sidebar/SidebarFolderDrop";
import {
  buildProjectGroups,
  groupIconFallbacks,
  memberIconFallbacks,
  pickableProjectGroups,
  selectProjectGroupingSettings,
} from "@t3tools/client-runtime/state/project-grouping";
import {
  buildSidebarProjectPickerEntries,
  projectGroupsSpanEnvironments,
  resolveSidebarProjectScopeKeys,
  getSidebarProjectSettingsKey,
  type SidebarProjectSnapshot,
} from "../sidebarProjectGrouping";
import { resolveProjectExpanded, useUiStateStore } from "../uiStateStore";
import {
  getThreadKeysToDeselectAfterDelete,
  useThreadSelectionStore,
} from "../threadSelectionStore";
import {
  canTurnThreadIntoProject,
  useAcknowledgeThreadWoke,
  useThreadActions,
} from "../hooks/useThreadActions";
import { useHandleNewThread } from "../hooks/useHandleNewThread";
import { useOrderWhileOpen } from "../hooks/useOrderWhileOpen";
import { useProjectPin } from "../hooks/useProjectGroupUpdate";
import { useSidebarProjectGroups } from "../hooks/useSidebarProjectGroups";
import { isCommandPaletteOpen, openCommandPalette } from "../commandPaletteBus";
import { registerAdvanceToNextThread } from "../advanceToNextThread";
import { registerSettleAndAdvance } from "../settleAndAdvance";
import { resolveThreadActionProjectRef, startNewThreadFromContext } from "../lib/chatThreadActions";
import { useClientSettings } from "../hooks/useSettings";
import { useCopyToClipboard } from "../hooks/useCopyToClipboard";
import { useLocalStorage } from "../hooks/useLocalStorage";
import { useNowMinute } from "../hooks/useNowMinute";
import {
  useEnvironmentIdentities,
  useConnectedEnvironmentIds,
  useEnvironmentMachines,
  usePrimaryEnvironmentId,
} from "../state/environments";
import {
  readThreadShell,
  useAllEnvironmentProjectSnapshotsReady,
  useDelegatedUnderParent,
  useProjects,
  useServerConfigs,
  useQuietThreadShells,
} from "../state/entities";
import { environmentPresentations } from "../state/presentation";
import { primaryServerKeybindingsAtom } from "../state/server";
import { environmentProjects } from "../state/projects";
import { threadEnvironment } from "../state/threads";
import { useOlderSettledShelf, useOlderSettledShelfGrowth } from "../state/olderSettledShelf";
import { useThreadSearch } from "../state/queries";
import { threadTriagePermitted, useOrchestrationCommand } from "../state/use-orchestration-command";
import {
  readEnvironmentScope,
  useEnvironmentScope,
  useEnvironmentsWithScope,
} from "../state/session";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { canShareWithGuestAtom } from "./chat/guestShareAvailability";
import { openGuestShareDialog } from "./chat/guestShareDialogState";
import { threadCanStartHandoff } from "@t3tools/client-runtime/state/peerLinks";
import { openThreadWorkspaceDialog, readCanMoveThreadWorkspace } from "../state/threadWorkspace";
import { openThreadHandoffDialog, readCanMoveThreads } from "../state/threadHandoff";
import {
  buildThreadRouteParams,
  resolveActiveThreadRouteRef,
  resolveThreadRouteTarget,
} from "../threadRoutes";
import type { SidebarThreadSummary } from "../types";
import { resolveSidebarRowLayout } from "./sidebar/sidebarRowLayout";
import { cn } from "~/lib/utils";
import { ProjectEnvironmentBadge } from "./ProjectEnvironmentBadge";
import { ProjectRowActions } from "./ProjectComboboxRow";
import {
  buildDraftActionMenuItems,
  buildThreadActionMenuItems,
  canMarkLatestRunUnread,
  isThreadTriageAction,
  threadActionRequiresOperate,
} from "./threadActionMenu.logic";
import {
  applySidebarThreadDrop,
  groupSidebarThreadsByProject,
  sidebarFolderExpansionKeys,
  buildBulkTitleRegenerationContextMenuItem,
  buildBulkUnpinContextMenuItem,
  deleteSelectedThreadEntries,
  ADD_PROJECT_SCOPE_ITEM_VALUE,
  filterSidebarProjectScopeItems,
  isGroupJoinHover,
  isSidebarNestedLinkClick,
  isTrailingDoubleClick,
  orderItemsByPreferredIds,
  planSidebarThreadDrop,
  sidebarGroupItemId,
  sidebarGroupKeyFromItemId,
  reduceSidebarProjectScopeMenuState,
  resolveAdjacentThreadId,
  resolveSidebarSweepKeys,
  groupKeyAtSidebarSlot,
  sidebarMarkerId,
  sidebarSectionAtSlot,
  resolveSidebarDropTarget,
  planSidebarGroupMove,
  resolveSidebarDropVerb,
  resolveSidebarReorderableThreadKeys,
  shouldCreateNewThreadInCurrentProject,
  resolveScopedNewThreadProjectRef,
  shouldNavigateAfterThreadPark,
  sidebarListItemId,
  sidebarThreadKeyAtY,
  useSnoozeWakeClock,
  threadShortcutContext,
  useThreadJumpHintsVisible,
  type SidebarListItem,
  type SidebarSection,
} from "./Sidebar.logic";
import { activeOrderKeyAt, planPinnedReorder } from "@t3tools/client-runtime/state/thread-sort";
import {
  layoutThreadGroups,
  addManualGroup,
  dropManualGroup,
  manualGroupKey,
  manualGroupNameOf,
  planGroupDrop,
  pruneManualGroups,
  pruneUngroupedKeys,
  removeFromManualGroups,
  renameManualGroup,
  suggestGroupName,
  resolveGroupKey,
  toggleCollapsedGroup,
  ungroupedKeysWith,
  ungroupedKeysWithout,
  type ManualThreadGroup,
  type ThreadGroup,
  type ThreadGroupEntry,
} from "@t3tools/client-runtime/state/thread-groups";
import { createSidebarCollisionDetection, sidebarRowsStayPut } from "./Sidebar.drag";
import { SidebarPointerSensor } from "./Sidebar.pointer";
import { createSidebarListMotion } from "./Sidebar.motion";
import { createSidebarShiftGuard } from "./Sidebar.shiftGuard";
import {
  pickSnoozePreset,
  resolveSnoozePresets,
  snoozeWakeLabel,
  type SnoozePreset,
} from "./Sidebar.snooze";
import { ProjectFavicon } from "./ProjectFavicon";
import { deriveProviderEntriesByEnvironment } from "../providerInstances";
import { useStableCallback } from "../hooks/useStableCallback";
import {
  resolveSidebarRouteReveal,
  type SidebarRouteReveal,
  useActiveRowReveal,
} from "./sidebar/routeReveal";
import { stackedThreadToast, toastManager } from "./ui/toast";
import { titleRegenerationToast } from "./threadTitleRegenerationToast";
import { copyThreadReference } from "../lib/copyThreadReference";
import { threadChipCopyTarget } from "@t3tools/client-runtime/thread-reference";
import { Button } from "./ui/button";
import { isProjectPinShortcut, ProjectPinButton } from "./ProjectPinButton";
import { blockConfirmationShortcut, isInsideKeybindingCapture } from "../shortcuts/dispatcher";
import {
  Combobox,
  ComboboxEmpty,
  ComboboxSearchInput,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
  ComboboxTrigger,
  useComboboxFilter,
} from "./ui/combobox";
import { SidebarContent, SidebarGroup, useSidebarMobile } from "./ui/sidebar";
import { SidebarChromeFooter, SidebarChromeHeader } from "./sidebar/SidebarChrome";
import { isSidebarUtilityPage } from "./sidebar/mainAppLocation";
import { onNavigationBlocked } from "../lib/navigationBlockers";
import { SidebarHeaderIconButton, SidebarThreadHeader } from "./sidebar/SidebarThreadHeader";
import { TooltipScrollDismissArea } from "./ui/tooltip";
import {
  composerDraftHasUserContent,
  DraftId,
  useComposerDraftStore,
  usePromotingDraftThreadKeys,
} from "../composerDraftStore";
import { useShownThreadRouteTarget } from "../hooks/useShownThreadRouteTarget";
import {
  SidebarSearchResultRow,
  SortableThreadRow,
  type SidebarProviderEntry,
  type SidebarSweepAction,
} from "./sidebar/SidebarThreadRow";
import {
  draftTerminalLabel,
  SidebarDraftBlock,
  useDraftTerminalLabels,
  useSidebarDrafts,
} from "./sidebar/SidebarDraftBlock";
import {
  SidebarProjectFolderHeader,
  sidebarFolderRowId,
} from "./sidebar/SidebarProjectFolderHeader";
import {
  SidebarDragBoundary,
  SidebarGroupHeader,
  SidebarSectionHeader,
  type SidebarGroupMember,
  SidebarDropZone,
  SidebarSectionPlaceholder,
} from "./sidebar/SidebarListMarkers";

declare module "@tanstack/react-router" {
  interface HistoryState {
    sidebarFileDropId?: string;
  }
}

let nextFileDropNavigationId = 0;

function sameSidebarProviderEntries(
  left: ReadonlyMap<string, SidebarProviderEntry>,
  right: ReadonlyMap<string, SidebarProviderEntry>,
): boolean {
  if (left.size !== right.size) return false;
  for (const [instanceId, entry] of right) {
    const other = left.get(instanceId);
    if (
      other === undefined ||
      other.driverKind !== entry.driverKind ||
      other.enabled !== entry.enabled ||
      other.displayName !== entry.displayName ||
      other.accentColor !== entry.accentColor ||
      other.acpRegistryAgentId !== entry.acpRegistryAgentId ||
      other.acpRegistryIconUrl !== entry.acpRegistryIconUrl ||
      other.models !== entry.models
    ) {
      return false;
    }
  }
  return true;
}

// Resolve providers per environment because default instance ids collide across environments.
export const sidebarProviderEntriesAtom = Atom.make((get) => {
  const providersByEnvironment = get(environmentPresentations.providersByEnvironmentAtom);
  const derived = deriveProviderEntriesByEnvironment(
    [...get(environmentPresentations.serverConfigsAtom)].map(
      ([environmentId, config]) =>
        [environmentId, providersByEnvironment.get(environmentId) ?? [], config.settings] as const,
    ),
  );
  const previous = Option.getOrNull(
    get.self<ReadonlyMap<string, ReadonlyMap<string, SidebarProviderEntry>>>(),
  );
  const next = new Map<string, ReadonlyMap<string, SidebarProviderEntry>>();
  let changed = previous === null || previous.size !== derived.size;
  for (const [environmentId, entries] of derived) {
    const prior = previous?.get(environmentId);
    if (prior !== undefined && sameSidebarProviderEntries(prior, entries)) {
      next.set(environmentId, prior);
    } else {
      next.set(environmentId, entries);
      changed = true;
    }
  }
  return !changed && previous !== null ? previous : next;
}).pipe(Atom.withLabel("sidebar-provider-entries"));

const EMPTY_PROVIDER_ENTRIES: ReadonlyMap<string, SidebarProviderEntry> = new Map();
const EMPTY_THREADS: readonly EnvironmentThreadShell[] = [];
const EMPTY_DRAFT_IDS: readonly DraftId[] = [];

const REVEAL_ROW_CLASS_NAME =
  "flex h-9 w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 text-left text-sm text-sidebar-muted-foreground hover:bg-sidebar-row-hover hover:text-sidebar-foreground aria-disabled:cursor-default";
const SETTLED_SHELF_EXPANDED_KEY = "t3code:sidebar:settled-expanded";
const SNOOZED_SHELF_EXPANDED_KEY = "t3code:sidebar:snoozed-expanded";
const WORKING_SHELF_EXPANDED_KEY = "t3code:sidebar:working-expanded";
const COLLAPSED_GROUPS_KEY = "t3code:sidebar:collapsed-groups:v1";
const MANUAL_GROUPS_KEY = "t3code:sidebar:thread-groups:v1";
const MANUAL_GROUPS_SCHEMA = Schema.Array(
  Schema.Struct({
    id: Schema.String,
    name: Schema.String,
    members: Schema.Array(Schema.String),
  }),
);
const NO_MANUAL_GROUPS: readonly ManualThreadGroup[] = [];
// Threads taken out of the group their title put them in. Stored apart from the
// groups themselves because what it holds is the absence of a membership: the
// group it refers to has no member list to be missing from.
const UNGROUPED_THREADS_KEY = "t3code:sidebar:ungrouped-threads:v1";
const UNGROUPED_THREADS_SCHEMA = Schema.Array(Schema.String);
const NO_UNGROUPED_THREADS: readonly string[] = [];
const COLLAPSED_GROUPS_SCHEMA = Schema.Array(Schema.String);
/** Stable default, so an unfolded sidebar does not re-render on identity. */
const NO_COLLAPSED_GROUPS: readonly string[] = [];
/**
 * Where a row is now.
 *
 * dnd-kit measures its rows once, when the drag starts, and the gap a drop
 * zone opens moves every row below it — so by the second move those rects
 * answer for a list that is no longer on screen.
 */
function sidebarRow(list: HTMLElement | null, id: string): HTMLElement | null {
  return list?.querySelector<HTMLElement>(`[data-drag-id="${CSS.escape(id)}"]`) ?? null;
}

function sidebarRowRect(list: HTMLElement | null, id: string): DOMRect | null {
  return sidebarRow(list, id)?.getBoundingClientRect() ?? null;
}

/**
 * Where a row's slot sits, with no transform in the answer.
 *
 * A rect would carry the transform already on the card, and a transform
 * computed from it chases its own tail. `offsetTop` is layout alone, and the
 * list's own rect turns it back into a viewport position.
 */
function sidebarSlotOrigin(node: HTMLElement): { x: number; y: number } | null {
  const parent = node.offsetParent;
  if (parent === null) return null;
  const parentRect = parent.getBoundingClientRect();
  return { x: parentRect.left + node.offsetLeft, y: parentRect.top + node.offsetTop };
}

type SidebarDropSlot = { readonly id: string; readonly side: "above" | "below" };

/**
 * Which shelf a row sits on, for the maps a group's row is read from. Active
 * and Working are one shelf: they are laid out together, and a group only ever
 * has a row in one of them.
 */
function groupShelfKey(groupKey: string, section: SidebarSection): string {
  const shelf = section === "pinned" || section === "settled" ? section : "live";
  return `${shelf}:${groupKey}`;
}

const EMPTY_GROUP_MEMBERS: readonly SidebarGroupMember[] = [];

const inboxReturns = createInboxReturnTracker();

type SidebarOptimisticDrop = {
  readonly key: string;
  readonly sourceSection: SidebarSection;
  readonly section: "pinned" | "active" | "settled";
  readonly occurredAt: string;
  readonly clearsSnooze: boolean;
  readonly order: readonly string[] | null;
  readonly keysAtDrop: ReadonlyMap<string, string | null>;
  readonly assignedKeys: ReadonlyMap<string, string>;
};

interface SidebarThreadPartitionInput {
  readonly threads: readonly EnvironmentThreadShell[];
  readonly scopedProjectKeys: ReadonlySet<string> | null;
  /** Tasks linked environments run for a listed thread; they show under it. */
  readonly delegatedUnderParent: ReadonlySet<string>;
  readonly serverConfigs: ReadonlyMap<EnvironmentId, EnvironmentServerConfig>;
  readonly connectedEnvironmentIds: readonly EnvironmentId[];
  readonly optimisticDrop: SidebarOptimisticDrop | null;
  readonly workingShelfEnabled: boolean;
  /** Boring mode: folders list active threads by the user's latest message. */
  readonly sortActiveBySend: boolean;
  // Which group a thread belongs to, hand-made groups included, so a group
  // the user composed cohereres and clusters exactly like a ticket's.
  readonly groupKeyOf: (thread: EnvironmentThreadShell) => string | null;
  // Snooze wakes, the queued-turn grace and the Working shelf's exit grace depend
  // on the clock, so the minute tick, the precise snooze-wake tick and the inbox
  // tracker's expiry version are inputs: a new key repartitions.
  readonly clockKey: string;
}

function scrollSidebarToTop(content: HTMLElement | null) {
  content?.closest("[data-slot=scroll-area-viewport]")?.scrollTo({ top: 0 });
}

function threadShellKey(thread: Pick<SidebarThreadSummary, "environmentId" | "id">): string {
  return scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id));
}

function routeThreadOnly(
  threads: readonly EnvironmentThreadShell[],
  routeThreadKey: string | null,
): readonly EnvironmentThreadShell[] {
  if (routeThreadKey === null) return EMPTY_THREADS;
  const routeThread = threads.find((thread) => threadShellKey(thread) === routeThreadKey);
  return routeThread === undefined ? EMPTY_THREADS : [routeThread];
}

// Separate hooks cache maps independently of later Sidebar hooks and preserve dnd-kit inputs.
function useSidebarThreads(input: {
  readonly projectScopeKey: string | null;
  readonly scopedProjectKeys: ReadonlySet<string> | null;
  readonly serverConfigs: ReadonlyMap<EnvironmentId, EnvironmentServerConfig>;
  readonly connectedEnvironmentIds: readonly EnvironmentId[];
  readonly optimisticDrop: SidebarOptimisticDrop | null;
  readonly threads: readonly EnvironmentThreadShell[];
  readonly delegatedUnderParent: ReadonlySet<string>;
  readonly routeRowThreadKey: string | null;
  readonly departingThreadKey: string | null;
  // Set in boring mode: the project groups to fold active threads into, in order.
  readonly folderGroups: readonly SidebarProjectSnapshot[] | null;
  // Keeps folders with no active threads, so a project the user filtered to or pinned can start one.
  readonly keepEmptyFolders: (group: SidebarProjectSnapshot) => boolean;
}) {
  const {
    projectScopeKey,
    scopedProjectKeys,
    serverConfigs,
    connectedEnvironmentIds,
    optimisticDrop,
    threads,
    delegatedUnderParent,
    routeRowThreadKey,
    departingThreadKey,
    folderGroups,
    keepEmptyFolders: keepEmpty,
  } = input;
  const shelfRouteThreadKey = routeRowThreadKey === departingThreadKey ? null : routeRowThreadKey;
  // Folders already separate the work, so boring mode has no Working shelf.
  const workingShelfEnabled =
    useClientSettings((s) => s.sidebarWorkingShelfEnabled) && folderGroups === null;
  const inboxReturnsVersion = useSyncExternalStore(
    inboxReturns.subscribe,
    inboxReturns.getSnapshot,
  );
  const nowMinute = useNowMinute();
  // Minute-quantized clocks would delay second-precise snooze wakes by up to a minute.
  const snoozeWakeClock = useSnoozeWakeClock(threads);
  const [settledShelfExpanded, setSettledShelfExpanded] = useLocalStorage(
    SETTLED_SHELF_EXPANDED_KEY,
    false,
    Schema.Boolean,
  );
  const [snoozedShelfExpanded, setSnoozedShelfExpanded] = useLocalStorage(
    SNOOZED_SHELF_EXPANDED_KEY,
    false,
    Schema.Boolean,
  );
  const [workingShelfExpanded, setWorkingShelfExpanded] = useLocalStorage(
    WORKING_SHELF_EXPANDED_KEY,
    false,
    Schema.Boolean,
  );
  // Shared with the old per-project sidebar, so folders keep their open state.
  const projectExpandedById = useUiStateStore((store) => store.projectExpandedById);
  const setProjectExpanded = useUiStateStore((store) => store.setProjectExpanded);
  const [showAllFolderKeys, setShowAllFolderKeys] = useState<ReadonlySet<string>>(() => new Set());
  const [settledTail, setSettledTail] = useState({
    scopeKey: projectScopeKey,
    count: THREAD_LIST_SETTLED_INITIAL_COUNT,
  });
  if (settledTail.scopeKey !== projectScopeKey) {
    setSettledTail({ scopeKey: projectScopeKey, count: THREAD_LIST_SETTLED_INITIAL_COUNT });
  }
  const settledVisibleCount =
    settledTail.scopeKey === projectScopeKey
      ? settledTail.count
      : THREAD_LIST_SETTLED_INITIAL_COUNT;

  const [storedManualGroups, setManualGroups] = useLocalStorage(
    MANUAL_GROUPS_KEY,
    NO_MANUAL_GROUPS,
    MANUAL_GROUPS_SCHEMA,
  );
  const [storedUngroupedThreads, setUngroupedThreads] = useLocalStorage(
    UNGROUPED_THREADS_KEY,
    NO_UNGROUPED_THREADS,
    UNGROUPED_THREADS_SCHEMA,
  );
  // A thread deleted or archived elsewhere leaves its key behind; drop it, and
  // the group it empties, before anything reads membership.
  const liveThreadKeys = new Set(threads.map(threadShellKey));
  const manualGroups = pruneManualGroups(storedManualGroups, liveThreadKeys);
  const ungroupedThreads = pruneUngroupedKeys(storedUngroupedThreads, liveThreadKeys);
  const ungroupedThreadKeys = new Set(ungroupedThreads);
  // Boring mode's project folders already group the work, and a ticket spans projects.
  const groupKeyOf = (thread: EnvironmentThreadShell) =>
    folderGroups !== null
      ? null
      : resolveGroupKey({
          manualGroups,
          ungroupedThreadKeys,
          threadKey: threadShellKey(thread),
          title: thread.title,
        });
  const groupNameOf = (key: string) => manualGroupNameOf(manualGroups, key) ?? key;
  const partition = partitionSidebarThreads({
    threads,
    scopedProjectKeys,
    delegatedUnderParent,
    serverConfigs,
    connectedEnvironmentIds,
    optimisticDrop,
    workingShelfEnabled,
    sortActiveBySend: folderGroups !== null,
    groupKeyOf,
    clockKey: `${nowMinute}:${snoozeWakeClock}:${inboxReturnsVersion}`,
  });

  const { pinnedThreads, activeThreads, workingThreads, snoozedThreads, settledThreads } =
    partition;
  // Older settled threads load in pages; the shelf lists them only as far as they are loaded.
  const olderSettledShelf = useOlderSettledShelf({
    scopes: resolveOlderSettledScopes({
      environmentIds: [...serverConfigs.keys()],
      scopedProjectKeys,
    }),
    expanded: settledShelfExpanded,
    visibleCount: settledVisibleCount,
  });
  const shelves = deriveThreadListShelves({
    workingThreads,
    snoozedThreads,
    settledThreads,
    workingShelfExpanded,
    snoozedShelfExpanded,
    settledShelfExpanded,
    workingRouteThreadKey: routeRowThreadKey,
    parkedRouteThreadKey: shelfRouteThreadKey,
    settledLimit: settledVisibleCount,
    isListedSettled: olderSettledShelf.isListed,
    unloadedSettledCount: olderSettledShelf.unloadedCount(partition.visibleThreads),
  });
  useOlderSettledShelfGrowth(olderSettledShelf, shelves.listedSettledThreads);
  const {
    settledCount,
    hiddenSettledCount,
    renderedSettledThreads: renderedSettledRows,
    visibleSnoozedThreads,
    visibleWorkingThreads,
  } = shelves;
  // Folding is per group, not per section, so a group stays folded as its
  // threads move between Active and Working.
  const [collapsedGroups, setCollapsedGroups] = useLocalStorage(
    COLLAPSED_GROUPS_KEY,
    NO_COLLAPSED_GROUPS,
    COLLAPSED_GROUPS_SCHEMA,
  );
  const layoutOf = (
    sections: readonly (readonly EnvironmentThreadShell[])[],
    collapsed: ReadonlySet<string> | ((key: string) => boolean),
  ) =>
    layoutThreadGroups({
      sections,
      groupKeyOf,
      nameOf: groupNameOf,
      collapsed,
      // Kept as an entry, not as a row: a fold takes the open thread with the
      // rest of its group — its row would repeat the title the group's own row
      // already carries — but traversal still has to have somewhere to start.
      keepThread: (thread) => threadShellKey(thread) === routeRowThreadKey,
    });
  // A shelf holds what has been put away, so a group keeps to one row there
  // until it is opened on that shelf: `collapsedGroups` names the inbox's
  // folds, and a shelf's entries name its unfolds instead.
  const shelfFold = (section: "pinned" | "settled" | "snoozed") => (key: string) =>
    !collapsedGroups.includes(`${section}:${key}`);
  // One pass per shelf, so a group's row only appears where two of its threads
  // actually are: a lone member of a ticket is just a thread.
  const [activeEntries = [], workingEntries = []] = layoutOf(
    [activeThreads, visibleWorkingThreads],
    new Set(collapsedGroups),
  );
  const [pinnedEntries = []] = layoutOf([pinnedThreads], shelfFold("pinned"));
  const [settledEntries = []] = layoutOf([renderedSettledRows], shelfFold("settled"));
  const [snoozedEntries = []] = layoutOf([visibleSnoozedThreads], shelfFold("snoozed"));
  const threadsOf = (entries: readonly ThreadGroupEntry<EnvironmentThreadShell>[]) =>
    entries.flatMap((entry) => (entry.kind === "thread" ? [entry.thread] : []));
  const renderedActiveThreads = threadsOf(activeEntries);
  const renderedWorkingThreads = threadsOf(workingEntries);
  const renderedPinnedThreads = threadsOf(pinnedEntries);
  const renderedSettledThreads = threadsOf(settledEntries);
  const renderedSnoozedThreads = threadsOf(snoozedEntries);
  // Both names a fold can go under: the inbox folds by group, a shelf unfolds
  // by group *and* shelf, and the prune must keep whichever is on screen.
  const liveGroupKeys = new Set([
    ...[...activeEntries, ...workingEntries].flatMap((entry) =>
      entry.kind === "group" ? [entry.group.key] : [],
    ),
    ...pinnedEntries.flatMap((entry) =>
      entry.kind === "group" ? [`pinned:${entry.group.key}`] : [],
    ),
    ...settledEntries.flatMap((entry) =>
      entry.kind === "group" ? [`settled:${entry.group.key}`] : [],
    ),
    ...snoozedEntries.flatMap((entry) =>
      entry.kind === "group" ? [`snoozed:${entry.group.key}`] : [],
    ),
  ]);
  // Folded rows stay out of the ordered list like a collapsed shelf's: selection,
  // sweeps, jump hints and traversal must not reach a hidden row. Fold pruning uses
  // every foldable group, not rows: a project filter hides a group's row while its
  // threads remain, and pruning against rows would forget that fold.
  const foldableGroupKeys = new Set(
    threads.flatMap((thread) => {
      const key = groupKeyOf(thread);
      return key === null ? [] : [key, `pinned:${key}`, `settled:${key}`, `snoozed:${key}`];
    }),
  );
  const projectFolders =
    folderGroups === null
      ? null
      : groupSidebarThreadsByProject(folderGroups, activeThreads, keepEmpty).map((folder) => {
          const collapsed = !resolveProjectExpanded(
            projectExpandedById,
            sidebarFolderExpansionKeys(folder.group),
          );
          const showAll = !collapsed && showAllFolderKeys.has(folder.group.projectKey);
          // A closed folder previews nothing; either way the open thread stays listed.
          const previewCount = collapsed ? 0 : PROJECT_FOLDER_PREVIEW_COUNT;
          const tail = folder.threads.slice(previewCount);
          const hidden = tail.filter((thread) => threadShellKey(thread) !== routeRowThreadKey);
          const listsAll = showAll || hidden.length === 0;
          return {
            group: folder.group,
            collapsed,
            threads: listsAll
              ? folder.threads
              : [
                  ...folder.threads.slice(0, previewCount),
                  ...routeThreadOnly(tail, routeRowThreadKey),
                ],
            hiddenThreads: listsAll ? EMPTY_THREADS : hidden,
            canShowLess: showAll && hidden.length > 0,
          };
        });
  const orderedThreads = [
    ...renderedPinnedThreads,
    ...(projectFolders === null
      ? renderedActiveThreads
      : projectFolders.flatMap((folder) => folder.threads)),
    ...renderedWorkingThreads,
    ...renderedSnoozedThreads,
    ...renderedSettledThreads,
  ];
  const sectionByThreadKey = new Map<string, SidebarSection>();
  for (const [list, section] of [
    [pinnedThreads, "pinned"],
    [activeThreads, "active"],
    [workingThreads, "working"],
    [snoozedThreads, "snoozed"],
    [settledThreads, "settled"],
  ] as const) {
    for (const thread of list) sectionByThreadKey.set(threadShellKey(thread), section);
  }
  return {
    ...partition,
    threads,
    searchableThreads: [
      ...pinnedThreads,
      ...activeThreads,
      ...workingThreads,
      ...snoozedThreads,
      ...settledThreads,
    ],
    settledCount,
    olderSettledShelf,
    hiddenSettledCount,
    showMoreSettled: () =>
      setSettledTail((current) => ({
        scopeKey: current.scopeKey,
        count: current.count + THREAD_LIST_SETTLED_PAGE_COUNT,
      })),
    settledShelfExpanded,
    toggleSettledShelf: () => setSettledShelfExpanded((value) => !value),
    snoozedShelfExpanded,
    toggleSnoozedShelf: () => setSnoozedShelfExpanded((value) => !value),
    workingShelfExpanded,
    toggleWorkingShelf: () => setWorkingShelfExpanded((value) => !value),
    projectFolders,
    toggleProjectFolder: (group: SidebarProjectSnapshot) => {
      const keys = sidebarFolderExpansionKeys(group);
      setProjectExpanded(keys, !resolveProjectExpanded(projectExpandedById, keys));
    },
    toggleProjectFolderShowAll: (projectKey: string) =>
      setShowAllFolderKeys((current) => {
        const next = new Set(current);
        if (!next.delete(projectKey)) next.add(projectKey);
        return next;
      }),
    renderedSettledThreads,
    visibleWorkingThreads,
    pinnedEntries,
    activeEntries,
    workingEntries,
    settledEntries,
    snoozedEntries,
    manualGroups,
    setManualGroups,
    setUngroupedThreads,
    groupKeyOf,
    // Every live thread a group holds, which a folded group's rows cannot
    // answer: a group read from titles keeps no membership of its own, and the
    // rows that would stand for it are the ones folding hides.
    membersOfGroup: (groupKey: string) =>
      threads
        .filter((thread) => groupKeyOf(thread) === groupKey)
        .map((thread) => ({ key: threadShellKey(thread), title: thread.title })),
    liveGroupKeys,
    renderedActiveThreads,
    renderedWorkingThreads,
    toggleGroup: (groupKey: string) =>
      setCollapsedGroups((current) => toggleCollapsedGroup(current, groupKey, foldableGroupKeys)),
    orderedThreadKeys: orderedThreads.map(threadShellKey),
    threadByKey: new Map(orderedThreads.map((thread) => [threadShellKey(thread), thread] as const)),
    // Ordering reaches rows the screen does not: a folded group's members hold
    // their place in the inbox, so a drop has to be able to write their keys.
    threadByAnyKey: new Map(
      [
        ...pinnedThreads,
        ...activeThreads,
        ...workingThreads,
        ...snoozedThreads,
        ...settledThreads,
      ].map((thread) => [threadShellKey(thread), thread] as const),
    ),
    settledThreadKeys: new Set(settledThreads.map(threadShellKey)),
    snoozedThreadKeys: new Set(snoozedThreads.map(threadShellKey)),
    sectionByThreadKey,
    pinnedKeys: pinnedThreads.map(threadShellKey),
    activeKeys: activeThreads.map(threadShellKey),
    pinnedKeysById: new Map(
      threads.map((thread) => [threadShellKey(thread), thread.pinOrderKey ?? null] as const),
    ),
    activeKeysById: new Map([
      ...threads.map((thread) => [threadShellKey(thread), thread.activeOrderKey ?? null] as const),
      ...activeThreads.map(
        (thread) =>
          [
            threadShellKey(thread),
            workingShelfEnabled
              ? inboxThreadSortKey(thread, partition.inboxReturnAt(thread))
              : activeThreadSortKey(thread),
          ] as const,
      ),
    ]),
  };
}

/** A status that is a request to the user rather than progress. */
function threadWantsAnAnswer(thread: EnvironmentThreadShell): boolean {
  const status = resolveThreadListRowStatus(thread);
  return (
    status === "approval" ||
    status === "input" ||
    status === "request" ||
    status === "failed" ||
    status === "limited"
  );
}

function partitionSidebarThreads(input: SidebarThreadPartitionInput) {
  const {
    threads,
    scopedProjectKeys,
    delegatedUnderParent,
    serverConfigs,
    optimisticDrop,
    workingShelfEnabled,
    sortActiveBySend,
  } = input;
  const preciseNow = new Date().toISOString();
  const inboxObservation = inboxReturns.observe(workingShelfEnabled ? threads : null);
  // Availability gates dragging only; sorting stays consistent across clients.
  const partition = partitionThreadList({
    threads,
    now: preciseNow,
    scopedProjectKeys,
    delegatedUnderParent,
    snoozeEnvironmentIds: serverConfigs,
    settlementEnvironmentIds: serverConfigs,
    workingShelfEnabled,
    sortActiveBySend,
    groupKeyOf: input.groupKeyOf,
    needsAttention: threadWantsAnAnswer,
    isWorking: inboxObservation.isWorking,
    inboxReturnAt: inboxObservation.returnedAt,
    overrideThread:
      optimisticDrop === null
        ? undefined
        : (thread, threadKey) => {
            if (optimisticDrop.key !== threadKey) return null;
            const projected = applySidebarThreadDrop(
              thread,
              optimisticDrop.section,
              optimisticDrop.occurredAt,
              optimisticDrop.assignedKeys.get(threadKey),
            );
            const section: SidebarSection =
              optimisticDrop.section === "pinned"
                ? "pinned"
                : optimisticDrop.section === "settled"
                  ? "settled"
                  : workingShelfEnabled && isThreadWorking(projected)
                    ? "working"
                    : "active";
            return {
              section,
              thread: optimisticDrop.clearsSnooze
                ? projected
                : { ...projected, snoozedAt: thread.snoozedAt, snoozedUntil: thread.snoozedUntil },
            };
          },
  });
  const draggableThreadKeys = resolveSidebarReorderableThreadKeys({
    threads: partition.visibleThreads,
    serverConfigs,
    connectedEnvironmentIds: input.connectedEnvironmentIds,
  });
  return {
    pinnedThreads:
      optimisticDrop?.section !== "pinned" || optimisticDrop.order === null
        ? partition.pinnedThreads
        : orderItemsByPreferredIds({
            items: partition.pinnedThreads,
            preferredIds: optimisticDrop.order,
            getId: threadShellKey,
          }),
    draggableThreadKeys,
    activeThreads:
      optimisticDrop?.section !== "active" || optimisticDrop.order === null
        ? partition.activeThreads
        : orderItemsByPreferredIds({
            items: partition.activeThreads,
            preferredIds: optimisticDrop.order,
            getId: threadShellKey,
          }),
    workingThreads: partition.workingThreads,
    snoozedThreads: partition.snoozedThreads,
    settledThreads: partition.settledThreads,
    visibleThreads: partition.visibleThreads,
    snoozeNow: preciseNow,
    inboxReturnAt: inboxObservation.returnedAt,
  };
}

function isOptimisticDropReleased(input: {
  readonly optimisticDrop: SidebarOptimisticDrop;
  readonly threads: readonly EnvironmentThreadShell[];
  readonly pinnedKeys: readonly string[];
  readonly activeKeys: readonly string[];
  readonly now: string;
}): boolean {
  const { optimisticDrop, threads, pinnedKeys, activeKeys, now } = input;
  const canonicalByKey = new Map(
    threads.map((thread) => [
      scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
      thread,
    ]),
  );
  const thread = canonicalByKey.get(optimisticDrop.key);
  if (thread === undefined || thread.archivedAt !== null) {
    return true;
  }
  const canonicalSection = effectiveSnoozed(thread, { now })
    ? "snoozed"
    : thread.settledOverride === "settled"
      ? "settled"
      : thread.pinnedAt != null
        ? "pinned"
        : "active";
  if (
    canonicalSection !== optimisticDrop.sourceSection &&
    canonicalSection !== optimisticDrop.section
  ) {
    return true;
  }
  if (optimisticDrop.order === null) {
    // Settle emits unpin/unsnooze too; hold projected fields and sort times until the whole move completes.
    if (
      canonicalSection === optimisticDrop.section &&
      thread.pinnedAt == null &&
      (!optimisticDrop.clearsSnooze || thread.snoozedUntil == null)
    ) {
      return true;
    }
    return false;
  }
  if (canonicalSection !== optimisticDrop.section) return false;
  if (optimisticDrop.clearsSnooze && thread.snoozedUntil != null) return false;
  const destinationKeys = optimisticDrop.section === "pinned" ? pinnedKeys : activeKeys;
  const canonicalDestination = destinationKeys.flatMap((key) => {
    const canonical = canonicalByKey.get(key);
    return canonical === undefined ? [] : [canonical];
  });
  const keyByThread = new Map(
    canonicalDestination.map((thread) => [
      scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
      (optimisticDrop.section === "pinned" ? thread.pinOrderKey : thread.activeOrderKey) ?? null,
    ]),
  );
  const heldOrder = optimisticDrop.order;
  const heldKeys = new Set(heldOrder);
  const membershipChanged =
    destinationKeys.length !== heldOrder.length ||
    destinationKeys.some((key) => !heldKeys.has(key));
  const foreignKeyLanded = destinationKeys.some((threadKey) => {
    const currentKey = keyByThread.get(threadKey) ?? null;
    if (currentKey === (optimisticDrop.keysAtDrop.get(threadKey) ?? null)) return false;
    return currentKey !== optimisticDrop.assignedKeys.get(threadKey);
  });
  const allAssignmentsLanded = [...optimisticDrop.assignedKeys].every(
    ([threadKey, orderKey]) => keyByThread.get(threadKey) === orderKey,
  );
  return membershipChanged || foreignKeyLanded || allAssignmentsLanded;
}

// Build maps in a hook so the compiler can prove they are frozen and cache them.
function useSidebarLookups() {
  const gt = useGT();
  const projects = useProjects();
  const environments = useEnvironmentIdentities();
  const serverConfigs = useServerConfigs();
  const providerEntriesByEnvironment = useAtomValue(sidebarProviderEntriesAtom);
  const projectGroups = useSidebarProjectGroups();
  const groupingSettings = useClientSettings(selectProjectGroupingSettings);
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const environmentLabelById = new Map(
    environments.map((environment) => [environment.environmentId, environment.label] as const),
  );
  const projectByKey = new Map(
    projects.map((project) => [`${project.environmentId}:${project.id}`, project] as const),
  );
  const projectDisplayNameByKey = new Map(
    projectGroups.flatMap((group) =>
      group.memberProjectRefs.map(
        (project) => [`${project.environmentId}:${project.projectId}`, group.displayName] as const,
      ),
    ),
  );
  const projectGroupByScopeKey = new Map(
    projectGroups.map((project) => [project.projectKey, project] as const),
  );
  // Built from projects alone, not the sidebar's groups, which are rebuilt on every thread update
  // and would hand every row new arrays.
  const projectIconFallbacksByKey = new Map(
    buildProjectGroups({
      projects,
      settings: groupingSettings,
      preferredEnvironmentId: primaryEnvironmentId,
      groupScratchProjects: true,
    }).flatMap((group) => {
      const members = group.members.map((member) => member.project);
      return members.flatMap((member) => {
        const fallbacks = memberIconFallbacks(members, group.representative, member);
        return fallbacks.length > 0
          ? [[`${member.environmentId}:${member.id}`, fallbacks] as const]
          : [];
      });
    }),
  );
  const projectScopeItems = [
    { value: ADD_PROJECT_SCOPE_ITEM_VALUE, label: gt`Add project` },
    { value: "all", label: gt`All projects` },
    ...pickableProjectGroups(projectGroups).map((project) => ({
      value: project.projectKey,
      label: project.displayName,
    })),
  ];
  return {
    projects,
    serverConfigs,
    projectGroups,
    environmentLabelById,
    providerEntriesByEnvironment,
    projectByKey,
    projectDisplayNameByKey,
    projectGroupByScopeKey,
    projectIconFallbacksByKey,
    projectScopeItems,
  };
}

function ProjectScopeRowIcon(props: { isSelected: boolean; children: ReactNode }) {
  return (
    <span className="relative flex shrink-0">
      {props.children}
      {props.isSelected ? (
        <span className="pointer-events-none absolute -right-1 -bottom-1 grid size-3 place-items-center rounded-full bg-primary ring-2 ring-popover">
          <CheckIcon className="size-2 text-primary-foreground" strokeWidth={4} aria-hidden />
        </span>
      ) : null}
    </span>
  );
}

function canOperateThreads(
  threads: ReadonlyArray<Pick<SidebarThreadSummary, "environmentId">>,
  triage = false,
): boolean {
  return threads.every((thread) =>
    triage
      ? threadTriagePermitted(thread.environmentId)
      : readEnvironmentScope(thread.environmentId, AuthOrchestrationOperateScope),
  );
}

function checkThreadOperations(
  threads: ReadonlyArray<Pick<SidebarThreadSummary, "environmentId">>,
  triage = false,
): boolean {
  if (canOperateThreads(threads, triage)) return true;
  toastManager.add({
    type: "error",
    title: m(msg("Thread action unavailable")),
    description: m(msg("This connection cannot change one or more selected threads.")),
  });
  return false;
}

const SIDEBAR_DRAG_DISTANCE = 6;

// dnd-kit's 20% edge zone at full speed runs the list away while the pointer rests near the bottom.
const SIDEBAR_AUTO_SCROLL: AutoScrollOptions = { threshold: { x: 0, y: 0.05 }, acceleration: 3 };

const threadSearchResultId = (index: number) => `sidebar-thread-search-result-${index}`;

// Continuations that outlive a render read the open thread from the router.
function readRouteThreadKey(router: AnyRouter): string | null {
  const target = resolveThreadRouteTarget(router.state.matches.at(-1)?.params ?? {});
  const draft =
    target?.kind === "draft"
      ? useComposerDraftStore.getState().getDraftSession(target.draftId)
      : null;
  const ref = resolveActiveThreadRouteRef(target, draft);
  return ref === null ? null : scopedThreadKey(ref);
}

export default function Sidebar({ routeReveal }: { routeReveal: SidebarRouteReveal }) {
  const gt = useGT();
  const messages = useMessages();
  const {
    projects,
    serverConfigs,
    projectGroups,
    environmentLabelById,
    providerEntriesByEnvironment,
    projectByKey,
    projectDisplayNameByKey,
    projectGroupByScopeKey,
    projectIconFallbacksByKey,
    projectScopeItems: lookupProjectScopeItems,
  } = useSidebarLookups();
  const delegatedUnderParent = useDelegatedUnderParent();
  const router = useRouter();
  const { isMobile, setOpenMobile } = useSidebarMobile();
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const confirmThreadDelete = useClientSettings((s) => s.confirmThreadDelete);
  const confirmThreadArchive = useClientSettings((s) => s.confirmThreadArchive);
  const timestampFormat = useClientSettings((s) => s.timestampFormat);
  const projectGroupingSettings = useClientSettings(selectProjectGroupingSettings);
  const {
    settleThread,
    unsettleThread,
    snoozeThread,
    unsnoozeThread,
    pinThread,
    unpinThread,
    confirmAndUnpinThread,
    setThreadAutoSettle,
    turnThreadIntoProject,
    reorderPinnedThread,
    reorderActiveThread,
    markThreadUnread,
    archiveThread,
    deleteThread,
  } = useThreadActions();
  const updateThreadMetadata = useOrchestrationCommand(threadEnvironment.updateMetadata, {
    reportFailure: false,
  });
  const regenerateThreadTitle = useOrchestrationCommand(threadEnvironment.regenerateTitle, {
    reportFailure: false,
  });
  const { copyToClipboard: copyPathToClipboard } = useCopyToClipboard<{ path: string }>({
    onError: (error) => {
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: gt`Failed to copy path`,
          description: thrownErrorMessage(error, m) ?? gt`An error occurred.`,
        }),
      );
    },
  });
  const { copyToClipboard: copyBranchToClipboard } = useCopyToClipboard<{ branch: string }>({
    target: {
      target: "branch name",
      unavailableMessage: msg("Clipboard API is unavailable while copying branch name."),
      failureMessage: msg("Failed to copy branch name to the clipboard."),
    },
    onError: (error) => {
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: gt`Failed to copy branch`,
          description: thrownErrorMessage(error, m) ?? gt`An error occurred.`,
        }),
      );
    },
  });
  const { copyToClipboard: copyThreadIdToClipboard } = useCopyToClipboard<{ threadId: ThreadId }>({
    onError: (error) => {
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: gt`Failed to copy thread ID`,
          description: thrownErrorMessage(error, m) ?? gt`An error occurred.`,
        }),
      );
    },
  });
  const boringSidebarEnabled = useClientSettings((settings) => settings.boringSidebarEnabled);
  const folderRowsMultiline = useClientSettings((settings) => settings.boringSidebarMultilineRows);
  const storedRowLayout = useClientSettings((settings) => settings.sidebarRowLayout);
  const newThreadContext = useHandleNewThread();
  // Row callbacks capture only the handler; the rest of the context changes with the route.
  const { handleNewThread } = newThreadContext;
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const clearSelection = useThreadSelectionStore((s) => s.clearSelection);
  const toggleThreadSelection = useThreadSelectionStore((s) => s.toggleThread);
  const rangeSelectTo = useThreadSelectionStore((s) => s.rangeSelectTo);
  const acknowledgeWoke = useAcknowledgeThreadWoke();
  // A Settings or Usage modal keeps the thread behind it current.
  const routeTarget = useShownThreadRouteTarget().shownTarget;
  // Read matches, not location, so this agrees with the params routeTarget reads.
  const routeUtilityPathname = useMatches({
    select: (matches) =>
      matches.find((match) => isSidebarUtilityPage(match.pathname))?.pathname ?? null,
  });
  const routeDraftThread = useComposerDraftStore((store) =>
    routeTarget?.kind === "draft" ? store.getDraftSession(routeTarget.draftId) : null,
  );
  const routeDraftRedirect = useComposerDraftStore((store) =>
    routeTarget?.kind === "draft" ? store.getPromotedDraftRedirect(routeTarget.draftId) : null,
  );
  const environmentMachineById = useEnvironmentMachines();
  const projectGroupsRef = useRef(projectGroups);
  const persistedProjectScopeKeys = useUiStateStore((store) => store.sidebarProjectScopeKeys);
  const setPersistedProjectScopeKeys = useUiStateStore((store) => store.setSidebarProjectScopeKeys);
  const [projectScopeMenuState, dispatchProjectScopeMenu] = useReducer(
    reduceSidebarProjectScopeMenuState,
    { open: false, query: "" },
  );
  const projectScopeFilter = useComboboxFilter();
  const allProjectSnapshotsReady = useAllEnvironmentProjectSnapshotsReady();
  const allProjectConfigsReady = useAtomValue(environmentProjects.projectConfigsReadyAtom);
  // Safari may click after Ctrl+click opens settings; suppress that selection until the picker reopens.
  const suppressNextScopeChangeRef = useRef(false);
  const highlightedProjectScopeKeyRef = useRef<string | null>(null);
  // Hold dropped rows until server placement is confirmed; block another pickup from replacing the hold.
  const [optimisticDrop, setOptimisticDrop] = useState<SidebarOptimisticDrop | null>(null);
  const threadSearchInputRef = useRef<HTMLInputElement>(null);
  const [threadSearchQuery, setThreadSearchQuery] = useState("");
  const [searchHighlightKey, setSearchHighlightKey] = useState<string | null>(null);
  const [scrollActiveSearchResult, setScrollActiveSearchResult] = useState(true);
  const connectedEnvironmentIds = useConnectedEnvironmentIds();
  const queuePendingFileDrop = useSidebarPendingFileDropStore((s) => s.queuePendingFileDrop);
  const clearPendingFileDrop = useSidebarPendingFileDropStore((s) => s.clearPendingFileDrop);
  const [renamingThreadRef, setRenamingThreadRef] = useState<ScopedThreadRef | null>(null);
  const canOperateRenamingThread = useEnvironmentScope(
    renamingThreadRef?.environmentId ?? null,
    AuthOrchestrationOperateScope,
  );
  // Losing operate access cancels the rename without committing the title, so
  // the editor does not return and take focus when access comes back.
  if (renamingThreadRef !== null && !canOperateRenamingThread) setRenamingThreadRef(null);
  const renamingThreadKey =
    renamingThreadRef !== null && canOperateRenamingThread
      ? scopedThreadKey(renamingThreadRef)
      : null;
  const [renamingTitle, setRenamingTitle] = useState("");
  const renamingOriginalTitleRef = useRef("");
  // A group is named the moment it is made: its row opens straight into its
  // own rename, the way a new thread's title is edited in place.
  const [renamingGroupKey, setRenamingGroupKey] = useState<string | null>(null);
  const settlingThreadKeysRef = useRef(new Set<string>());
  const threadListRef = useRef<HTMLUListElement | null>(null);
  const searchResultsListRef = useRef<HTMLUListElement | null>(null);
  const sidebarContentRef = useRef<HTMLDivElement | null>(null);
  const listMotionRef = useRef<ReturnType<typeof createSidebarListMotion> | null>(null);
  const shiftGuardRef = useRef<ReturnType<typeof createSidebarShiftGuard> | null>(null);
  const [dragState, setDragState] = useState<{
    readonly activeKey: string;
    readonly activeSection: SidebarSection;
    readonly occurredAt: string;
    readonly activationY: number | null;
    readonly targetSection: SidebarSection | null;
    // The row this drag would join, when it hovers the middle of one rather
    // than the space between two.
    readonly joinTargetId: string | null;
    // The row the drop lands against, and on which side of it, so the list can
    // show where the release would put the row instead of leaving it to be
    // guessed from the gap that opens.
    readonly insertAnchor: { readonly id: string; readonly side: "above" | "below" } | null;
    readonly contextDrag: boolean;
  } | null>(null);
  const dragSensorRef = useRef<SidebarPointerSensor | null>(null);
  // The sensor's own pointer position. dnd-kit's delta folds in scrolling, and
  // the dragged card is clamped by a modifier, so neither answers "where is the
  // hand" — which is the only thing a drop decision should be read from.
  const pointerRef = useRef<{ x: number; y: number } | null>(null);
  // Where inside the row the hand took hold of it, so the card can hang from
  // that same point for the whole gesture.
  const grabOffsetRef = useRef<{ x: number; y: number } | null>(null);
  // The open gaps, as `restingY` last measured them. Nothing moves within one
  // step of the gesture, so both entry points below drop it and re-measure.
  const restingGapsRef = useRef<ReadonlyArray<{ top: number; height: number }> | null>(null);
  const contextDragKeyRef = useRef<string | null>(null);
  const dragScrollRef = useRef<{ readonly viewport: Element; readonly top: number } | null>(null);
  // A group's row answers for no thread, so what the ghost says is settled
  // when the drag starts rather than looked up per move.
  const dragGhostLabelRef = useRef<{ title: string; count: number } | null>(null);
  const [actionSweep, setActionSweep] = useState<{
    action: SidebarSweepAction;
    keys: ReadonlySet<string>;
  } | null>(null);
  const snoozingThreadKeysRef = useRef(new Set<string>());
  const removeFromSelection = useThreadSelectionStore((s) => s.removeFromSelection);
  const openAddProjectCommandPalette = () => {
    if (isMobile) setOpenMobile(false);
    openCommandPalette({ open: "add-project" });
  };
  const routeThreadRef = resolveActiveThreadRouteRef(
    routeTarget,
    routeDraftThread,
    routeDraftRedirect,
  );
  const routeThreadKey = routeThreadRef ? scopedThreadKey(routeThreadRef) : null;

  // A selection made under one scope can hold threads the next scope hides.
  // The viewport outlives the scope and does not anchor, so a new list starts at the top.
  const setProjectScopeKeys = (keys: readonly string[]) => {
    clearSelection();
    setPersistedProjectScopeKeys(keys);
    scrollSidebarToTop(sidebarContentRef.current);
  };
  // A scope whose project is gone reads as all projects once every snapshot has
  // loaded. The stored keys are left alone, so the scope returns with its project.
  // An archived project's scope reads as all projects, matching the menu.
  const scopeGroups = pickableProjectGroups(projectGroups);
  const archivedProjectKeys = new Set(
    projectGroups.filter((project) => project.archived).map((project) => project.projectKey),
  );
  const chosenProjectScopeKeys = resolveSidebarProjectScopeKeys({
    groups: projectGroups,
    keys: persistedProjectScopeKeys,
    settings: projectGroupingSettings,
    canClearMissingScope: allProjectSnapshotsReady && allProjectConfigsReady,
  }).filter((key) => !archivedProjectKeys.has(key));
  const chosenProjectGroups = scopeGroups.filter((project) =>
    chosenProjectScopeKeys.includes(project.projectKey),
  );
  const chosenScopeProjectKeys =
    chosenProjectGroups.length === 0
      ? null
      : new Set(
          chosenProjectGroups.flatMap((project) =>
            project.memberProjectRefs.map(
              (projectRef) => `${projectRef.environmentId}:${projectRef.projectId}`,
            ),
          ),
        );
  const isSearchingThreads = threadSearchQuery.trim().length > 0;
  const threads = useQuietThreadShells(isSearchingThreads);
  const promotingDraftThreadKeys = usePromotingDraftThreadKeys();
  const listedThreads =
    promotingDraftThreadKeys.length === 0
      ? threads
      : threads.map((thread) =>
          promotingDraftThreadKeys.includes(threadShellKey(thread))
            ? asLaunchingThread(thread)
            : thread,
        );
  const routeRowThreadKey =
    routeThreadRef === null
      ? null
      : scopedThreadKey(resolveListedAncestorThreadRef(routeThreadRef, threads));
  // The open draft's first send names its thread in place; a finalized draft reached by
  // navigation resolves through its redirect instead, and still reveals.
  const routeKeyInPlace = routeDraftThread?.promotedTo != null;
  // An unsent draft or a utility page such as Pull Requests lists no row but is
  // still a route, so returning to the previous thread counts as a new route;
  // null is left for Settings' gap.
  const routeRevealKey =
    routeRowThreadKey ??
    (routeTarget?.kind === "draft"
      ? `draft:${routeTarget.draftId}`
      : routeUtilityPathname === null
        ? null
        : `page:${routeUtilityPathname}`);

  // History, the palette and links can open a thread the scope hides or the list
  // scrolled away; a remount starts at the top, so each mount scrolls to the open
  // thread once. Render decides the widening, so the first frame of the new route
  // already lists the row; the active row's ref callback scrolls to it.
  const { widensScope: revealWidensScope } = resolveSidebarRouteReveal({
    reveal: routeReveal,
    routeKey: routeRevealKey,
    routeKeyInPlace,
    isSearching: isSearchingThreads,
    scopedProjectKeys: chosenScopeProjectKeys,
    delegatedUnderParent,
    // An unsent draft's key names no thread, so it never scans the list.
    findThread: (key) =>
      key === routeRowThreadKey
        ? threads.find((candidate) => threadShellKey(candidate) === key)
        : undefined,
  });
  const projectScopeKeys = revealWidensScope ? [] : chosenProjectScopeKeys;
  const projectScopeKey = projectScopeKeys.length === 0 ? null : projectScopeKeys.join("\n");
  const toggleProjectScopeKey = (key: string) =>
    setProjectScopeKeys(
      projectScopeKeys.includes(key)
        ? projectScopeKeys.filter((candidate) => candidate !== key)
        : [...projectScopeKeys, key],
    );
  // The widened scope outlives the reveal, so it is written back to the persisted
  // scope. Route changes arrive from history, links and the palette, and only this
  // component holds the project groups that decide a widening, so no single
  // navigation handler can make the write.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- writes a route reveal's widened project scope back to the persisted sidebar scope and clears selection
  useEffect(() => {
    if (!revealWidensScope) return;
    clearSelection();
    setPersistedProjectScopeKeys([]);
  }, [clearSelection, revealWidensScope, setPersistedProjectScopeKeys]);
  const revealActiveRow = useActiveRowReveal(routeReveal, routeRevealKey, routeKeyInPlace);
  const [departingThreadKey, setDepartingThreadKey] = useState<string | null>(null);
  if (departingThreadKey !== null && departingThreadKey !== routeThreadKey) {
    setDepartingThreadKey(null);
  }
  const departRouteThread = (threadKey: string) => setDepartingThreadKey(threadKey);
  const stayOnRouteThread = (threadKey: string) =>
    setDepartingThreadKey((current) => (current === threadKey ? null : current));
  const showProjectEnvironments = projectGroupsSpanEnvironments(projectGroups);
  const rowLayout = resolveSidebarRowLayout(storedRowLayout);
  // Pinning from a row keeps rows in place while the menu is open.
  const projectScopeItems = useOrderWhileOpen(
    lookupProjectScopeItems,
    (item) => item.value,
    projectScopeMenuState.open,
  );
  const selectedProjectScopeItem =
    projectScopeKeys.length > 1
      ? null
      : (projectScopeItems.find((item) => item.value === (projectScopeKeys[0] ?? "all")) ??
        projectScopeItems.find((item) => item.value === "all")!);
  const filteredProjectScopeItems = filterSidebarProjectScopeItems({
    items: projectScopeItems,
    query: projectScopeMenuState.query,
    matches: (item, query) =>
      projectScopeFilter.contains(item, query, (candidate) => candidate.label),
  });
  const scopedProjectGroups = revealWidensScope ? [] : chosenProjectGroups;
  const scopedProjectRefs = scopedProjectGroups.flatMap((project) => project.memberProjectRefs);
  const scopedProjectKeys = revealWidensScope ? null : chosenScopeProjectKeys;
  const searchEnvironmentLabels =
    environmentLabelById.size > 1
      ? Object.fromEntries(
          connectedEnvironmentIds.flatMap((environmentId) => {
            const label = environmentLabelById.get(environmentId);
            return label === undefined ? [] : [[environmentId, label]];
          }),
        )
      : undefined;
  const threadSearch = useThreadSearch(connectedEnvironmentIds, threadSearchQuery, {
    ...(scopedProjectGroups.length === 0
      ? {}
      : { projectIdsByEnvironment: groupProjectIdsByEnvironment(scopedProjectRefs) }),
    ...(searchEnvironmentLabels === undefined
      ? {}
      : { environmentLabels: searchEnvironmentLabels }),
  });
  const routeDraftIdForRows = routeTarget?.kind === "draft" ? routeTarget.draftId : null;
  const draftTerminalLabels = useDraftTerminalLabels();

  const openProjectSettings = useStableCallback(
    (projectGroup: SidebarProjectSnapshot, projectRef?: ScopedProjectRef) => {
      if (isMobile) {
        setOpenMobile(false);
      }
      void router.navigate({
        to: "/projects/$projectKey",
        params: {
          projectKey: getSidebarProjectSettingsKey(
            projectGroup,
            projectGroupingSettings,
            projects,
            projectRef,
          ),
        },
      });
    },
  );
  const {
    canPinProjectGroup: canPinProject,
    setProjectGroupPinned,
    toggleProjectGroupPin,
  } = useProjectPin();
  const handleProjectSettings = useStableCallback(
    (
      event: ReactMouseEvent<HTMLElement> | ReactKeyboardEvent<HTMLInputElement>,
      projectGroup: SidebarProjectSnapshot,
    ) => {
      event.preventDefault();
      event.stopPropagation();
      suppressNextScopeChangeRef.current = true;
      dispatchProjectScopeMenu({ type: "project-settings-opened" });
      openProjectSettings(projectGroup);
    },
  );
  const startThreadInProjectFolder = useStableCallback((group: SidebarProjectSnapshot) => {
    if (isMobile) setOpenMobile(false);
    const [entry] = buildSidebarProjectPickerEntries({
      groups: [group],
      preferredProjectRef: resolveThreadActionProjectRef({
        ...newThreadContext,
        activeThread: newThreadContext.activeThread ?? undefined,
      }),
    });
    const target = entry?.targetProject ?? group;
    void handleNewThread(scopeProjectRef(target.environmentId, target.id));
  });
  const handleProjectFolderContextMenu = useStableCallback(
    (
      group: SidebarProjectSnapshot,
      position: { x: number; y: number },
      source: ContextMenuSource,
    ) => {
      const api = readLocalApi();
      if (!api) return;
      void (async () => {
        const clicked = await settlePromise(() =>
          api.contextMenu.show(
            [
              { id: "new-thread", label: gt`New thread` },
              { id: "copy-path", label: gt`Copy path` },
              ...(canPinProject(group)
                ? [
                    group.pinned
                      ? { id: "unpin", label: gt`Unpin project`, icon: "pin-off" }
                      : { id: "pin", label: gt`Pin project`, icon: "pin" },
                  ]
                : []),
              { id: "project-settings", label: gt`Project settings`, icon: "settings" },
            ],
            position,
            source,
          ),
        );
        if (clicked._tag === "Failure") return;
        switch (clicked.value) {
          case "new-thread":
            startThreadInProjectFolder(group);
            return;
          case "copy-path":
            copyPathToClipboard(group.workspaceRoot, { path: group.workspaceRoot });
            return;
          case "pin":
          case "unpin":
            setProjectGroupPinned(group, clicked.value === "pin");
            return;
          case "project-settings":
            openProjectSettings(group);
            return;
        }
      })();
    },
  );

  const {
    pinnedThreads,
    draggableThreadKeys,
    activeThreads,
    workingThreads,
    snoozedThreads,
    settledThreads,
    snoozeNow,
    searchableThreads,
    settledCount,
    olderSettledShelf,
    hiddenSettledCount,
    showMoreSettled,
    settledShelfExpanded,
    toggleSettledShelf,
    snoozedShelfExpanded,
    toggleSnoozedShelf,
    workingShelfExpanded,
    toggleWorkingShelf,
    projectFolders,
    toggleProjectFolder,
    toggleProjectFolderShowAll,
    pinnedEntries,
    activeEntries,
    workingEntries,
    settledEntries,
    snoozedEntries,
    manualGroups,
    setManualGroups,
    setUngroupedThreads,
    groupKeyOf,
    membersOfGroup,
    liveGroupKeys,
    toggleGroup,
    orderedThreadKeys,
    threadByKey,
    threadByAnyKey,
    settledThreadKeys,
    snoozedThreadKeys,
    sectionByThreadKey,
    pinnedKeys,
    activeKeys,
    pinnedKeysById,
    activeKeysById,
  } = useSidebarThreads({
    projectScopeKey,
    scopedProjectKeys,
    serverConfigs,
    connectedEnvironmentIds,
    optimisticDrop,
    threads: listedThreads,
    delegatedUnderParent,
    routeRowThreadKey,
    departingThreadKey,
    folderGroups: boringSidebarEnabled
      ? scopedProjectGroups.length === 0
        ? // An archived project keeps a folder for its active threads, below the rest.
          [...scopeGroups, ...projectGroups.filter((project) => project.archived)]
        : scopedProjectGroups
      : null,
    keepEmptyFolders: (group) =>
      scopedProjectGroups.length > 0 || (group.pinned && !group.archived),
  });

  // Ranked across environments as the palette ranks them, so one
  // environment's list does not sit above another's better matches; rows
  // lock in place once multi-environment responses settle or the user navigates.
  const searchCandidates = isSearchingThreads
    ? filterSearchableThreads(searchableThreads)
    : searchableThreads;
  const searchProjectTitleOf = (thread: EnvironmentThreadShell) => {
    const project = projectByKey.get(`${thread.environmentId}:${thread.projectId}`);
    return project && !project.isScratch ? project.title : null;
  };
  const searchEnvironmentLabelOf =
    environmentLabelById.size > 1
      ? (thread: EnvironmentThreadShell) => environmentLabelById.get(thread.environmentId) ?? null
      : undefined;
  const threadByMatchKey =
    threadSearch.matches.length === 0
      ? null
      : new Map(
          searchCandidates.map((thread) => [
            threadSearchMatchKey({ environmentId: thread.environmentId, threadId: thread.id }),
            thread,
          ]),
        );
  const rankedServerMatches =
    threadByMatchKey === null
      ? []
      : rankMessageMatches(
          threadSearch.matches,
          (match) => {
            const thread = threadByMatchKey.get(threadSearchMatchKey(match));
            return thread
              ? threadSearchSubject(
                  thread,
                  searchProjectTitleOf(thread),
                  searchEnvironmentLabelOf?.(thread),
                )
              : undefined;
          },
          foldSearchQuery(threadSearchQuery),
          // oxlint-disable-next-line react/purity -- Recency ranking samples the clock when the search matches change; the compiler recomputes it only then.
          Date.now(),
          // A list filter, as on mobile: a pick would move rows unexplained.
          { picks: false },
        );
  const serverMatchByKey = new Map(
    rankedServerMatches.map((match) => [threadSearchMatchKey(match), match] as const),
  );
  const [shownMessageOrder, setShownMessageOrder] = useState<ShownOrder | null>(null);
  const messageOrder = nextShownOrder(
    shownMessageOrder,
    threadSearch.query,
    [...serverMatchByKey.keys()],
    Number.POSITIVE_INFINITY,
    { locked: searchHighlightKey !== null || threadSearch.isSettled },
  );
  if (messageOrder !== shownMessageOrder) setShownMessageOrder(messageOrder);
  const { titleMatches: threadTitleResults, contentMatches: threadContentResults } =
    searchThreadList(searchCandidates, threadSearchQuery, new Set(messageOrder.keys), undefined, {
      projectTitleOf: searchProjectTitleOf,
      ...(searchEnvironmentLabelOf === undefined
        ? {}
        : { environmentLabelOf: searchEnvironmentLabelOf }),
      // Keep the unvirtualized sidebar search list bounded when a query matches a large project name.
      titleLimit: 50,
    });
  const threadSearchResults = [...threadTitleResults, ...threadContentResults];
  // Only rows listed for their messages show one, and open find on it.
  const threadSearchMatchByKey = new Map(
    threadContentResults.flatMap((thread) => {
      const key = threadSearchMatchKey({
        environmentId: thread.environmentId,
        threadId: thread.id,
      });
      const match = serverMatchByKey.get(key);
      return match ? [[key, match] as const] : [];
    }),
  );
  const threadSearchResultKeys = threadSearchResults.map((thread) =>
    scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
  );

  // The highlight follows its thread, so rows that arrive late do not move
  // it under Enter; a new query starts at the top.
  const searchHighlightIndex =
    searchHighlightKey === null ? 0 : threadSearchResultKeys.indexOf(searchHighlightKey);
  const activeSearchResultIndex = Math.max(0, searchHighlightIndex);
  if (searchHighlightIndex < 0 && !scrollActiveSearchResult) {
    setScrollActiveSearchResult(true);
  }
  const setActiveSearchResultIndex = (index: number | ((index: number) => number)) =>
    setSearchHighlightKey(
      threadSearchResultKeys[
        typeof index === "function" ? index(activeSearchResultIndex) : index
      ] ?? null,
    );
  const moveSearchHighlight = (step: 1 | -1) => {
    const count = threadSearchResults.length;
    setScrollActiveSearchResult(true);
    setActiveSearchResultIndex((activeSearchResultIndex + step + count) % count);
  };

  const orderedThreadKeysRef = useRef(orderedThreadKeys);
  // Read changing maps/sets through refs so streamed events preserve row callbacks.
  const threadByKeyRef = useRef(threadByKey);
  const manualGroupsRef = useRef(manualGroups);
  const settledThreadKeysRef = useRef(settledThreadKeys);
  const snoozedThreadKeysRef = useRef(snoozedThreadKeys);

  const { draftIds, routeDraftComposer } = useSidebarDrafts(
    scopedProjectKeys,
    routeDraftIdForRows,
    draftTerminalLabels,
  );
  // Draft rows sit above the threads, so jumps and traversal reach them first.
  // Search hides them, so they drop out while it is open.
  const listedDraftIds = isSearchingThreads ? EMPTY_DRAFT_IDS : draftIds;
  const draftIdByRowKey = new Map<string, DraftId>(listedDraftIds.map((id) => [`draft:${id}`, id]));
  const orderedRowKeys = [...draftIdByRowKey.keys(), ...orderedThreadKeys];
  const routeDraftRowKey = `draft:${routeDraftIdForRows}`;
  const routeRowKey = draftIdByRowKey.has(routeDraftRowKey) ? routeDraftRowKey : routeRowThreadKey;

  const jumpLabelByKey = (() => {
    const mapping = new Map<string, string>();
    for (const [index, rowKey] of orderedRowKeys.entries()) {
      const jumpCommand = threadJumpCommandForIndex(index);
      if (!jumpCommand) break;
      const label = shortcutLabelForCommand(keybindings, jumpCommand);
      if (label) mapping.set(rowKey, label);
    }
    return mapping;
  })();

  const navigateToThread = (threadRef: ScopedThreadRef, state?: HistoryState) => {
    if (useThreadSelectionStore.getState().selectedThreadKeys.size > 0) {
      clearSelection();
    }
    if (isMobile) {
      setOpenMobile(false);
    }
    return router.navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(threadRef),
      ...(state ? { state } : {}),
    });
  };

  const handleThreadFileDrop = async (threadRef: ScopedThreadRef, files: File[]) => {
    const landedBefore =
      router.buildLocation({
        to: "/$environmentId/$threadId",
        params: buildThreadRouteParams(threadRef),
      }).pathname === router.state.location.pathname;
    if (landedBefore) {
      queuePendingFileDrop({ threadRef, files });
      return;
    }

    // Hand files to the composer only once this drop's own history entry commits. Wait on that
    // entry, not navigate: TanStack leaves navigate pending when a blocker declines the push,
    // and settles it early when a later navigation starts.
    const navigationId = `sidebar-file-drop-${(nextFileDropNavigationId += 1)}`;
    const settled = Promise.withResolvers<void>();
    let queuedId: string | null = null;
    const unsubscribeCommit = router.history.subscribe(({ location }) => {
      if (location.state.sidebarFileDropId !== navigationId) return;
      if (queuedId === null) queuedId = queuePendingFileDrop({ threadRef, files });
      settled.resolve();
    });
    const unsubscribeBlocked = onNavigationBlocked(router.history, (state) => {
      if (state.sidebarFileDropId === navigationId) settled.resolve();
    });
    navigateToThread(threadRef, { sidebarFileDropId: navigationId }).catch(() => {
      if (queuedId !== null) clearPendingFileDrop(queuedId);
      settled.resolve();
    });
    await settled.promise;
    unsubscribeCommit();
    unsubscribeBlocked();
  };

  const navigateToDraft = (draftId: DraftId) => {
    clearSelection();
    if (isMobile) {
      setOpenMobile(false);
    }
    void router.navigate({ to: "/draft/$draftId", params: { draftId } });
  };

  const clearThreadSearch = () => {
    useSearchQueryHistoryStore.getState().remember(threadSearchQuery);
    setThreadSearchQuery("");
    setScrollActiveSearchResult(true);
    setSearchHighlightKey(null);
  };
  const selectThreadSearchResult = (thread: EnvironmentThreadShell) => {
    useSearchQueryHistoryStore.getState().remember(threadSearchQuery);
    const ref = scopeThreadRef(thread.environmentId, thread.id);
    // A row listed for a message match opens find on it, as the palette does.
    const match = threadSearchMatchByKey.get(
      threadSearchMatchKey({ environmentId: thread.environmentId, threadId: thread.id }),
    );
    const query = threadSearch.query;
    navigateToThread(ref);
    if (match) openThreadFindOnQuery(scopedThreadKey(ref), findForMessageMatch(match, query));
  };
  const handleThreadSearchKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === "Enter" && threadSearchResults.length === 0)
      useSearchQueryHistoryStore.getState().remember(threadSearchQuery);
    if (event.key === "Escape" && isSearchingThreads) {
      event.preventDefault();
      event.stopPropagation();
      clearThreadSearch();
      return;
    }
    if (threadSearchResults.length === 0) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      moveSearchHighlight(1);
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      moveSearchHighlight(-1);
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      const result = threadSearchResults[activeSearchResultIndex];
      if (result) selectThreadSearchResult(result);
    }
  };

  // The ref write stops the compiler memoizing this, and every row receives it.
  const startThreadRename = useStableCallback((threadRef: ScopedThreadRef, title: string) => {
    if (!readEnvironmentScope(threadRef.environmentId, AuthOrchestrationOperateScope)) return;
    setRenamingThreadRef(threadRef);
    setRenamingTitle(title);
    renamingOriginalTitleRef.current = title;
  });
  const cancelThreadRename = () => setRenamingThreadRef(null);
  const commitThreadRename = (threadRef: ScopedThreadRef, title: string) => {
    const originalTitle = renamingOriginalTitleRef.current;
    void (async () => {
      if (!readEnvironmentScope(threadRef.environmentId, AuthOrchestrationOperateScope)) return;
      const trimmed = title.trim();
      setRenamingThreadRef(null);
      if (trimmed.length === 0) {
        toastManager.add({ type: "warning", title: gt`Thread title cannot be empty` });
        return;
      }
      if (trimmed === originalTitle) return;
      const result = await updateThreadMetadata({
        environmentId: threadRef.environmentId,
        input: { threadId: threadRef.threadId, title: trimmed },
      });
      if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
        const error = squashAtomCommandFailure(result);
        toastManager.add(
          stackedThreadToast({
            type: "error",
            title: gt`Failed to rename thread`,
            description: thrownErrorMessage(error, m) ?? gt`An error occurred.`,
          }),
        );
      }
    })();
  };

  const readOpensPullRequestsInRightPanel = useStableCallback(() => routeThreadRef !== null);
  const handleThreadClick = (event: ReactMouseEvent, threadRef: ScopedThreadRef) => {
    if (isSidebarNestedLinkClick(event.target)) return;
    const isMac = isMacPlatform(navigator.platform);
    const isModClick = isMac ? event.metaKey : event.ctrlKey;
    const threadKey = scopedThreadKey(threadRef);
    const openThreadKey =
      routeRowThreadKey !== null && orderedThreadKeysRef.current.includes(routeRowThreadKey)
        ? routeRowThreadKey
        : null;
    if (isModClick) {
      event.preventDefault();
      toggleThreadSelection(threadKey, openThreadKey);
      return;
    }
    if (event.shiftKey) {
      event.preventDefault();
      rangeSelectTo(threadKey, orderedThreadKeysRef.current, openThreadKey);
      return;
    }
    // macOS keeps counting quick clicks across rows, so only the open row's trailing click is a double-click.
    if (isTrailingDoubleClick(event.detail) && routeThreadKey === threadKey) {
      return;
    }
    navigateToThread(threadRef);
  };
  const handleThreadClickStable = useStableCallback(handleThreadClick);

  // Snapshot navigation before partition mutation; background parks use a null plan.
  const planForwardNavigation = (
    threadKey: string,
    coParkingKeys?: ReadonlySet<string>,
    wrap = true,
  ): (() => void) | null => {
    if (readRouteThreadKey(router) !== threadKey) return null;
    const shell = threadByKeyRef.current.get(threadKey);
    const orderedKeys = orderedThreadKeysRef.current;
    const settledKeys = settledThreadKeysRef.current;
    const snoozedKeys = snoozedThreadKeysRef.current;
    const anchorKey = routeThreadKey === threadKey ? routeRowThreadKey : null;
    const currentIndex = orderedKeys.indexOf(anchorKey ?? threadKey);
    const nextCardRefs =
      currentIndex === -1
        ? []
        : [
            ...orderedKeys.slice(currentIndex + 1),
            ...(wrap ? orderedKeys.slice(0, currentIndex) : []),
          ].flatMap((key) => {
            const thread = threadByKeyRef.current.get(key);
            return thread &&
              !settledKeys.has(key) &&
              !snoozedKeys.has(key) &&
              !coParkingKeys?.has(key)
              ? [scopeThreadRef(thread.environmentId, thread.id)]
              : [];
          });
    return () => {
      // Another client can delete, settle or snooze a candidate while the park is pending.
      const now = new Date().toISOString();
      const nextRef = nextCardRefs.find((ref) => {
        const thread = readThreadShell(ref);
        return (
          thread !== null &&
          thread.settledOverride !== "settled" &&
          !effectiveSnoozed(thread, { now })
        );
      });
      if (nextRef) navigateToThread(nextRef);
      else if (shell) void handleNewThread(scopeProjectRef(shell.environmentId, shell.projectId));
      else void router.navigate({ to: "/" });
    };
  };

  const attemptSettle = (
    threadRef: ScopedThreadRef,
    opts: { coSettlingKeys?: ReadonlySet<string> } = {},
  ) => {
    void (async () => {
      const threadKey = scopedThreadKey(threadRef);
      if (settlingThreadKeysRef.current.has(threadKey)) return;
      settlingThreadKeysRef.current.add(threadKey);
      const navigateAfterSettle = planForwardNavigation(threadKey, opts.coSettlingKeys);
      if (navigateAfterSettle) departRouteThread(threadKey);
      const result = await settleThread(threadRef);
      settlingThreadKeysRef.current.delete(threadKey);
      if (result._tag === "Failure") {
        stayOnRouteThread(threadKey);
        if (!isAtomCommandInterrupted(result)) {
          const error = squashAtomCommandFailure(result);
          toastManager.add(
            stackedThreadToast({
              type: "error",
              title: gt`Failed to settle thread`,
              description: thrownErrorMessage(error, m) ?? gt`An error occurred.`,
            }),
          );
        }
        return;
      }
      if (
        shouldNavigateAfterThreadPark({
          threadKey,
          currentThreadKey: readRouteThreadKey(router),
          action: "settle",
          now: new Date().toISOString(),
          thread: readThreadShell(threadRef),
        })
      ) {
        navigateAfterSettle?.();
      } else {
        stayOnRouteThread(threadKey);
      }
    })();
  };
  const attemptSettleStable = useStableCallback(attemptSettle);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- registers this sidebar's settle handler in the module-level settleAndAdvance registry
  useEffect(() => registerSettleAndAdvance(attemptSettleStable), [attemptSettleStable]);
  // Send-and-next stops at the end of the list (new thread) instead of wrapping to the top.
  const planNextThreadStable = useStableCallback(
    (threadRef: ScopedThreadRef) =>
      planForwardNavigation(scopedThreadKey(threadRef), undefined, false) ?? (() => {}),
  );
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- registers this sidebar's list order in the module-level advanceToNextThread registry
  useEffect(() => registerAdvanceToNextThread(planNextThreadStable), [planNextThreadStable]);
  const settleThreads = (threadKeys: readonly string[]) => {
    const coSettlingKeys = new Set(threadKeys);
    for (const threadKey of threadKeys) {
      const thread = threadByAnyKey.get(threadKey);
      if (!thread || thread.settledOverride === "settled") continue;
      attemptSettle(scopeThreadRef(thread.environmentId, thread.id), { coSettlingKeys });
    }
  };
  const attemptUnsettle = (threadRef: ScopedThreadRef) => {
    void (async () => {
      const result = await unsettleThread(threadRef);
      if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
        const error = squashAtomCommandFailure(result);
        toastManager.add(
          stackedThreadToast({
            type: "error",
            title: gt`Failed to un-settle thread`,
            description: thrownErrorMessage(error, m) ?? gt`An error occurred.`,
          }),
        );
      }
    })();
  };
  const attemptUnsnooze = (threadRef: ScopedThreadRef) => {
    void (async () => {
      const result = await unsnoozeThread(threadRef);
      if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
        const error = squashAtomCommandFailure(result);
        toastManager.add(
          stackedThreadToast({
            type: "error",
            title: gt`Failed to wake thread`,
            description: thrownErrorMessage(error, m) ?? gt`An error occurred.`,
          }),
        );
      }
    })();
  };
  // dnd-kit offsets the card from the row's current spot, which the opened labels
  // and Pinned well have moved since the grab. The live rect minus the transform is
  // the slot's resting position, keeping the card where the hand took it.
  const stickToGrabPoint: Modifier = ({ active, transform }) => {
    const grab = grabOffsetRef.current;
    const pointer = pointerRef.current;
    const list = threadListRef.current;
    if (grab === null || pointer === null || active === null || list === null) return transform;
    const node = sidebarRow(list, String(active.id));
    const origin = node === null ? null : sidebarSlotOrigin(node);
    if (node === null || origin === null) return transform;
    return { ...transform, x: pointer.x - grab.x - origin.x, y: pointer.y - grab.y - origin.y };
  };
  // A new array re-renders DndContext and with it every sortable row.
  const dndModifiers = [stickToGrabPoint];
  const attachListMotionRef = (node: HTMLUListElement) => {
    threadListRef.current = node;
    const motion = createSidebarListMotion(node);
    listMotionRef.current = motion;
    motion.update(false);
    const shiftGuard = createSidebarShiftGuard(node);
    shiftGuardRef.current = shiftGuard;
    return () => {
      // Search replaces this list while the Sidebar stays mounted, and a drag
      // whose rows are gone can never drop. Only on unmount, which is why the
      // ref handed to the list is pinned below.
      dragSensorRef.current?.cancel();
      motion.dispose();
      shiftGuard.dispose();
      if (listMotionRef.current === motion) listMotionRef.current = null;
      if (shiftGuardRef.current === shiftGuard) shiftGuardRef.current = null;
      if (threadListRef.current === node) threadListRef.current = null;
    };
  };

  // Pinned, not left to the compiler: it does not memoize this one, and a new
  // ref each render detaches the old, whose cleanup cancels the drag that the
  // render was for.
  const attachTreeRef = useStableCallback((node: HTMLUListElement) => {
    const detachMotion = attachListMotionRef(node);
    const detachTree = attachSidebarTree(node);
    return () => {
      detachTree?.();
      detachMotion();
    };
  });

  // Folder rows only drag out to the composer; folders own their order, so nothing drops in the list.
  const isContextDrag =
    projectFolders !== null ||
    dragState?.contextDrag === true ||
    dragState?.activeSection === "working";
  const dragTargetSection = isContextDrag ? null : (dragState?.targetSection ?? null);
  const finishThreadDrag = (started: boolean) => {
    dragSensorRef.current = null;
    contextDragKeyRef.current = null;
    dragScrollRef.current = null;
    dragGhostLabelRef.current = null;
    grabOffsetRef.current = null;
    endThreadContextDrag();
    if (started) {
      // No offset: the boundary labels grow in with a transition, so pickup
      // scrolls nothing to undo.
      listMotionRef.current?.release(0);
      setDragState(null);
    }
  };
  const attachDragSensor = (sensor: SidebarPointerSensor) => {
    dragSensorRef.current = sensor;
  };
  const cancelThreadDrag = () => {
    dragSensorRef.current?.cancel();
  };
  const contextDragThreads = (): ReadonlyArray<ScopedThreadRef> => {
    const key = contextDragKeyRef.current;
    if (key === null) return [];
    const selected = useThreadSelectionStore.getState().selectedThreadKeys;
    const keys = selected.has(key) ? [...selected] : [key];
    return keys.flatMap((candidate) => {
      const ref = parseScopedThreadKey(candidate);
      return ref ? [ref] : [];
    });
  };
  const pointerOutsideThreadList = (point: { x: number; y: number }) => {
    // Search results replace the thread list, so only one of them is mounted.
    const bounds = (threadListRef.current ?? searchResultsListRef.current)?.getBoundingClientRect();
    return bounds !== undefined && (point.x < bounds.left || point.x > bounds.right);
  };
  // The path out of the list often crosses dnd-kit's edge zone, which autoscrolls the sidebar.
  const restoreDragScroll = () => {
    const scroll = dragScrollRef.current;
    if (scroll && scroll.viewport.scrollTop !== scroll.top) scroll.viewport.scrollTop = scroll.top;
  };
  const moveThreadContextDrag = (point: { x: number; y: number }) => {
    pointerRef.current = point;
    // Search results cannot reorder, so their context preview starts inside the list.
    const contextDrag = searchResultsListRef.current !== null || pointerOutsideThreadList(point);
    setDragState((current) =>
      current === null || current.contextDrag === contextDrag
        ? current
        : { ...current, contextDrag },
    );
    if (!contextDrag) {
      endThreadContextDrag();
      return false;
    }
    restoreDragScroll();
    // A group's row answers for no thread, so its own name is settled at the
    // start of the drag rather than looked up here.
    const threadRef = parseScopedThreadKey(contextDragKeyRef.current ?? "");
    const label = dragGhostLabelRef.current ?? {
      title: (threadRef && readThreadShell(threadRef)?.title.trim()) || gt`Thread`,
      count: contextDragThreads().length,
    };
    moveThreadContextDragGhost(point, label);
    return true;
  };
  const dropThreadContextDrag = (point: { x: number; y: number }) => {
    if (!pointerOutsideThreadList(point)) return false;
    restoreDragScroll();
    dropThreadContext(point, contextDragThreads());
    return true;
  };
  // useSensor memoizes options identity; fresh options rebuild DndContext and every sortable row.
  const pointerSensorOptions = {
    distance: SIDEBAR_DRAG_DISTANCE,
    onAttach: attachDragSensor,
    onFinish: finishThreadDrag,
    onMove: moveThreadContextDrag,
    onDrop: dropThreadContextDrag,
    commitReleasePosition: true,
  };
  const dndSensors = useSensors(useSensor(SidebarPointerSensor, pointerSensorOptions));
  const sectionByThreadKeyRef = useRef(sectionByThreadKey);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- publishes committed list data to refs read by stable drag and sweep callbacks
  useLayoutEffect(() => {
    projectGroupsRef.current = projectGroups;
    orderedThreadKeysRef.current = orderedThreadKeys;
    threadByKeyRef.current = threadByKey;
    manualGroupsRef.current = manualGroups;
    settledThreadKeysRef.current = settledThreadKeys;
    snoozedThreadKeysRef.current = snoozedThreadKeys;
    sectionByThreadKeyRef.current = sectionByThreadKey;
  });
  const startActionSweep = useStableCallback(
    (threadRef: ScopedThreadRef, action: SidebarSweepAction, event: PointerEvent) => {
      const originKey = scopedThreadKey(threadRef);
      const originSection = sectionByThreadKeyRef.current.get(originKey);
      const canApply = (key: string) => {
        const thread = threadByKeyRef.current.get(key);
        return (
          thread !== undefined &&
          sectionByThreadKeyRef.current.get(key) === originSection &&
          serverConfigs.has(thread.environmentId)
        );
      };
      let targetKey: string | null = null;
      let sweptKeys: string[] = [];
      const sweepTo = (key: string | null) => {
        if (key === null || key === targetKey) return;
        targetKey = key;
        sweptKeys = resolveSidebarSweepKeys(orderedThreadKeysRef.current, originKey, key, canApply);
        setActionSweep({ action, keys: new Set(sweptKeys) });
      };
      dragSensorRef.current = new SidebarPointerSensor({
        active: originKey,
        event,
        options: {
          distance: SIDEBAR_DRAG_DISTANCE,
          onAttach: () => {},
          onFinish: () => {
            dragSensorRef.current = null;
            setActionSweep(null);
          },
        },
        onPending: () => {},
        onStart: () => sweepTo(originKey),
        onMove: ({ y }) =>
          sweepTo(threadListRef.current && sidebarThreadKeyAtY(threadListRef.current, y)),
        onEnd: () => {
          const keys = sweptKeys.filter(canApply);
          if (action === "settle") {
            settleThreads(keys);
            return;
          }
          for (const key of keys) {
            const ref = parseScopedThreadKey(key);
            if (ref === null) continue;
            if (action === "unsettle") attemptUnsettle(ref);
            else attemptUnsnooze(ref);
          }
        },
        onCancel: () => {},
        onAbort: () => {},
      });
    },
  );
  // Release during render when server state catches up so canonical order appears in the same frame.
  if (
    optimisticDrop !== null &&
    isOptimisticDropReleased({
      optimisticDrop,
      threads,
      pinnedKeys,
      activeKeys,
      now: snoozeNow,
    })
  ) {
    setOptimisticDrop(null);
  }
  const attemptPin = (threadRef: ScopedThreadRef) => {
    void (async () => {
      const result = await pinThread(threadRef);
      if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
        const error = squashAtomCommandFailure(result);
        toastManager.add(
          stackedThreadToast({
            type: "error",
            title: gt`Failed to pin thread`,
            description: thrownErrorMessage(error, m) ?? gt`An error occurred.`,
          }),
        );
      }
    })();
  };
  const unsettleThreads = (threadKeys: readonly string[]) => {
    for (const threadKey of threadKeys) {
      const thread = threadByAnyKey.get(threadKey);
      if (!thread || thread.settledOverride !== "settled") continue;
      attemptUnsettle(scopeThreadRef(thread.environmentId, thread.id));
    }
  };
  const unsnoozeThreads = (threadKeys: readonly string[]) => {
    for (const threadKey of threadKeys) {
      const thread = threadByAnyKey.get(threadKey);
      if (!thread) continue;
      attemptUnsnooze(scopeThreadRef(thread.environmentId, thread.id));
    }
  };
  const unpinThreads = (threadKeys: readonly string[]) => {
    for (const threadKey of threadKeys) {
      const thread = threadByAnyKey.get(threadKey);
      if (!thread || thread.pinnedAt == null) continue;
      // The group's row is the deliberate gesture; the per-thread confirmation
      // would ask once for each of them.
      void unpinThread(scopeThreadRef(thread.environmentId, thread.id));
    }
  };
  const pinThreads = (threadKeys: readonly string[]) => {
    for (const threadKey of threadKeys) {
      const thread = threadByAnyKey.get(threadKey);
      if (!thread || thread.pinnedAt != null) continue;
      attemptPin(scopeThreadRef(thread.environmentId, thread.id));
    }
  };
  const attemptUnpin = (threadRef: ScopedThreadRef) => {
    void (async () => {
      const result = await confirmAndUnpinThread(threadRef);
      if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
        const error = squashAtomCommandFailure(result);
        toastManager.add(
          stackedThreadToast({
            type: "error",
            title: gt`Failed to unpin thread`,
            description: thrownErrorMessage(error, m) ?? gt`An error occurred.`,
          }),
        );
      }
    })();
  };

  // The members of one row, which is not the members of its group:
  // `membersOfGroup` answers for every section, and a row speaks for the
  // threads on its own shelf alone. The list already carries them.
  const groupItemMemberKeys = (itemId: string): readonly string[] => {
    const item = sidebarListItems.find((candidate) => sidebarListItemId(candidate) === itemId);
    return item?.kind === "group" ? item.memberKeys : [];
  };
  const handleThreadDragStart = (event: DragStartEvent) => {
    const activeKey = String(event.active.id);
    contextDragKeyRef.current = activeKey;
    const draggedGroupKey = sidebarGroupKeyFromItemId(activeKey);
    dragGhostLabelRef.current =
      draggedGroupKey === null
        ? null
        : {
            title: manualGroupNameOf(manualGroups, draggedGroupKey) ?? draggedGroupKey,
            count: groupItemMemberKeys(activeKey).length,
          };
    // A group sits wherever its members sit, so its first one answers for it.
    const activeSection =
      draggedGroupKey === null
        ? sectionByThreadKey.get(activeKey)
        : sectionByThreadKey.get(groupItemMemberKeys(activeKey)[0] ?? "");
    if (activeSection === undefined) return;
    listMotionRef.current?.suspend();
    const viewport = threadListRef.current?.closest('[data-slot="scroll-area-viewport"]');
    dragScrollRef.current = viewport ? { viewport, top: viewport.scrollTop } : null;
    // Read before this render collapses the row's slot: its height is the gap
    // the drop has to leave, and the grab point is where the card hangs from.
    const rowRect = sidebarRowRect(threadListRef.current, activeKey);
    const activator = event.activatorEvent;
    grabOffsetRef.current =
      rowRect === null || !(activator instanceof PointerEvent)
        ? null
        : { x: activator.clientX - rowRect.left, y: activator.clientY - rowRect.top };
    setDragState({
      activeKey,
      activeSection,
      targetSection: activeSection,
      joinTargetId: null,
      insertAnchor: null,
      contextDrag: false,
      // oxlint-disable-next-line react/purity -- runs in an event handler (oxc#27309)
      occurredAt: new Date().toISOString(),
      activationY:
        event.activatorEvent instanceof PointerEvent ? event.activatorEvent.clientY : null,
    });
  };
  const hasProjectFolders = projectFolders !== null && projectFolders.length > 0;
  // Subscribe to draft content only when an otherwise empty sidebar could toggle its empty state.
  const canShowEmptyState =
    !isSearchingThreads &&
    !hasProjectFolders &&
    pinnedThreads.length + activeThreads.length + workingThreads.length + snoozedThreads.length ===
      0 &&
    (settledCount === 0 || scopedProjectGroups.length > 0);
  const showEmptyState = useComposerDraftStore(
    (store) =>
      canShowEmptyState &&
      !Object.entries(store.draftThreadsByThreadKey).some(
        ([draftKey, session]) =>
          session.promotedTo == null &&
          (scopedProjectKeys === null ||
            scopedProjectKeys.has(`${session.environmentId}:${session.projectId}`)) &&
          (draftTerminalLabel(session, draftTerminalLabels) !== null ||
            composerDraftHasUserContent(store.draftsByThreadKey[draftKey])),
      ),
  );
  // One pass over the laid-out entries gives both what a row needs for its
  // rail and what a folded group's row shows in place of its members.
  const groupEntryByThreadKey = new Map<
    string,
    { readonly group: ThreadGroup; readonly isGroupEnd: boolean }
  >();
  // Keyed by shelf and group, because a group keeps a row on every shelf its
  // threads reach and each row stands for the threads on that shelf alone. By
  // group alone, Pinned's row would list the inbox's threads, write their keys
  // into the pinned order, and read its fold from whichever shelf wrote last.
  const groupByKey = new Map<string, ThreadGroup>();
  const groupMembersByKey = new Map<string, SidebarGroupMember[]>();
  for (const [entries, section] of [
    [pinnedEntries, "pinned"],
    [activeEntries, "active"],
    [workingEntries, "working"],
    [settledEntries, "settled"],
    [snoozedEntries, "snoozed"],
  ] as const) {
    for (const entry of entries) {
      if (entry.kind === "group") {
        groupByKey.set(groupShelfKey(entry.group.key, section), entry.group);
        continue;
      }
      if (entry.group === null) continue;
      const key = threadShellKey(entry.thread);
      groupEntryByThreadKey.set(key, { group: entry.group, isGroupEnd: entry.isGroupEnd });
    }
  }
  for (const [threads, section] of [
    [pinnedThreads, "pinned"],
    [activeThreads, "active"],
    [workingThreads, "working"],
    [settledThreads, "settled"],
    [snoozedThreads, "snoozed"],
  ] as const)
    for (const thread of threads) {
      const plainKey = groupKeyOf(thread);
      const groupKey = plainKey === null ? null : groupShelfKey(plainKey, section);
      if (groupKey === null || !groupByKey.has(groupKey)) continue;
      const status = resolveThreadListRowStatus(thread);
      const members = groupMembersByKey.get(groupKey) ?? [];
      members.push({
        key: threadShellKey(thread),
        project: projectByKey.get(`${thread.environmentId}:${thread.projectId}`) ?? null,
        tone: threadWantsAnAnswer(thread)
          ? "attention"
          : status === "preparing" ||
              status === "working" ||
              status === "waiting" ||
              // Connection states only show while a run is still active.
              status === "connecting" ||
              status === "reconnecting" ||
              status === "offline"
            ? "working"
            : "done",
        title: thread.title,
        thread,
        providerEntryByInstanceId:
          providerEntriesByEnvironment.get(thread.environmentId) ?? EMPTY_PROVIDER_ENTRIES,
        canSettle: serverConfigs.has(thread.environmentId) && thread.settledOverride !== "settled",
        isSettled: thread.settledOverride === "settled",
        isPinned: thread.pinnedAt != null,
        canSnooze: serverConfigs.has(thread.environmentId) && canSnooze(thread, { now: snoozeNow }),
        isSnoozed:
          serverConfigs.has(thread.environmentId) && effectiveSnoozed(thread, { now: snoozeNow }),
      });
      groupMembersByKey.set(groupKey, members);
    }
  const sidebarListItemsFresh = ((): readonly SidebarListItem[] => {
    // A group's row sits in the list beside its members, so the fold, the
    // motion pass and the sortable context all see one flat list as before.
    const itemsOf = (
      entries: readonly ThreadGroupEntry<EnvironmentThreadShell>[],
      section: SidebarSection,
    ): SidebarListItem[] =>
      entries.flatMap((entry): SidebarListItem[] =>
        entry.kind === "group"
          ? [
              {
                kind: "group",
                groupKey: entry.group.key,
                section,
                memberKeys: (
                  groupMembersByKey.get(groupShelfKey(entry.group.key, section)) ?? []
                ).map((member) => member.key),
              } as const,
            ]
          : // The open thread a fold kept holds its place in the order without
            // taking a row: the group's own row stands in for it.
            entry.group?.collapsed === true
            ? []
            : [
                {
                  kind: "thread",
                  key: scopedThreadKey(scopeThreadRef(entry.thread.environmentId, entry.thread.id)),
                  section,
                } as const,
              ],
      );
    // Boring mode keeps a pinned open project or one the user filtered to, so it can start a thread.
    if (
      !hasProjectFolders &&
      pinnedThreads.length +
        activeThreads.length +
        workingThreads.length +
        snoozedThreads.length +
        settledCount ===
        0
    ) {
      return [];
    }
    const items: SidebarListItem[] = [{ kind: "marker", marker: "pinned-header" }];
    items.push(...itemsOf(pinnedEntries, "pinned"));
    items.push({ kind: "marker", marker: "pinned-divider" });
    const activeRows = itemsOf(activeEntries, "active");
    items.push({ kind: "marker", marker: "active-placeholder" });
    items.push(...activeRows);
    if (workingThreads.length > 0) {
      items.push({ kind: "marker", marker: "working-header" });
      items.push(...itemsOf(workingEntries, "working"));
    }
    if (snoozedThreads.length > 0) {
      items.push({ kind: "marker", marker: "snoozed-header" });
      items.push(...itemsOf(snoozedEntries, "snoozed"));
    }
    items.push({ kind: "marker", marker: "settled-header" });
    items.push({ kind: "marker", marker: "settled-placeholder" });
    items.push(...itemsOf(settledEntries, "settled"));
    return items;
  })();
  // Preserve the list while streamed updates leave order unchanged to retain row memoization.
  const sidebarListItemsKey = sidebarListItemsFresh
    .map((item) =>
      item.kind === "thread"
        ? item.section + ":" + item.key
        : item.kind === "group"
          ? "group:" + item.section + ":" + item.groupKey
          : item.marker,
    )
    .join("\n");
  const [sidebarListItemsState, setSidebarListItems] = useState(sidebarListItemsFresh);
  const [sidebarListItemsKeyState, setSidebarListItemsKeyState] = useState(sidebarListItemsKey);
  let sidebarListItems = sidebarListItemsState;
  if (sidebarListItemsKeyState !== sidebarListItemsKey) {
    setSidebarListItemsKeyState(sidebarListItemsKey);
    setSidebarListItems(sidebarListItemsFresh);
    // Update the local list too; threadByKey already omits rows moved into collapsed shelves.
    sidebarListItems = sidebarListItemsFresh;
  }
  // By its own id, not by thread key: a group's row is dragged too, and
  // looking only for a thread made every group drag cancel itself one move in.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- cancels the dnd-kit drag sensor when the dragged row leaves the list
  useEffect(() => {
    if (
      dragState !== null &&
      !sidebarListItems.some((item) => sidebarListItemId(item) === dragState.activeKey)
    ) {
      cancelThreadDrag();
    }
  }, [cancelThreadDrag, dragState, sidebarListItems]);
  // Only order, section, or draft changes need layout reads and motion.
  const listMotionLayoutKey = [
    sidebarListItemsKey,
    projectFolders
      ?.map(
        (folder) =>
          `${folder.group.projectKey}:${folder.canShowLess}:${folder.threads.map(threadShellKey).join(",")}`,
      )
      .join("\n") ?? "",
    draftIds.join("\n"),
  ].join("\0");
  const listMotionAnimate = dragState === null && sidebarListItems.length + draftIds.length > 0;
  // Cache on both fields so layout-key changes trigger the effect even when animate is unchanged.
  const listMotionPass = { layoutKey: listMotionLayoutKey, animate: listMotionAnimate };
  const shelfLayoutKey = [
    workingShelfExpanded,
    snoozedShelfExpanded,
    settledShelfExpanded,
    showEmptyState,
  ].join(":");
  const previousShelfLayoutKeyRef = useRef(shelfLayoutKey);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- records moved rows and updates list motion after each layout-affecting commit
  useLayoutEffect(() => {
    shiftGuardRef.current?.update();
    // Expanding a shelf or hiding the empty state shifts offsets even for stationary rows.
    const shelvesUnchanged = previousShelfLayoutKeyRef.current === shelfLayoutKey;
    previousShelfLayoutKeyRef.current = shelfLayoutKey;
    listMotionRef.current?.update(listMotionPass.animate && shelvesUnchanged);
  }, [listMotionPass, shelfLayoutKey]);
  // Both the hover and the move feed this: dnd-kit only reports a hover when
  // the row under the pointer changes, so a side read there alone never
  // flipped while the pointer crossed the row it was already over.
  const handleThreadDragOver = (event: DragOverEvent | DragMoveEvent) => {
    restingGapsRef.current = null;
    const draggedGroupKey = sidebarGroupKeyFromItemId(String(event.active.id));
    const activeRect = event.active.rect.current.translated;
    const overId = event.over === null ? null : String(event.over.id);
    const liveOverRect =
      (overId === null ? null : sidebarRowRect(threadListRef.current, overId)) ??
      event.over?.rect ??
      null;
    const overRect =
      liveOverRect === null
        ? null
        : { top: restingY(liveOverRect.top), height: liveOverRect.height };
    // The pointer, not the card: a modifier holds the card below the Pinned
    // label, so near the top of the list the card trails the hand by a couple
    // of dozen pixels and every decision taken on it is taken too low.
    // The hand, read in the same list the rows are read in.
    const pointerY = pointerRef.current === null ? null : restingY(pointerRef.current.y);
    const reach = pointerY ?? (activeRect === null ? null : activeRect.top + activeRect.height / 2);
    const hoveredSide: "above" | "below" | undefined =
      reach === null || overRect === null
        ? undefined
        : reach < overRect.top + overRect.height / 2
          ? "above"
          : "below";
    const target = !event.over
      ? null
      : draggedGroupKey === null
        ? resolveSidebarDropTarget(
            sidebarListItems,
            String(event.active.id),
            String(event.over.id),
            hoveredSide,
          )
        : planSidebarGroupMove(
            sidebarListItems,
            String(event.active.id),
            String(event.over.id),
            hoveredSide,
          );
    const overItem =
      overId === null
        ? undefined
        : sidebarListItems.find((item) => sidebarListItemId(item) === overId);
    // Only where a group can exist. Joining a settled or snoozed row made a
    // manual group the layout never renders, which took the thread out of its
    // ticket's group with no row left to take it out of.
    const joinableSection =
      overItem !== undefined &&
      overItem.kind !== "marker" &&
      (overItem.section === "active" || overItem.section === "working");
    const joinable =
      draggedGroupKey === null &&
      joinableSection &&
      (overItem.kind === "group" ||
        (overItem.kind === "thread" && !groupEntryByThreadKey.has(overItem.key)));
    const joinTargetId =
      !isContextDrag &&
      event.over !== null &&
      activeRect !== null &&
      joinable &&
      overId !== event.active.id &&
      reach !== null &&
      overRect !== null &&
      isGroupJoinHover({
        activeTop: reach,
        activeHeight: 0,
        overTop: overRect.top,
        overHeight: overRect.height,
      })
        ? overId
        : null;
    // The edge of the hovered row the drop belongs to, read from the dragged
    // card itself: the row it is nearest the top of is the row it goes above.
    // Over the dragged row, a shelf boundary or anywhere a group may not land, the
    // last zone is held rather than blinked out, which reads as flicker.
    const anchorRow = overId === null || overId === event.active.id ? null : (overItem ?? null);
    // A shelf with no rows of its own shows a well where its first row would
    // go, and two wells are two answers to one gesture.
    const shelfWell =
      target !== null &&
      (target.section === "pinned"
        ? pinnedThreads.length === 0
        : target.section === "settled"
          ? settledThreads.length === 0
          : activeThreads.length === 0);
    const nextAnchor: SidebarDropSlot | "hold" | null =
      joinTargetId !== null || hoveredSide === undefined || shelfWell
        ? null
        : anchorRow === null || anchorRow.kind === "marker" || target === null
          ? "hold"
          : { id: overId!, side: hoveredSide };
    // The band under a shelf is that shelf's own last slot, and a group
    // already on it has no use for it: there, the only thing the gesture can
    // mean is leaving. Without this the hand stops just short of the inbox and
    // the release reorders the shelf it never left.
    const leavingShelf =
      draggedGroupKey !== null &&
      dragState?.activeSection === "pinned" &&
      overId === sidebarMarkerId("pinned-divider");
    const groupShelf =
      draggedGroupKey === null
        ? null
        : leavingShelf
          ? "active"
          : groupShelfDrop(overId, hoveredSide);
    setDragState((current) => {
      if (current === null || current.activeKey !== String(event.active.id)) return current;
      const nextSection = target?.section ?? groupShelf;
      const insertAnchor = nextAnchor === "hold" ? current.insertAnchor : nextAnchor;
      // Pointer moves arrive at the frame rate; a fresh object for each one
      // re-renders the whole sidebar, which is most of a drag's cost.
      if (
        current.targetSection === nextSection &&
        current.joinTargetId === joinTargetId &&
        current.insertAnchor?.id === insertAnchor?.id &&
        current.insertAnchor?.side === insertAnchor?.side
      )
        return current;
      return { ...current, targetSection: nextSection, joinTargetId, insertAnchor };
    });
  };
  const sortableIds = sidebarListItems.map(sidebarListItemId);
  const operableEnvironments = useEnvironmentsWithScope(
    connectedEnvironmentIds.map((environmentId) => ({ environmentId })),
    AuthOrchestrationOperateScope,
  );
  const reorderableKeys = new Set(
    [...draggableThreadKeys].filter((key) => {
      const thread = threadByKey.get(key);
      return thread && operableEnvironments.has(thread.environmentId);
    }),
  );
  const draggedThreadKey = dragState?.activeKey;
  const draggedFromSection = dragState?.activeSection;
  const dragActivationY = dragState?.activationY;
  const isGroupJoinable = sidebarGroupKeyFromItemId(draggedThreadKey ?? "") === null;
  const isJoinableTargetId = (id: string) => {
    const item = sidebarListItems.find((candidate) => sidebarListItemId(candidate) === id);
    if (item === undefined || item.kind === "marker") return false;
    // A group is joined through its own row; its members are only places to insert.
    if (item.kind === "thread" && groupEntryByThreadKey.has(item.key)) return false;
    return item.section === "active" || item.section === "working";
  };
  /**
   * A position in the list with no gap open. Deciding on the gapped layout moves the gap and the
   * rows with it, skipping rows under the hand. Only gap above the point counts, holding still
   * inside one (hysteresis); a shelf's standing well is open all drag and part of the rest.
   */
  const restingY = useStableCallback((y: number) => {
    // Measured once per step of the gesture: the collision pass asks this for
    // every row, and a list where every interstice is a gap would otherwise
    // read every gap's box once per row.
    const gaps =
      restingGapsRef.current ??
      (restingGapsRef.current = [
        ...(threadListRef.current?.querySelectorAll<HTMLElement>(
          '[data-testid="sidebar-drop-zone"]',
        ) ?? []),
      ]
        .map((node) => node.getBoundingClientRect())
        .filter((rect) => rect.height > 0)
        .map((rect) => ({ top: rect.top, height: rect.height })));
    let shift = 0;
    for (const gap of gaps) shift += Math.min(gap.height, Math.max(0, y - gap.top));
    return y - shift;
  });
  // The hand's own position, which only the collision pass is given. Every
  // decision a move takes is taken on it rather than on the dragged card: the
  // card is held below the Pinned label and is half a card tall, so its centre
  // answers for a point the hand is nowhere near.
  const trackPointer =
    (detection: CollisionDetection): CollisionDetection =>
    (args) => {
      restingGapsRef.current = null;
      if (args.pointerCoordinates !== null) pointerRef.current = args.pointerCoordinates;
      return detection(args);
    };
  /**
   * Pinning or settling a whole group, which is what releasing its row on a
   * shelf means. The group has no move to plan there — it is leaving the inbox
   * — so the shelf is read from the list rather than from a drop target.
   */
  const groupShelfDrop = (overId: string | null, side?: "above" | "below") => {
    if (overId === null) return null;
    const section = sidebarSectionAtSlot(sidebarListItems, overId, side);
    return section === "pinned" || section === "settled" ? section : null;
  };
  const dndCollisionDetection = trackPointer(
    (() => {
      if (draggedThreadKey === undefined || draggedFromSection === undefined)
        return createSidebarCollisionDetection(() => true);
      const draggedGroupKey = sidebarGroupKeyFromItemId(draggedThreadKey);
      if (draggedGroupKey !== null) {
        return createSidebarCollisionDetection(
          // The collision pass has no side to offer, so a marker counts when
          // either of its sides is a shelf.
          (id) =>
            planSidebarGroupMove(sidebarListItems, draggedThreadKey, id) !== null ||
            groupShelfDrop(id) !== null ||
            groupShelfDrop(id, "below") !== null,
          { items: sidebarListItems, activationY: dragActivationY ?? null, restingY },
        );
      }
      const source = threadByKey.get(draggedThreadKey);
      if (source === undefined) return createSidebarCollisionDetection(() => false);
      return createSidebarCollisionDetection(
        (id) => {
          // A no-op insertion row is still a join candidate (its middle groups into it,
          // and the dragged row's neighbour is the first anyone groups with); the plan
          // below decides whether an insertion there would do anything.
          if (id !== draggedThreadKey && isJoinableTargetId(id) && isGroupJoinable) return true;
          const target = resolveSidebarDropTarget(sidebarListItems, draggedThreadKey, id);
          if (target === null) return false;
          return (
            planSidebarThreadDrop({
              activeKey: draggedThreadKey,
              activeSection: draggedFromSection,
              activePinned: source.pinnedAt != null,
              activeSettled: source.settledOverride === "settled",
              supportsSettlement: serverConfigs.has(source.environmentId),
              target,
              pinnedOrder: pinnedKeys,
              pinnedKeysById,
              reorderableKeys,
              activeOrder: activeKeys,
              activeKeysById,
            }).kind !== "none"
          );
        },
        {
          items: sidebarListItems,
          activationY: dragActivationY ?? null,
          restingY,
        },
      );
    })(),
  );
  /**
   * A drop onto a row, rather than between two. It only rearranges this
   * device's grouping, so nothing goes to the server and the optimistic-drop
   * machinery the ordinary drops use stays out of it.
   */
  const applyGroupDrop = (draggedKey: string, joinTargetId: string) => {
    const targetGroupKey = sidebarGroupKeyFromItemId(joinTargetId);
    const targetThreadKey = targetGroupKey === null ? joinTargetId : null;
    const targetTitle =
      targetThreadKey === null ? null : (threadByKey.get(targetThreadKey)?.title ?? null);
    const draggedTitle = threadByKey.get(draggedKey)?.title ?? null;
    const drop = {
      draggedKey,
      targetGroupKey,
      targetGroupMembers:
        targetGroupKey === null ? [] : membersOfGroup(targetGroupKey).map((member) => member.key),
      targetThreadKey,
      newGroupId: randomUUID(),
      newGroupName: suggestGroupName(
        [targetTitle, draggedTitle].flatMap((title) => (title === null ? [] : [title])),
        messages,
      ),
    };
    const plan = planGroupDrop({ manualGroups, ...drop });
    if (plan === null) return;
    // Replanned against what is stored rather than against the pruned view of
    // it: a group whose environment has not finished loading is missing from
    // that view, and writing it back would delete the group for good.
    setManualGroups(
      (current) => planGroupDrop({ manualGroups: current, ...drop })?.manualGroups ?? current,
    );
    // Dropping a thread into a group is the opposite statement to having taken
    // it out of one, so it clears the removal rather than fighting it.
    setUngroupedThreads((current) => ungroupedKeysWithout(current, [draggedKey]));
    setRenamingGroupKey(plan.renameKey);
  };

  /**
   * Put a group where its row was dropped.
   *
   * Its members carry the order, so the move is theirs: they take consecutive
   * keys at the slot the block landed on, and the ordinary assignment path
   * writes them. One drop, one arrangement, exactly as dragging a thread.
   */
  const moveGroup = (groupItemId: string, overId: string | null, side?: "above" | "below") => {
    if (overId === null) return;
    const memberKeys = groupItemMemberKeys(groupItemId);
    const target = planSidebarGroupMove(sidebarListItems, groupItemId, overId, side);
    if (target === null) return;
    // The same gate `planSidebarThreadDrop` applies to a thread: only rows the
    // user may place take part, and a plan reaching any other row is no plan.
    const writable = reorderableKeys;
    if (!memberKeys.every((key) => writable.has(key))) return;
    const orderedIds = target.activeOrder.filter(
      (key) => writable.has(key) || activeKeysById.get(key) != null,
    );
    const keysById = new Map(activeKeysById);
    const assignments: Array<{ readonly id: string; readonly orderKey: string }> = [];
    for (const memberKey of memberKeys) {
      for (const assignment of planPinnedReorder({
        orderedIds,
        keysById,
        movedId: memberKey,
        writableIds: writable,
        // oxlint-disable-next-line react/purity -- runs in an event handler (oxc#27309)
        topKey: activeOrderKeyAt(Date.now()),
      })) {
        keysById.set(assignment.id, assignment.orderKey);
        assignments.push(assignment);
      }
    }
    if (assignments.length === 0 || !assignments.every(({ id }) => writable.has(id))) return;
    const assignedKeys = new Map(assignments.map(({ id, orderKey }) => [id, orderKey]));
    if (
      !checkThreadOperations(
        [...assignedKeys.keys()].flatMap((key) => {
          const thread = threadByAnyKey.get(key);
          return thread ? [thread] : [];
        }),
      )
    )
      return;
    const drop = {
      key: memberKeys[0]!,
      sourceSection: "active" as const,
      section: "active" as const,
      // oxlint-disable-next-line react/purity -- runs in an event handler (oxc#27309)
      occurredAt: new Date().toISOString(),
      clearsSnooze: false,
      order: target.activeOrder,
      keysAtDrop: activeKeysById,
      assignedKeys,
    };
    setOptimisticDrop(drop);
    void (async () => {
      for (const [threadKey, orderKey] of assignedKeys) {
        const thread = threadByAnyKey.get(threadKey);
        if (thread === undefined) continue;
        const result = await reorderActiveThread(
          scopeThreadRef(thread.environmentId, thread.id),
          orderKey,
        );
        if (result._tag === "Success") continue;
        setOptimisticDrop((current) => (current === drop ? null : current));
        if (!isAtomCommandInterrupted(result)) {
          const error = squashAtomCommandFailure(result);
          toastManager.add(
            stackedThreadToast({
              type: "error",
              title: gt`Failed to reorder active threads`,
              description: error instanceof Error ? error.message : gt`An error occurred.`,
            }),
          );
        }
        return;
      }
    })();
  };
  const handleThreadDragEnd = (event: DragEndEvent) => {
    if (projectFolders !== null) return;
    const activeKey = String(event.active.id);
    const joinTargetId = dragState?.joinTargetId ?? null;
    if (joinTargetId !== null) {
      applyGroupDrop(activeKey, joinTargetId);
      return;
    }
    const draggedGroupKey = sidebarGroupKeyFromItemId(activeKey);
    if (draggedGroupKey !== null) {
      // A shelf takes or gives back the whole group, thread by thread: the
      // same thing its row's own Settle and Un-settle do.
      const shelf = dragState?.targetSection;
      const shelved = dragState?.activeSection;
      const members = groupItemMemberKeys(activeKey);
      if (shelf === "settled" || shelf === "pinned") {
        if (shelf === shelved) {
          moveGroup(
            activeKey,
            event.over === null ? null : String(event.over.id),
            dragState?.insertAnchor?.side,
          );
          return;
        }
        if (shelf === "settled") settleThreads(members);
        else pinThreads(members);
        return;
      }
      if (shelved === "settled" || shelved === "pinned") {
        if (shelved === "settled") unsettleThreads(members);
        else unpinThreads(members);
        return;
      }
      // Snoozed is no drop target of its own: a release still over it lands
      // nowhere, and only one that reaches the inbox wakes the group.
      if (shelved === "snoozed") {
        if (shelf === "active" || shelf === "working") unsnoozeThreads(members);
        return;
      }
      moveGroup(
        activeKey,
        event.over === null ? null : String(event.over.id),
        dragState?.insertAnchor?.side,
      );
      return;
    }
    // The gap it was released in says which group it belongs to, the way the
    // rail says which rows are in one: dropped between two of a group's rows
    // it joins them, dropped anywhere else it leaves the group it was in.
    const anchor = dragState?.insertAnchor ?? null;
    const slotGroupKey =
      anchor === null
        ? null
        : groupKeyAtSidebarSlot(
            sidebarListItems,
            anchor,
            activeKey,
            (key) => groupEntryByThreadKey.get(key)?.group.key ?? null,
          );
    const currentGroupKey = groupEntryByThreadKey.get(activeKey)?.group.key ?? null;
    if (slotGroupKey !== null && slotGroupKey !== currentGroupKey) {
      applyGroupDrop(activeKey, sidebarGroupItemId(slotGroupKey));
    } else if (slotGroupKey === null && currentGroupKey !== null) {
      const title = threadByAnyKey.get(activeKey)?.title ?? "";
      setManualGroups((current) => removeFromManualGroups(current, [activeKey]));
      setUngroupedThreads((current) => ungroupedKeysWith(current, [{ key: activeKey, title }]));
    }
    const activeSection = sectionByThreadKey.get(activeKey);
    // `over`, not the fresher collisions: the insert anchor shown in the list was
    // derived from it, and the drop has to land in the zone the user saw.
    const target =
      event.over === null
        ? null
        : resolveSidebarDropTarget(
            sidebarListItems,
            activeKey,
            String(event.over.id),
            dragState?.insertAnchor?.side,
          );
    const activeThread = threadByKey.get(activeKey);
    if (activeSection === undefined || target === null || activeThread === undefined) return;
    const threadRef = scopeThreadRef(activeThread.environmentId, activeThread.id);
    const plan = planSidebarThreadDrop({
      activeKey,
      activeSection,
      activePinned: activeThread.pinnedAt != null,
      activeSettled: activeThread.settledOverride === "settled",
      supportsSettlement: serverConfigs.has(activeThread.environmentId),
      target,
      pinnedOrder: pinnedKeys,
      pinnedKeysById,
      reorderableKeys,
      activeOrder: activeKeys,
      activeKeysById,
    });
    if (plan.kind === "none") return;
    if (plan.kind === "settle" && settlingThreadKeysRef.current.has(activeKey)) return;
    const assignments =
      plan.kind === "pin"
        ? [
            ...(plan.orderKey === undefined ? [] : [{ id: activeKey, orderKey: plan.orderKey }]),
            ...plan.extraAssignments,
          ]
        : plan.kind === "reorder-pinned" || plan.kind === "move-active"
          ? plan.assignments
          : [];
    if (
      !checkThreadOperations(
        [activeKey, ...assignments.map(({ id }) => id)].flatMap((key) => {
          const thread = threadByAnyKey.get(key);
          return thread ? [thread] : [];
        }),
      )
    )
      return;
    const drop = {
      key: activeKey,
      sourceSection: activeSection,
      section: target.section,
      // oxlint-disable-next-line react/purity -- runs in an event handler (oxc#27309)
      occurredAt: new Date().toISOString(),
      clearsSnooze:
        plan.kind === "pin" ||
        plan.kind === "settle" ||
        (plan.kind === "move-active" && plan.unsnooze),
      order: plan.kind === "settle" ? null : plan.order,
      // Stored keys, not sort keys: an unpinned row gaining its implied key is not a foreign write.
      keysAtDrop:
        target.section === "active"
          ? new Map([...threadByKey].map(([key, thread]) => [key, thread.activeOrderKey ?? null]))
          : pinnedKeysById,
      assignedKeys: new Map(assignments.map(({ id, orderKey }) => [id, orderKey])),
    };
    setOptimisticDrop(drop);
    void (async () => {
      const run = async (
        operation: Promise<AtomCommandResult<unknown, unknown>>,
        title: string,
      ) => {
        const result = await operation;
        if (result._tag === "Success") return true;
        setOptimisticDrop((current) => (current === drop ? null : current));
        if (!isAtomCommandInterrupted(result)) {
          const error = squashAtomCommandFailure(result);
          toastManager.add(
            stackedThreadToast({
              type: "error",
              title,
              description: thrownErrorMessage(error, m) ?? gt`An error occurred.`,
            }),
          );
        }
        return false;
      };
      switch (plan.kind) {
        case "settle": {
          settlingThreadKeysRef.current.add(activeKey);
          const navigateAfterSettle = planForwardNavigation(activeKey);
          if (navigateAfterSettle) departRouteThread(activeKey);
          const settled = await run(settleThread(threadRef), gt`Failed to settle thread`).finally(
            () => settlingThreadKeysRef.current.delete(activeKey),
          );
          if (
            settled &&
            shouldNavigateAfterThreadPark({
              threadKey: activeKey,
              currentThreadKey: readRouteThreadKey(router),
              action: "settle",
              now: new Date().toISOString(),
              thread: readThreadShell(threadRef),
            })
          )
            navigateAfterSettle?.();
          else stayOnRouteThread(activeKey);
          return;
        }
        case "move-active":
          if (plan.unpin && !(await run(unpinThread(threadRef), gt`Failed to unpin thread`)))
            return;
          if (
            plan.unsettle &&
            !(await run(unsettleThread(threadRef), gt`Failed to un-settle thread`))
          )
            return;
          if (plan.unsnooze && !(await run(unsnoozeThread(threadRef), gt`Failed to wake thread`)))
            return;
          break;
        case "pin":
          if (
            !(await run(
              pinThread(threadRef, plan.orderKey === undefined ? {} : { orderKey: plan.orderKey }),
              gt`Failed to pin thread`,
            ))
          )
            return;
          break;
        case "reorder-pinned":
          break;
      }
      const keyWrites = plan.kind === "pin" ? plan.extraAssignments : plan.assignments;
      for (const assignment of keyWrites) {
        const thread = threadByAnyKey.get(assignment.id);
        if (thread === undefined) continue;
        if (
          !(await run(
            (plan.kind === "move-active" ? reorderActiveThread : reorderPinnedThread)(
              scopeThreadRef(thread.environmentId, thread.id),
              assignment.orderKey,
            ),
            plan.kind === "move-active"
              ? gt`Failed to reorder active threads`
              : gt`Failed to reorder pinned threads`,
          ))
        )
          return;
      }
    })();
  };
  const performSnooze = async (
    threadRef: ScopedThreadRef,
    preset: Pick<SnoozePreset, "snoozedUntil">,
    opts: { coSnoozingKeys?: ReadonlySet<string> } = {},
  ) => {
    const threadKey = scopedThreadKey(threadRef);
    if (snoozingThreadKeysRef.current.has(threadKey)) {
      return { status: "skipped" } as const;
    }
    snoozingThreadKeysRef.current.add(threadKey);
    const navigateAfterSnooze = planForwardNavigation(threadKey, opts.coSnoozingKeys);
    if (navigateAfterSnooze) departRouteThread(threadKey);
    const result = await snoozeThread(threadRef, preset.snoozedUntil);
    snoozingThreadKeysRef.current.delete(threadKey);
    if (result._tag === "Failure") {
      stayOnRouteThread(threadKey);
      return isAtomCommandInterrupted(result)
        ? ({ status: "interrupted" } as const)
        : ({ status: "failure", error: squashAtomCommandFailure(result) } as const);
    }
    if (
      shouldNavigateAfterThreadPark({
        threadKey,
        currentThreadKey: readRouteThreadKey(router),
        action: "snooze",
        now: new Date().toISOString(),
        thread: readThreadShell(threadRef),
      })
    ) {
      navigateAfterSnooze?.();
    } else {
      stayOnRouteThread(threadKey);
    }
    return { status: "success" } as const;
  };
  const attemptSnooze = useStableCallback(
    (
      threadRef: ScopedThreadRef,
      preset: Pick<SnoozePreset, "snoozedUntil">,
      opts: { coSnoozingKeys?: ReadonlySet<string> } = {},
    ) => {
      void (async () => {
        const outcome = await performSnooze(threadRef, preset, opts);
        if (outcome.status === "failure") {
          toastManager.add(
            stackedThreadToast({
              type: "error",
              title: gt`Failed to snooze thread`,
              description: thrownErrorMessage(outcome.error, m) ?? gt`An error occurred.`,
            }),
          );
          return;
        }
      })();
    },
  );
  const snoozeThreads = useStableCallback(
    (threadKeys: readonly string[], preset: Pick<SnoozePreset, "snoozedUntil">) => {
      const coSnoozingKeys = new Set(threadKeys);
      for (const threadKey of threadKeys) {
        // By any key, like its siblings: the rows a fold hides are the whole of
        // what a folded group's own Snooze is asked to reach.
        const thread = threadByAnyKey.get(threadKey);
        if (!thread) continue;
        attemptSnooze(scopeThreadRef(thread.environmentId, thread.id), preset, { coSnoozingKeys });
      }
    },
  );

  const handleMultiSelectContextMenu = useStableCallback(
    async (position: { x: number; y: number }, source: ContextMenuSource) => {
      const api = readLocalApi();
      if (!api) return;
      const selectedThreadKeys = [...useThreadSelectionStore.getState().selectedThreadKeys];
      const threadKeys = selectedThreadKeys.filter((threadKey) =>
        threadByKeyRef.current.has(threadKey),
      );
      if (threadKeys.length === 0) return;
      const count = threadKeys.length;
      const selectionNow = new Date();
      const selectedThreads = threadKeys.flatMap((threadKey) => {
        const thread = threadByKeyRef.current.get(threadKey);
        return thread ? [thread] : [];
      });
      const settlingThreads = selectedThreads.filter(
        (thread) => thread.settledOverride !== "settled",
      );
      const canSnoozeSelection = selectedThreads.every(
        (thread) =>
          serverConfigs.has(thread.environmentId) &&
          canSnooze(thread, { now: selectionNow.toISOString() }),
      );
      const titleRegenerationThreads = selectedThreads.filter((thread) =>
        serverConfigs.has(thread.environmentId),
      );
      const regeneratableTitleThreads = titleRegenerationThreads.filter(
        (thread) => thread.titleRegeneration == null,
      );
      const titleRegenerationMenuItem = buildBulkTitleRegenerationContextMenuItem({
        supportedCount: titleRegenerationThreads.length,
        actionableCount: regeneratableTitleThreads.length,
      });
      const pinnedSelectedThreads = selectedThreads.filter(
        (thread) => serverConfigs.has(thread.environmentId) && thread.pinnedAt != null,
      );
      const unpinMenuItem = buildBulkUnpinContextMenuItem({
        pinnedCount: pinnedSelectedThreads.length,
      });
      // Same rule as the single-thread menu: only a settled, completed run can be marked unread.
      const markUnreadThreads = selectedThreads.filter(
        (thread) =>
          canMarkLatestRunUnread(thread.latestRun) && threadRuntimeCanArchive(thread.runtime),
      );
      // Presets sync across environments, so the first selected thread's stand for all.
      const menuOpenedAt = new Date();
      const snoozePresets = resolveSnoozePresets(
        menuOpenedAt,
        timestampFormat,
        selectedThreads[0]!.environmentId,
      );
      const clicked = await settlePromise(() =>
        api.contextMenu.show(
          [
            ...(unpinMenuItem
              ? [{ ...unpinMenuItem, disabled: !canOperateThreads(pinnedSelectedThreads) }]
              : []),
            {
              id: "settle",
              label: gt`Settle (${{ count: settlingThreads.length }})`,
              disabled: settlingThreads.length === 0 || !canOperateThreads(settlingThreads, true),
            },
            ...(canSnoozeSelection
              ? [
                  {
                    id: "snooze",
                    label: gt`Snooze (${{ count }})`,
                    disabled: !canOperateThreads(selectedThreads, true),
                    children: [
                      ...snoozePresets.map((preset) => ({
                        id: `snooze:${preset.id}`,
                        label: preset.label,
                        detail: preset.whenLabel,
                        disabled: !canOperateThreads(selectedThreads, true),
                      })),
                      {
                        id: "snooze:custom",
                        label: gt`Custom…`,
                        separatorBefore: snoozePresets.length > 0,
                        disabled: !canOperateThreads(selectedThreads, true),
                      },
                    ],
                  },
                ]
              : []),
            ...(titleRegenerationMenuItem
              ? [
                  {
                    ...titleRegenerationMenuItem,
                    disabled:
                      titleRegenerationMenuItem.disabled ||
                      !canOperateThreads(regeneratableTitleThreads),
                  },
                ]
              : []),
            ...(count > 1 && projectFolders === null
              ? [{ id: "group", label: gt`Group (${{ count }})`, separatorBefore: true }]
              : []),
            ...(markUnreadThreads.length > 0
              ? [
                  {
                    id: "mark-unread" as const,
                    label: gt`Mark unread (${{ count: markUnreadThreads.length }})`,
                  },
                ]
              : []),
            {
              id: "delete",
              label: gt`Delete (${{ count }})`,
              destructive: true,
              disabled: !canOperateThreads(selectedThreads),
            },
          ],
          position,
          source,
        ),
      );
      if (clicked._tag === "Failure" || clicked.value === null) return;
      // Grouping is a local arrangement, so it skips the operate-scope gate
      // the server-side actions below go through.
      if (clicked.value === "group") {
        const id = randomUUID();
        setManualGroups((current) =>
          addManualGroup(current, {
            id,
            name: suggestGroupName(
              selectedThreads.map((thread) => thread.title),
              messages,
            ),
            members: threadKeys,
          }),
        );
        setUngroupedThreads((current) => ungroupedKeysWithout(current, threadKeys));
        clearSelection();
        setRenamingGroupKey(manualGroupKey(id));
        return;
      }
      const actionTargets =
        clicked.value === "unpin"
          ? pinnedSelectedThreads
          : clicked.value === "regenerate-title"
            ? regeneratableTitleThreads
            : clicked.value === "settle"
              ? settlingThreads.flatMap((thread) => {
                  const current = threadByKeyRef.current.get(
                    scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
                  );
                  return current && current.settledOverride !== "settled" ? [current] : [];
                })
              : selectedThreads;
      if (clicked.value === "settle" && actionTargets.length === 0) return;
      if (
        clicked.value !== "mark-unread" &&
        !checkThreadOperations(actionTargets, isThreadTriageAction(clicked.value))
      )
        return;
      if (clicked.value?.startsWith("snooze:")) {
        const preset =
          clicked.value === "snooze:custom"
            ? await requestCustomSnooze()
            : pickSnoozePreset(
                snoozePresets,
                clicked.value.slice("snooze:".length),
                timestampFormat,
                selectedThreads[0]!.environmentId,
              );
        if (preset) {
          const coSnoozingKeys = new Set(threadKeys);
          clearSelection();
          const outcomes = await Promise.all(
            selectedThreads.map(async (thread) => {
              const threadRef = scopeThreadRef(thread.environmentId, thread.id);
              const outcome = await performSnooze(threadRef, preset, { coSnoozingKeys });
              return { outcome, threadRef };
            }),
          );
          const snoozedThreadRefs = outcomes.flatMap(({ outcome, threadRef }) =>
            outcome.status === "success" ? [threadRef] : [],
          );
          const failures = outcomes.flatMap(({ outcome }) =>
            outcome.status === "failure" ? [outcome.error] : [],
          );

          if (failures.length > 0) {
            const firstError = failures[0];
            toastManager.add(
              stackedThreadToast({
                type: "error",
                title:
                  snoozedThreadRefs.length > 0
                    ? gt`${plural(
                        { count: failures.length },
                        {
                          one: part`Failed to snooze ${{ count: failures.length }} thread`,
                          other: part`Failed to snooze ${{ count: failures.length }} threads`,
                        },
                      )}`
                    : gt`Failed to snooze threads`,
                description: thrownErrorMessage(firstError, m) ?? gt`An error occurred.`,
              }),
            );
          }
        }
        return;
      }
      if (clicked.value === "unpin") {
        for (const thread of pinnedSelectedThreads) {
          attemptUnpin(scopeThreadRef(thread.environmentId, thread.id));
        }
        clearSelection();
        return;
      }
      if (clicked.value === "regenerate-title") {
        clearSelection();
        const toast = titleRegenerationToast(
          await Promise.all(
            regeneratableTitleThreads.map((thread) =>
              regenerateThreadTitle({
                environmentId: thread.environmentId,
                input: { threadId: thread.id },
              }),
            ),
          ),
        );
        if (toast) toastManager.add(toast);
        return;
      }
      if (clicked.value === "settle") {
        settleThreads(
          actionTargets.map((thread) =>
            scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
          ),
        );
        clearSelection();
        return;
      }
      if (clicked.value === "mark-unread") {
        for (const thread of markUnreadThreads) {
          markThreadUnread(scopeThreadRef(thread.environmentId, thread.id));
        }
        clearSelection();
        return;
      }
      if (clicked.value !== "delete") return;
      if (confirmThreadDelete) {
        const confirmed = await settlePromise(() =>
          api.dialogs.confirm(
            [
              gt`${plural(
                { count },
                {
                  one: part`Delete ${{ count }} thread?`,
                  other: part`Delete ${{ count }} threads?`,
                },
              )}`,
              gt`This permanently clears conversation history for these threads.`,
            ].join("\n"),
            { variant: "destructive" },
          ),
        );
        if (confirmed._tag === "Failure" || !confirmed.value) return;
      }
      if (
        !checkThreadOperations(
          threadKeys.flatMap((threadKey) => {
            const thread = threadByKeyRef.current.get(threadKey);
            return thread ? [thread] : [];
          }),
        )
      )
        return;
      const { deletedThreadKeys, firstFailure } = await deleteSelectedThreadEntries({
        entries: threadKeys.map((threadKey) => ({ threadKey })),
        delete: async ({ threadKey }, deletedThreadKeys) => {
          const thread = threadByKeyRef.current.get(threadKey);
          if (!thread) return null;
          return deleteThread(scopeThreadRef(thread.environmentId, thread.id), {
            deletedThreadKeys,
          });
        },
      });
      if (firstFailure !== null) {
        const firstError = squashAtomCommandFailure(firstFailure);
        toastManager.add(
          stackedThreadToast({
            type: "error",
            title: gt`Failed to delete threads`,
            description: thrownErrorMessage(firstError, m) ?? gt`An error occurred.`,
          }),
        );
      }
      removeFromSelection(
        getThreadKeysToDeselectAfterDelete(selectedThreadKeys, deletedThreadKeys, (threadKey) => {
          const threadRef = parseScopedThreadKey(threadKey);
          return threadRef !== null && readThreadShell(threadRef) !== null;
        }),
      );
    },
  );

  const handleDraftContextMenu = useStableCallback(
    (draftId: DraftId, position: { x: number; y: number }, source: ContextMenuSource) => {
      void (async () => {
        const api = readLocalApi();
        const session = useComposerDraftStore.getState().getDraftSession(draftId);
        if (!api || !session || session.promotedTo) return;
        const projectGroup = projectGroupsRef.current.find((group) =>
          group.memberProjectRefs.some(
            (ref) =>
              ref.environmentId === session.environmentId && ref.projectId === session.projectId,
          ),
        );
        const workspacePath =
          session.worktreePath ??
          projectByKey.get(`${session.environmentId}:${session.projectId}`)?.workspaceRoot;
        const clicked = await settlePromise(() =>
          api.contextMenu.show(
            buildDraftActionMenuItems({
              hasPath: Boolean(workspacePath),
              hasBranch: Boolean(session.branch),
              hasProject: projectGroup != null,
            }),
            position,
            source,
          ),
        );
        if (clicked._tag === "Failure") return;
        switch (clicked.value) {
          case "project-settings":
            if (projectGroup)
              openProjectSettings(projectGroup, {
                environmentId: session.environmentId,
                projectId: session.projectId,
              });
            return;
          case "copy-path":
            if (workspacePath) copyPathToClipboard(workspacePath, { path: workspacePath });
            return;
          case "copy-branch":
            if (session.branch) copyBranchToClipboard(session.branch, { branch: session.branch });
            return;
          case "discard": {
            // The menu may outlive draft promotion; discarding then would strand the send.
            const current = useComposerDraftStore.getState().getDraftSession(draftId);
            if (current && !current.promotedTo) discardComposerDraft(draftId);
            return;
          }
        }
      })();
    },
  );

  const handleCommitGroupRename = useStableCallback((groupKey: string, name: string) => {
    setManualGroups((current) => renameManualGroup(current, groupKey, name));
    setRenamingGroupKey(null);
  });
  const handleCancelGroupRename = useStableCallback(() => setRenamingGroupKey(null));

  const handleGroupContextMenu = useStableCallback(
    (groupKey: string, position: { x: number; y: number }) => {
      void (async () => {
        const api = readLocalApi();
        if (!api) return;
        const members = membersOfGroup(groupKey);
        const clicked = await settlePromise(() =>
          api.contextMenu.show(
            [
              { id: "rename", label: gt`Rename group` },
              { id: "ungroup", label: gt`Ungroup`, destructive: true },
            ],
            position,
          ),
        );
        if (clicked._tag === "Failure" || clicked.value === null) return;
        if (clicked.value === "rename") {
          // A group read off the titles has no name of its own to change, so
          // renaming it is where it becomes one of yours — the same conversion
          // a drop onto it performs, under the name it already had.
          if (manualGroupNameOf(manualGroupsRef.current, groupKey) === null) {
            const id = randomUUID();
            setManualGroups((current) =>
              addManualGroup(current, {
                id,
                name: groupKey,
                members: members.map((member) => member.key),
              }),
            );
            setRenamingGroupKey(manualGroupKey(id));
            return;
          }
          setRenamingGroupKey(groupKey);
        }
        if (clicked.value === "ungroup") {
          // Both halves, whichever kind of group this is: the membership goes,
          // and the titles that would re-form the group are refused. Without
          // the second, taking apart a group built around a ticket lasted
          // exactly as long as the next render.
          setManualGroups((current) => dropManualGroup(current, groupKey));
          setUngroupedThreads((current) => ungroupedKeysWith(current, members));
        }
      })();
    },
  );

  const handleThreadContextMenu = useStableCallback(
    (
      threadRef: ScopedThreadRef,
      position: { x: number; y: number },
      source: ContextMenuSource,
      fromSearch = false,
    ) => {
      void (async () => {
        const api = readLocalApi();
        if (!api) return;
        const threadKey = scopedThreadKey(threadRef);
        const selectionState = useThreadSelectionStore.getState();
        // Search results are not selectable rows, so they always act on their own thread.
        if (
          !fromSearch &&
          selectionState.hasSelection() &&
          selectionState.selectedThreadKeys.has(threadKey)
        ) {
          await handleMultiSelectContextMenu(position, source);
          return;
        }
        // Search results also reach threads in collapsed shelves, which are not rendered rows.
        const thread =
          threadByKeyRef.current.get(threadKey) ??
          searchableThreads.find((candidate) => threadShellKey(candidate) === threadKey);
        if (!thread) return;
        const threadWorkspacePath =
          thread.worktreePath ??
          projectByKey.get(`${thread.environmentId}:${thread.projectId}`)?.workspaceRoot ??
          null;
        const configLoaded = serverConfigs.has(thread.environmentId);
        const supportsAutoSettleOptOut =
          serverConfigs.get(thread.environmentId)?.environment.capabilities
            .threadAutoSettleOptOut === true;
        const isRegeneratingTitle = thread.titleRegeneration != null;
        const isSettled = settledThreadKeysRef.current.has(threadKey);
        const isSnoozed = snoozedThreadKeysRef.current.has(threadKey);
        const isPinned = thread.pinnedAt != null;
        const snoozePresets = resolveSnoozePresets(
          new Date(),
          timestampFormat,
          thread.environmentId,
        );
        const threadProjectGroup =
          projectGroupsRef.current.find((project) =>
            project.memberProjectRefs.some(
              (projectRef) =>
                projectRef.environmentId === thread.environmentId &&
                projectRef.projectId === thread.projectId,
            ),
          ) ?? null;
        const clicked = await settlePromise(() =>
          api.contextMenu.show(
            buildThreadActionMenuItems({
              canOperate: readEnvironmentScope(
                threadRef.environmentId,
                AuthOrchestrationOperateScope,
              ),
              canTriage: threadTriagePermitted(threadRef.environmentId),
              branch: thread.branch ?? null,
              // An archived project is not a filter choice.
              projectFilter:
                threadProjectGroup && !threadProjectGroup.archived
                  ? {
                      label: threadProjectGroup.displayName,
                      isActive: projectScopeKeys.includes(threadProjectGroup.projectKey),
                    }
                  : null,
              isPinned,
              // A group that is on screen, which a lone thread whose title
              // names a ticket is not: nothing would be left to leave.
              inGroup: liveGroupKeys.has(groupKeyOf(thread) ?? ""),
              isSettled,
              autoSettleEnabled: thread.autoSettleDisabledAt == null,
              isSnoozed,
              canSnoozeNow: canSnooze(thread, { now: new Date().toISOString() }),
              isRegeneratingTitle,
              isRunning: !threadRuntimeCanArchive(thread.runtime),
              hasCompletedRun: canMarkLatestRunUnread(thread.latestRun),
              canShareWithGuest: appAtomRegistry.get(
                canShareWithGuestAtom(threadRef.environmentId),
              ),
              canMoveWorkspace:
                thread.lineage.relationshipToParent !== "subagent" &&
                threadCanStartHandoff(thread.handoff) &&
                readCanMoveThreadWorkspace(threadRef.environmentId),
              canContinueElsewhere:
                threadCanStartHandoff(thread.handoff) &&
                readCanMoveThreads(threadRef.environmentId),
              canTurnIntoProject: canTurnThreadIntoProject(threadRef),
              canRename: !fromSearch,
              supports: {
                settlement: configLoaded,
                autoSettleOptOut: supportsAutoSettleOptOut,
                snooze: configLoaded,
                pinning: configLoaded,
                titleRegeneration: configLoaded,
              },
              snoozePresets,
            }),
            position,
            source,
          ),
        );
        if (clicked._tag === "Failure" || clicked.value === null) return;
        if (
          threadActionRequiresOperate(clicked.value) &&
          !checkThreadOperations([thread], isThreadTriageAction(clicked.value))
        )
          return;
        if (clicked.value?.startsWith("snooze:")) {
          const preset =
            clicked.value === "snooze:custom"
              ? await requestCustomSnooze()
              : pickSnoozePreset(
                  snoozePresets,
                  clicked.value.slice("snooze:".length),
                  timestampFormat,
                  thread.environmentId,
                );
          if (preset) attemptSnooze(threadRef, preset);
          return;
        }
        switch (clicked.value) {
          case "filter-by-project":
            if (threadProjectGroup) {
              setProjectScopeKeys(
                projectScopeKeys.includes(threadProjectGroup.projectKey)
                  ? []
                  : [threadProjectGroup.projectKey],
              );
            }
            return;
          case "project-settings":
            if (threadProjectGroup)
              openProjectSettings(threadProjectGroup, {
                environmentId: threadRef.environmentId,
                projectId: thread.projectId,
              });
            return;
          case "new-thread-on-branch": {
            if (isMobile) setOpenMobile(false);
            const result = await settlePromise(() =>
              handleNewThread(scopeProjectRef(thread.environmentId, thread.projectId), {
                branch: thread.branch,
                worktreePath: thread.worktreePath,
                envMode: thread.worktreePath ? "worktree" : "local",
                startFromOrigin: false,
              }),
            );
            if (result._tag === "Failure") {
              const error = squashAtomCommandFailure(result);
              toastManager.add(
                stackedThreadToast({
                  type: "error",
                  title: gt`Could not create thread`,
                  description: thrownErrorMessage(error, m) ?? gt`An error occurred.`,
                }),
              );
            }
            return;
          }
          case "remove-from-group":
            setManualGroups((current) => removeFromManualGroups(current, [threadKey]));
            setUngroupedThreads((current) =>
              ungroupedKeysWith(current, [{ key: threadKey, title: thread.title }]),
            );
            return;
          case "settle":
            attemptSettle(threadRef);
            return;
          case "unsettle":
            attemptUnsettle(threadRef);
            return;
          case "unsnooze":
            attemptUnsnooze(threadRef);
            return;
          case "pin":
            attemptPin(threadRef);
            return;
          case "unpin":
            attemptUnpin(threadRef);
            return;
          case "turn-into-project": {
            const result = await turnThreadIntoProject(threadRef);
            if (result._tag === "Success") {
              toastManager.add({
                type: "success",
                title: gt`Project created`,
                description: thread.title,
              });
            } else if (!isAtomCommandInterrupted(result)) {
              const error = squashAtomCommandFailure(result);
              toastManager.add(
                stackedThreadToast({
                  type: "error",
                  title: gt`Could not turn thread into a project`,
                  description: thrownErrorMessage(error, m) ?? gt`An error occurred.`,
                }),
              );
            }
            return;
          }
          case "auto-settle:enabled":
          case "auto-settle:disabled": {
            const result = await setThreadAutoSettle(
              threadRef,
              clicked.value === "auto-settle:enabled",
            );
            if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
              const error = squashAtomCommandFailure(result);
              toastManager.add(
                stackedThreadToast({
                  type: "error",
                  title: gt`Failed to update auto-settle`,
                  description: thrownErrorMessage(error, m) ?? gt`An error occurred.`,
                }),
              );
            }
            return;
          }
          case "rename":
            startThreadRename(threadRef, thread.title);
            return;
          case "share-guest":
            openGuestShareDialog(threadRef);
            return;
          case "move-workspace":
            openThreadWorkspaceDialog(threadRef, "project");
            return;
          case "continue-elsewhere":
            openThreadHandoffDialog(threadRef);
            return;
          case "regenerate-title": {
            if (isRegeneratingTitle) return;
            const toast = titleRegenerationToast([
              await regenerateThreadTitle({
                environmentId: threadRef.environmentId,
                input: { threadId: threadRef.threadId },
              }),
            ]);
            if (toast) toastManager.add(toast);
            return;
          }
          case "mark-unread":
            markThreadUnread(threadRef);
            return;
          case "copy-path":
            if (!threadWorkspacePath) {
              toastManager.add(
                stackedThreadToast({
                  type: "error",
                  title: gt`Path unavailable`,
                  description: gt`This thread does not have a workspace path to copy.`,
                }),
              );
              return;
            }
            copyPathToClipboard(threadWorkspacePath, { path: threadWorkspacePath });
            return;
          case "copy-branch":
            if (thread.branch) {
              copyBranchToClipboard(thread.branch, { branch: thread.branch });
            }
            return;
          case "copy-thread":
            void copyThreadReference(
              threadChipCopyTarget(threadRef, thread.title, configuredHostedAppUrl(), m),
            );
            return;
          case "copy-thread-id":
            copyThreadIdToClipboard(thread.id, { threadId: thread.id });
            return;
          case "archive": {
            if (confirmThreadArchive) {
              const confirmed = await settlePromise(() =>
                api.dialogs.confirm(gt`Archive thread "${{ title: thread.title }}"?`),
              );
              if (confirmed._tag === "Failure" || !confirmed.value) return;
            }
            let didArchive = false;
            const result = await archiveThread(threadRef, {
              onArchived: () => {
                didArchive = true;
              },
            });
            if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
              const error = squashAtomCommandFailure(result);
              toastManager.add(
                stackedThreadToast({
                  type: "error",
                  title: didArchive
                    ? gt`Thread archived, but navigation failed`
                    : gt`Failed to archive thread`,
                  description: thrownErrorMessage(error, m) ?? gt`An error occurred.`,
                }),
              );
              return;
            }
            return;
          }
          case "delete": {
            if (confirmThreadDelete) {
              const confirmed = await settlePromise(() =>
                api.dialogs.confirm(
                  [
                    gt`Delete thread "${{ title: thread.title }}"?`,
                    gt`This permanently clears conversation history for this thread.`,
                  ].join("\n"),
                  { variant: "destructive" },
                ),
              );
              if (confirmed._tag === "Failure" || !confirmed.value) return;
            }
            const result = await deleteThread(threadRef);
            if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
              const error = squashAtomCommandFailure(result);
              toastManager.add(
                stackedThreadToast({
                  type: "error",
                  title: gt`Failed to delete thread`,
                  description: thrownErrorMessage(error, m) ?? gt`An error occurred.`,
                }),
              );
              return;
            }
            return;
          }
          default:
            return;
        }
      })();
    },
  );
  const handleSearchResultContextMenu = useStableCallback(
    (threadRef: ScopedThreadRef, position: { x: number; y: number }, source: ContextMenuSource) =>
      handleThreadContextMenu(threadRef, position, source, true),
  );

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribes to window keydown for thread navigation shortcuts using the current thread list
  useEffect(() => {
    const onWindowKeyDown = (event: KeyboardEvent, capture: boolean) => {
      if (event.defaultPrevented || event.repeat || isCommandPaletteOpen() || isModelPickerOpen()) {
        return;
      }
      if (isInsideKeybindingCapture(event.target)) return;
      const command = resolveShortcutCommand(event, keybindings, {
        platform: navigator.platform,
        matchCommand: (candidate) =>
          capture
            ? threadTraversalDirectionFromCommand(candidate) !== null
            : threadJumpIndexFromCommand(candidate) !== null,
        readContext: () => threadShortcutContext(routeThreadRef),
      });
      const navigateToRowKey = (targetRowKey: string | null) => {
        if (!targetRowKey) return false;
        const targetDraftId = draftIdByRowKey.get(targetRowKey);
        const targetThread = threadByKey.get(targetRowKey);
        if (targetDraftId === undefined && !targetThread) return false;
        event.preventDefault();
        event.stopPropagation();
        if (targetDraftId !== undefined) navigateToDraft(targetDraftId);
        else if (targetThread)
          navigateToThread(scopeThreadRef(targetThread.environmentId, targetThread.id));
        return true;
      };
      // Traversal runs before a focused editor can consume the key. Jumps wait for the
      // bubble phase, because focused widgets (the SSH host suggestions) claim them.
      const traversalDirection = capture ? threadTraversalDirectionFromCommand(command) : null;
      const jumpIndex = capture ? null : threadJumpIndexFromCommand(command ?? "");
      if (traversalDirection === null && jumpIndex === null) return;
      if (blockConfirmationShortcut(event)) return;
      if (traversalDirection !== null) {
        navigateToRowKey(
          resolveAdjacentThreadId({
            threadIds: orderedRowKeys,
            currentThreadId: routeRowKey,
            direction: traversalDirection,
          }),
        );
        return;
      }
      if (jumpIndex === null) return;
      navigateToRowKey(orderedRowKeys[jumpIndex] ?? null);
    };
    const onCaptureKeyDown = (event: KeyboardEvent) => onWindowKeyDown(event, true);
    const onBubbleKeyDown = (event: KeyboardEvent) => onWindowKeyDown(event, false);
    window.addEventListener("keydown", onCaptureKeyDown, true);
    window.addEventListener("keydown", onBubbleKeyDown);
    return () => {
      window.removeEventListener("keydown", onCaptureKeyDown, true);
      window.removeEventListener("keydown", onBubbleKeyDown);
    };
  }, [
    draftIdByRowKey,
    keybindings,
    navigateToDraft,
    navigateToThread,
    orderedRowKeys,
    routeRowKey,
    routeThreadRef,
    threadByKey,
  ]);

  const showJumpHints = useThreadJumpHintsVisible(keybindings, routeThreadRef);
  const draftJumpLabelById = showJumpHints
    ? new Map(
        listedDraftIds.flatMap((id) => {
          const label = jumpLabelByKey.get(`draft:${id}`);
          return label ? [[id, label] as const] : [];
        }),
      )
    : null;

  const handleNewThreadClick = (event?: ReactMouseEvent) => {
    const scopedProjectRef = resolveScopedNewThreadProjectRef({
      shiftKey: event?.shiftKey ?? false,
      // The folder sidebar's header button always opens the picker.
      scopedProjectGroups: boringSidebarEnabled ? [] : scopedProjectGroups,
      viewed: newThreadContext.activeThread ?? newThreadContext.activeDraftThread,
    });
    if (scopedProjectRef) {
      if (isMobile) setOpenMobile(false);
      void handleNewThread(scopedProjectRef);
      return;
    }
    if (
      shouldCreateNewThreadInCurrentProject(
        event?.shiftKey ?? false,
        scopeGroups.length,
        projectGroups.length,
      )
    ) {
      if (isMobile) setOpenMobile(false);
      // With no current or open project, such as when every project is archived, pick one.
      void startNewThreadFromContext({
        activeDraftThread: newThreadContext.activeDraftThread,
        activeThread: newThreadContext.activeThread ?? undefined,
        defaultProjectRef: newThreadContext.defaultProjectRef,
        handleNewThread,
      }).then((started) => {
        if (!started) openCommandPalette({ open: "new-thread-in" });
      });
      return;
    }
    if (isMobile) setOpenMobile(false);
    openCommandPalette({ open: "new-thread-in" });
  };

  const newThreadShortcutLabel =
    shortcutLabelForCommand(keybindings, "chat.new") ??
    (shouldCreateNewThreadInCurrentProject(false, scopeGroups.length, projectGroups.length)
      ? shortcutLabelForCommand(keybindings, "chat.newLocal")
      : undefined);
  const newThreadInProjectShortcutLabel = shortcutLabelForCommand(keybindings, "chat.newLocal");
  return (
    <SidebarFolderDrop>
      <SidebarChromeHeader isElectron={isElectron} />
      <SidebarContent
        ref={sidebarContentRef}
        className="min-h-full"
        fixedHeader={
          <SidebarGroup className="z-[1]">
            <SidebarThreadHeader
              hasProjects={projectGroups.length > 0}
              projectScope={
                <Combobox
                  items={projectScopeItems}
                  filteredItems={filteredProjectScopeItems}
                  autoHighlight
                  itemToStringLabel={(item) => item.label}
                  isItemEqualToValue={(a, b) => a.value === b.value}
                  open={projectScopeMenuState.open}
                  onOpenChange={(open, eventDetails) => {
                    if (eventDetails.isCanceled) return;
                    if (open) suppressNextScopeChangeRef.current = false;
                    dispatchProjectScopeMenu({ type: "open-changed", open });
                  }}
                  onItemHighlighted={(item) => {
                    highlightedProjectScopeKeyRef.current = item?.value ?? null;
                  }}
                  value={selectedProjectScopeItem}
                  onValueChange={(item, eventDetails) => {
                    if (suppressNextScopeChangeRef.current) {
                      suppressNextScopeChangeRef.current = false;
                      return;
                    }
                    if (!item) return;
                    if (item.value === ADD_PROJECT_SCOPE_ITEM_VALUE) {
                      dispatchProjectScopeMenu({ type: "open-changed", open: false });
                      openAddProjectCommandPalette();
                    } else if (item.value === "all") {
                      setProjectScopeKeys([]);
                    } else if (
                      eventDetails.event instanceof MouseEvent &&
                      eventDetails.event.shiftKey
                    ) {
                      // Canceling skips Base UI's commit, which would freeze the search query, and its close.
                      eventDetails.cancel();
                      toggleProjectScopeKey(item.value);
                    } else {
                      setProjectScopeKeys([item.value]);
                    }
                  }}
                >
                  <ComboboxTrigger
                    render={
                      <SidebarHeaderIconButton
                        label={
                          scopedProjectGroups.length > 0
                            ? gt`Projects: ${{
                                projects: scopedProjectGroups
                                  .map((project) => project.displayName)
                                  .join(", "),
                              }}`
                            : gt`Projects`
                        }
                      />
                    }
                  >
                    {scopedProjectGroups.length > 1 ? (
                      <span className="flex shrink-0">
                        {scopedProjectGroups.slice(0, 2).map((project, index) => (
                          <span
                            key={project.projectKey}
                            className={
                              index === 0
                                ? "flex"
                                : "-ml-1 flex rounded-[25%] bg-sidebar ring-2 ring-sidebar"
                            }
                          >
                            <ProjectFavicon
                              project={project}
                              fallbackProjects={groupIconFallbacks(project.memberProjects, project)}
                              className="size-3.5"
                            />
                          </span>
                        ))}
                      </span>
                    ) : scopedProjectGroups[0] ? (
                      <span className="flex shrink-0">
                        <ProjectFavicon
                          project={scopedProjectGroups[0]}
                          fallbackProjects={groupIconFallbacks(
                            scopedProjectGroups[0].memberProjects,
                            scopedProjectGroups[0],
                          )}
                          className="size-4"
                        />
                      </span>
                    ) : (
                      <FolderIcon className="size-4" />
                    )}
                  </ComboboxTrigger>
                  {/* Refocusing the trigger after a pointer close shows its focus ring and opens its tooltip. */}
                  <ComboboxPopup
                    align="start"
                    collisionAvoidance={{ side: "flip", align: "shift" }}
                    className="w-[min(18rem,var(--available-width))] overflow-hidden"
                    finalFocus={(closeType) => closeType === "keyboard"}
                    render={<TooltipScrollDismissArea holdPositionOnExit />}
                  >
                    <ComboboxSearchInput
                      aria-label={gt`Search projects`}
                      placeholder={gt`Search projects...`}
                      value={projectScopeMenuState.query}
                      onKeyDown={(event) => {
                        if (
                          event.defaultPrevented ||
                          event.nativeEvent.isComposing ||
                          event.keyCode === 229
                        ) {
                          return;
                        }
                        const scopeKey = highlightedProjectScopeKeyRef.current;
                        const project = scopeKey ? projectGroupByScopeKey.get(scopeKey) : null;
                        // The thread pin shortcut pins the highlighted project here.
                        if (
                          project &&
                          canPinProject(project) &&
                          isProjectPinShortcut(event, keybindings)
                        ) {
                          event.preventDefault();
                          event.stopPropagation();
                          toggleProjectGroupPin(project);
                          return;
                        }
                        if (event.ctrlKey || event.altKey || event.metaKey) return;
                        if (event.shiftKey && event.key === "Enter") {
                          if (!project) return;
                          event.preventDefault();
                          toggleProjectScopeKey(project.projectKey);
                          return;
                        }
                        if (
                          event.key !== "ContextMenu" &&
                          !(event.shiftKey && event.key === "F10")
                        ) {
                          return;
                        }
                        if (project) handleProjectSettings(event, project);
                      }}
                      onChange={(event) =>
                        dispatchProjectScopeMenu({
                          type: "query-changed",
                          query: event.target.value,
                        })
                      }
                    />
                    <ComboboxEmpty>
                      <T>No matching projects.</T>
                    </ComboboxEmpty>
                    <ComboboxList aria-multiselectable>
                      {(item: (typeof projectScopeItems)[number]) => {
                        if (item.value === ADD_PROJECT_SCOPE_ITEM_VALUE) {
                          return (
                            <ComboboxItem key={item.value} hideIndicator value={item}>
                              <FolderPlusIcon className="size-4 shrink-0" />
                              <span className="min-w-0 truncate text-sm">{item.label}</span>
                              {/* Keeps "Add project" as tall as the project rows. */}
                              <span className="ml-auto size-7 shrink-0 sm:size-6" />
                            </ComboboxItem>
                          );
                        }
                        const project = projectGroupByScopeKey.get(item.value) ?? null;
                        const isSelected = project
                          ? projectScopeKeys.includes(item.value)
                          : projectScopeKeys.length === 0;
                        return (
                          <ComboboxItem
                            key={item.value}
                            hideIndicator
                            value={item}
                            aria-selected={isSelected}
                            // The icon badge marks selection; Base UI's single value would shade one row.
                            data-selected={undefined}
                            onContextMenu={(event) => {
                              if (project) handleProjectSettings(event, project);
                            }}
                          >
                            <ProjectScopeRowIcon isSelected={isSelected}>
                              {project ? (
                                <ProjectFavicon
                                  project={project}
                                  fallbackProjects={groupIconFallbacks(
                                    project.memberProjects,
                                    project,
                                  )}
                                  className="size-4 shrink-0"
                                />
                              ) : (
                                <FolderIcon className="size-4 shrink-0" />
                              )}
                            </ProjectScopeRowIcon>
                            <span className="min-w-0 truncate text-sm">{item.label}</span>
                            {project && showProjectEnvironments ? (
                              <ProjectEnvironmentBadge
                                group={project}
                                primaryEnvironmentId={primaryEnvironmentId}
                                machineByEnvironmentId={environmentMachineById}
                              />
                            ) : null}
                            {project ? (
                              <ProjectRowActions
                                pin={
                                  canPinProject(project) ? (
                                    <ProjectPinButton
                                      name={project.displayName}
                                      pinned={project.pinned}
                                      shortcutLabel={shortcutLabelForCommand(
                                        keybindings,
                                        "thread.pin",
                                      )}
                                      onToggle={() => toggleProjectGroupPin(project)}
                                    />
                                  ) : null
                                }
                                settings={
                                  <Button
                                    size="icon-xs"
                                    variant="ghost-muted"
                                    tabIndex={-1}
                                    aria-hidden="true"
                                    title={gt`Project settings for ${{ project: project.displayName }}`}
                                    onPointerDown={(event) => event.stopPropagation()}
                                    onClick={(event) => {
                                      void handleProjectSettings(event, project);
                                    }}
                                  >
                                    <SettingsIcon className="size-3.5" />
                                  </Button>
                                }
                              />
                            ) : (
                              // Keeps "All projects" as tall as the project rows.
                              <span className="ml-auto size-7 shrink-0 sm:size-6" />
                            )}
                          </ComboboxItem>
                        );
                      }}
                    </ComboboxList>
                  </ComboboxPopup>
                </Combobox>
              }
              onNewThread={handleNewThreadClick}
              newThreadDisabled={projects.length === 0}
              newThreadShortcutLabel={newThreadShortcutLabel}
              newThreadInProjectShortcutLabel={newThreadInProjectShortcutLabel}
              showNewThreadInProjectHint={
                !shouldCreateNewThreadInCurrentProject(
                  false,
                  scopeGroups.length,
                  projectGroups.length,
                )
              }
              searchInputRef={threadSearchInputRef}
              searchQuery={threadSearchQuery}
              onSearchQueryChange={(value) => {
                setThreadSearchQuery(value);
                setScrollActiveSearchResult(true);
                setSearchHighlightKey(null);
              }}
              onSearchKeyDown={handleThreadSearchKeyDown}
              isSearching={isSearchingThreads}
              searchResultCount={threadSearchResults.length}
              activeSearchResultIndex={activeSearchResultIndex}
              onClearSearch={clearThreadSearch}
            />
          </SidebarGroup>
        }
      >
        <SidebarGroup className="flex-1" role="presentation">
          {isSearchingThreads ? (
            threadSearchResults.length > 0 ? (
              <DndContext
                sensors={dndSensors}
                autoScroll={false}
                onDragStart={(event) => {
                  contextDragKeyRef.current = String(event.active.id);
                }}
              >
                <ul
                  ref={searchResultsListRef}
                  id="sidebar-thread-search-results"
                  role="listbox"
                  aria-label={gt`Thread search results`}
                  className="flex flex-col gap-px"
                >
                  {threadSearchResults.map((thread, index) => {
                    const threadKey = scopedThreadKey(
                      scopeThreadRef(thread.environmentId, thread.id),
                    );
                    const isHighlighted = activeSearchResultIndex === index;
                    return (
                      <SidebarSearchResultRow
                        isSettled={settledThreadKeys.has(threadKey)}
                        key={threadKey}
                        thread={thread}
                        project={
                          projectByKey.get(`${thread.environmentId}:${thread.projectId}`) ?? null
                        }
                        projectIconFallbacks={projectIconFallbacksByKey.get(
                          `${thread.environmentId}:${thread.projectId}`,
                        )}
                        projectDisplayName={
                          projectDisplayNameByKey.get(
                            `${thread.environmentId}:${thread.projectId}`,
                          ) ?? null
                        }
                        environmentLabel={environmentLabelById.get(thread.environmentId) ?? null}
                        environmentMachine={
                          environmentMachineById.get(thread.environmentId) ?? "server"
                        }
                        providerEntryByInstanceId={
                          providerEntriesByEnvironment.get(thread.environmentId) ??
                          EMPTY_PROVIDER_ENTRIES
                        }
                        isHighlighted={isHighlighted}
                        scrollIntoView={isHighlighted && scrollActiveSearchResult}
                        isRouteActive={routeRowThreadKey === threadKey}
                        resultId={threadSearchResultId(index)}
                        searchMatch={
                          threadSearchMatchByKey.get(
                            threadSearchMatchKey({
                              environmentId: thread.environmentId,
                              threadId: thread.id,
                            }),
                          ) ?? null
                        }
                        searchQuery={threadSearchQuery}
                        searchMatchQuery={threadSearch.query}
                        onHighlight={() => {
                          setScrollActiveSearchResult(false);
                          setActiveSearchResultIndex(index);
                        }}
                        onSelect={() => selectThreadSearchResult(thread)}
                        onContextMenu={handleSearchResultContextMenu}
                        onFileDropThreads={handleThreadFileDrop}
                      />
                    );
                  })}
                </ul>
              </DndContext>
            ) : (
              <p
                role="status"
                className="px-2 py-6 text-center text-xs text-sidebar-muted-foreground"
              >
                {threadSearch.isPending
                  ? gt`Searching thread messages…`
                  : threadSearch.failed
                    ? gt`Couldn't search thread messages`
                    : gt`No threads found`}
              </p>
            )
          ) : null}
          {/* A scope can hide every active thread; say so even when its project still has settled ones. */}
          {showEmptyState ? (
            <div className="flex flex-col items-center gap-2 px-2 py-6 text-center text-xs text-muted-foreground/60">
              {projects.length === 0 ? (
                <>
                  <span>
                    <T>No projects yet</T>
                  </span>
                  <button
                    type="button"
                    onClick={openAddProjectCommandPalette}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-sidebar-border px-2.5 py-1 text-2xs font-medium text-sidebar-muted-foreground transition-colors hover:bg-sidebar-row-hover hover:text-sidebar-foreground"
                  >
                    <PlusIcon className="-mx-0.5 size-3" />
                    <T>Add project</T>
                  </button>
                </>
              ) : scopedProjectGroups.length > 0 ? (
                <>
                  <span>
                    {settledCount > 0
                      ? scopedProjectGroups.length > 1
                        ? gt`No active threads in these projects`
                        : gt`No active threads in ${{ project: scopedProjectGroups[0]!.displayName }}`
                      : scopedProjectGroups.length > 1
                        ? gt`No threads in these projects yet`
                        : gt`No threads in ${{ project: scopedProjectGroups[0]!.displayName }} yet`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setProjectScopeKeys([])}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-sidebar-border px-2.5 py-1 text-2xs font-medium text-sidebar-muted-foreground transition-colors hover:bg-sidebar-row-hover hover:text-sidebar-foreground"
                  >
                    <T>Show all projects</T>
                  </button>
                </>
              ) : (
                <T>No threads yet</T>
              )}
            </div>
          ) : null}
          {!isSearchingThreads ? (
            <DndContext
              sensors={dndSensors}
              // Vertical only: a card carried sideways would otherwise scroll
              // the list under itself, and every position read goes with it.
              autoScroll={isContextDrag ? false : SIDEBAR_AUTO_SCROLL}
              collisionDetection={dndCollisionDetection}
              modifiers={dndModifiers}
              onDragStart={handleThreadDragStart}
              onDragOver={handleThreadDragOver}
              onDragMove={handleThreadDragOver}
              onDragEnd={handleThreadDragEnd}
            >
              <SortableContext items={sortableIds} strategy={sidebarRowsStayPut}>
                <ul
                  ref={attachTreeRef}
                  // Presentation flattens VoiceOver's list interaction boundary while preserving descendant
                  // controls.
                  role="presentation"
                  className={cn(
                    "relative flex flex-col gap-px",
                    sidebarListItems.length > 0 && "flex-1",
                    actionSweep !== null && "**:pointer-events-none",
                    // Drop zones and hints extend the scroll range; a range that shrinks as the
                    // target changes clamps scrollTop and flips the target under a still pointer.
                    dragState !== null &&
                      "after:pointer-events-none after:absolute after:inset-x-0 after:-bottom-30 after:h-px after:content-['']",
                    // A drag is not a hover: the sensor tracks the pointer
                    // on the document, so taking the rows out of pointer
                    // events costs the gesture nothing and stops hover cards
                    // and tooltips from opening under the row being dragged.
                    dragState !== null && "**:pointer-events-none",
                  )}
                >
                  {(() => {
                    const renderThreadRow = (
                      thread: EnvironmentThreadShell,
                      section: SidebarSection,
                      // The tree row of the project folder this row sits in.
                      folderRow?: string,
                    ) => {
                      const threadKey = scopedThreadKey(
                        scopeThreadRef(thread.environmentId, thread.id),
                      );
                      const isCard =
                        section === "active" || section === "pinned" || section === "working";
                      const rowVariant = folderRow
                        ? folderRowsMultiline
                          ? "folder-multiline"
                          : "folder"
                        : isCard
                          ? "card"
                          : "slim";
                      // Both primitives, so a row that is not in a group
                      // keeps a stable undefined and its memo survives
                      // streamed events.
                      const groupEntry = groupEntryByThreadKey.get(threadKey);
                      return (
                        <SortableThreadRow
                          key={threadKey}
                          sortableId={threadKey}
                          contextDrag={isContextDrag}
                          sortableDisabled={
                            renamingThreadKey === threadKey ||
                            !draggableThreadKeys.has(threadKey) ||
                            optimisticDrop !== null
                          }
                          thread={thread}
                          groupName={groupEntry?.group.name}
                          isGroupEnd={groupEntry?.isGroupEnd}
                          variant={rowVariant}
                          layout={rowLayout}
                          navigationParent={
                            folderRow ??
                            (section === "working" || section === "snoozed" || section === "settled"
                              ? `shelf:${section}`
                              : undefined)
                          }
                          variantAction={
                            section === "snoozed"
                              ? "unsnooze"
                              : section === "settled"
                                ? "unsettle"
                                : "settle"
                          }
                          settlementSupported={serverConfigs.has(thread.environmentId)}
                          snoozeSupported={serverConfigs.has(thread.environmentId)}
                          pinningSupported={serverConfigs.has(thread.environmentId)}
                          multiplePullRequestsSupported={serverConfigs.has(thread.environmentId)}
                          isPinned={thread.pinnedAt != null}
                          dropVerb={
                            dragState?.activeKey === threadKey
                              ? resolveSidebarDropVerb(dragState.activeSection, dragTargetSection)
                              : null
                          }
                          dragOverPinned={
                            dragState?.activeKey === threadKey && dragTargetSection === "pinned"
                          }
                          isJoinTarget={dragState?.joinTargetId === threadKey}
                          sweepAction={actionSweep?.keys.has(threadKey) ? actionSweep.action : null}
                          snoozeWakeLabelText={
                            section === "snoozed" && thread.snoozedUntil != null
                              ? snoozeWakeLabel(
                                  thread.snoozedUntil,
                                  { now: new Date().toISOString() },
                                  messages,
                                )
                              : null
                          }
                          wokeAt={threadWokeAt(thread, { now: snoozeNow })}
                          isActive={routeRowThreadKey === threadKey}
                          revealRef={routeRowThreadKey === threadKey ? revealActiveRow : undefined}
                          isRouteThread={routeThreadKey === threadKey}
                          readOpensPullRequestsInRightPanel={readOpensPullRequestsInRightPanel}
                          jumpLabel={showJumpHints ? (jumpLabelByKey.get(threadKey) ?? null) : null}
                          environmentLabel={environmentLabelById.get(thread.environmentId) ?? null}
                          environmentMachine={
                            environmentMachineById.get(thread.environmentId) ?? "server"
                          }
                          project={
                            projectByKey.get(`${thread.environmentId}:${thread.projectId}`) ?? null
                          }
                          projectIconFallbacks={projectIconFallbacksByKey.get(
                            `${thread.environmentId}:${thread.projectId}`,
                          )}
                          projectDisplayName={
                            projectDisplayNameByKey.get(
                              `${thread.environmentId}:${thread.projectId}`,
                            ) ?? null
                          }
                          providerEntryByInstanceId={
                            providerEntriesByEnvironment.get(thread.environmentId) ??
                            EMPTY_PROVIDER_ENTRIES
                          }
                          timestampFormat={timestampFormat}
                          onThreadClick={handleThreadClickStable}
                          onThreadActivate={navigateToThread}
                          onStartRename={startThreadRename}
                          onRenameTitleChange={setRenamingTitle}
                          onCommitRename={commitThreadRename}
                          onCancelRename={cancelThreadRename}
                          isRenaming={renamingThreadKey === threadKey}
                          renamingTitle={renamingThreadKey === threadKey ? renamingTitle : ""}
                          onContextMenu={handleThreadContextMenu}
                          onSettle={attemptSettleStable}
                          onActionSweepStart={startActionSweep}
                          onUnsettle={attemptUnsettle}
                          onSnooze={attemptSnooze}
                          onUnsnooze={attemptUnsnooze}
                          onUnpin={attemptUnpin}
                          onAcknowledgeWoke={acknowledgeWoke}
                          onFileDropThreads={handleThreadFileDrop}
                        />
                      );
                    };
                    const from = isContextDrag ? null : (dragState?.activeSection ?? null);
                    const items: ReactNode[] = [
                      <SidebarDraftBlock
                        key="draft-sessions"
                        draftIds={draftIds}
                        routeDraftComposer={routeDraftComposer}
                        terminalLabels={draftTerminalLabels}
                        jumpLabelByDraftId={draftJumpLabelById}
                        projectByKey={projectByKey}
                        projectIconFallbacksByKey={projectIconFallbacksByKey}
                        projectDisplayNameByKey={projectDisplayNameByKey}
                        routeDraftId={routeDraftIdForRows}
                        layout={rowLayout}
                        onNavigateToDraft={navigateToDraft}
                        onDraftContextMenu={handleDraftContextMenu}
                      />,
                    ];
                    const anchor = dragState?.insertAnchor ?? null;
                    // An empty shelf has its own placeholder to offer; a
                    // shelf that holds something has the well below its
                    // header, whether or not it is folded over its rows.
                    const settledHint = from !== null && settledThreads.length === 0;
                    // Only the zone the hand is over opens: opening all of them on the first
                    // move displaced the whole list, Settled included, before anything was aimed
                    // at. A boundary is one zone, whichever neighbouring slot names it.
                    const dropZone = (slots: ReadonlyArray<SidebarDropSlot>) => {
                      if (from === null) return null;
                      const lit =
                        anchor !== null &&
                        slots.some((slot) => slot.id === anchor.id && slot.side === anchor.side);
                      return (
                        <SidebarDropZone
                          key={`drop:${slots[0]!.side}:${slots[0]!.id}`}
                          label={lit ? gt`Move here` : ""}
                          open={lit}
                          isDropTarget={lit}
                        />
                      );
                    };
                    // The slots owed to the next zone, laid down only before something with height:
                    // the carried row gave up its own, so its two sides are one place, and a shelf's
                    // well already stands where its first row's would.
                    let owed: SidebarDropSlot[] = [];
                    let absorbed = false;
                    const layZone = () => {
                      const slots = owed;
                      owed = [];
                      // A marker between a shelf's well and its first row —
                      // the empty-section placeholder — owes nothing, and
                      // must not spend the absorption meant for that row.
                      if (slots.length === 0) return null;
                      if (absorbed) {
                        absorbed = false;
                        return null;
                      }
                      return dropZone(slots);
                    };
                    // Only where an order exists: settled and snoozed rows sit by time, so the
                    // shelf's own well is the only drop there.
                    const sortable = (section: SidebarSection) =>
                      section === "pinned" || section === "active" || section === "working";
                    for (const [index, item] of sidebarListItems.entries()) {
                      // Folders draw active rows in their own place below.
                      if (
                        projectFolders !== null &&
                        item.kind === "thread" &&
                        item.section === "active"
                      )
                        continue;
                      const nextItem = sidebarListItems[index + 1];
                      const endsRun =
                        nextItem === undefined ||
                        nextItem.kind === "marker" ||
                        !sortable(nextItem.section);
                      if (item.kind === "thread" && !sortable(item.section)) {
                        items.push(renderThreadRow(threadByKey.get(item.key)!, item.section));
                        continue;
                      }
                      if (item.kind === "thread") {
                        owed.push({ id: item.key, side: "above" });
                        const carried = item.key === dragState?.activeKey;
                        items.push(
                          carried ? null : layZone(),
                          renderThreadRow(threadByKey.get(item.key)!, item.section),
                        );
                        owed.push({ id: item.key, side: "below" });
                        if (endsRun) items.push(layZone());
                        continue;
                      }
                      if (item.kind === "group") {
                        const group = groupByKey.get(groupShelfKey(item.groupKey, item.section));
                        if (group !== undefined) {
                          const groupId = sidebarGroupItemId(group.key, item.section);
                          const slotted = sortable(item.section);
                          if (slotted) owed.push({ id: groupId, side: "above" });
                          const carried = groupId === dragState?.activeKey;
                          items.push(
                            carried || !slotted ? null : layZone(),
                            <SidebarGroupHeader
                              key={`group:${item.section}:${item.groupKey}`}
                              itemId={groupId}
                              // Folded, it stands in for its members' rows, so it
                              // takes the one its shelf would have given them.
                              variant={slotted ? "card" : "slim"}
                              groupKey={group.key}
                              name={group.name}
                              size={group.size}
                              expanded={!group.collapsed}
                              members={
                                groupMembersByKey.get(groupShelfKey(group.key, item.section)) ??
                                EMPTY_GROUP_MEMBERS
                              }
                              onToggle={(key) =>
                                toggleGroup(
                                  item.section === "active" || item.section === "working"
                                    ? key
                                    : `${item.section}:${key}`,
                                )
                              }
                              renaming={renamingGroupKey === group.key}
                              onCommitRename={handleCommitGroupRename}
                              onCancelRename={handleCancelGroupRename}
                              onContextMenu={handleGroupContextMenu}
                              onSettleThreads={settleThreads}
                              onUnsettleThreads={unsettleThreads}
                              onUnsnoozeThreads={unsnoozeThreads}
                              onSnoozeThreads={snoozeThreads}
                              timestampFormat={timestampFormat}
                              // The drag is the shelf's: out of Pinned unpins,
                              // out of Settled un-settles, out of Snoozed wakes.
                              draggable={
                                item.section === "pinned" ||
                                item.section === "settled" ||
                                item.section === "snoozed"
                                  ? true
                                  : (
                                      groupMembersByKey.get(
                                        groupShelfKey(group.key, item.section),
                                      ) ?? []
                                    ).every((member) => reorderableKeys.has(member.key))
                              }
                              isJoinTarget={dragState?.joinTargetId === groupId}
                              // Folded over the open thread, so this row is
                              // the one standing in for it.
                              isActive={
                                routeRowThreadKey !== null &&
                                groupEntryByThreadKey.get(routeRowThreadKey)?.group.key ===
                                  group.key &&
                                sectionByThreadKey.get(routeRowThreadKey) === item.section
                              }
                            />,
                          );
                          if (slotted) owed.push({ id: groupId, side: "below" });
                          if (endsRun && slotted) items.push(layZone());
                        }
                        continue;
                      }
                      items.push(layZone());
                      if (projectFolders !== null && item.marker === "active-placeholder") {
                        for (const folder of projectFolders) {
                          const folderRow = sidebarFolderRowId(folder.group.projectKey);
                          const showMore = !folder.collapsed && folder.hiddenThreads.length > 0;
                          items.push(
                            <SidebarProjectFolderHeader
                              key={`project-folder:${folder.group.projectKey}`}
                              group={folder.group}
                              collapsed={folder.collapsed}
                              hiddenThreads={folder.hiddenThreads}
                              onToggle={toggleProjectFolder}
                              onNewThread={startThreadInProjectFolder}
                              onContextMenu={handleProjectFolderContextMenu}
                            />,
                          );
                          for (const thread of folder.threads) {
                            items.push(renderThreadRow(thread, "active", folderRow));
                          }
                          if (showMore || folder.canShowLess) {
                            items.push(
                              <li
                                key={`project-folder-more:${folder.group.projectKey}`}
                                className="list-none"
                              >
                                <button
                                  type="button"
                                  data-sidebar-row={`${folderRow}:more`}
                                  data-sidebar-parent={folderRow}
                                  onClick={() =>
                                    toggleProjectFolderShowAll(folder.group.projectKey)
                                  }
                                  className={REVEAL_ROW_CLASS_NAME}
                                >
                                  <ChevronDownIcon
                                    aria-hidden
                                    className={cn("size-4 shrink-0", !showMore && "rotate-180")}
                                  />
                                  {showMore
                                    ? gt`${plural(
                                        { count: folder.hiddenThreads.length },
                                        {
                                          one: part`Show ${{ count: folder.hiddenThreads.length }} more`,
                                          other: part`Show ${{ count: folder.hiddenThreads.length }} more`,
                                        },
                                      )}`
                                    : gt`Show less`}
                                </button>
                              </li>,
                            );
                          }
                        }
                        continue;
                      }
                      switch (item.marker) {
                        case "pinned-header":
                          items.push(
                            <SidebarDragBoundary
                              key="pinned-header"
                              marker="pinned-header"
                              label={gt({ context: "sidebar section" })`Pinned`}
                              visible={from !== null}
                              isDropTarget={dragTargetSection === "pinned"}
                            />,
                            // Pinned receives a row the way Settled does, and
                            // says so in the same words.
                            <SidebarDropZone
                              key="pinned-drop"
                              testId="sidebar-pinned-drop"
                              label={gt`Pin here`}
                              // The shelf has no rows of its own to drop
                              // between, so its zone stands in for them.
                              open={from !== null && pinnedThreads.length === 0}
                              isDropTarget={dragTargetSection === "pinned"}
                            />,
                          );
                          absorbed = from !== null && pinnedThreads.length === 0;
                          break;
                        case "pinned-divider":
                          items.push(
                            <SidebarDragBoundary
                              key="pinned-divider"
                              marker="pinned-divider"
                              label={gt({ context: "sidebar section" })`Active`}
                              visible={from !== null}
                              isDropTarget={dragTargetSection === "active"}
                            />,
                          );
                          // The inbox starts here. Pinned's well stands for
                          // its own shelf, not for the first row of this one,
                          // which has a slot of its own to offer.
                          absorbed = false;
                          break;
                        case "active-placeholder":
                          items.push(
                            <SidebarSectionPlaceholder
                              key="active-placeholder"
                              marker="active-placeholder"
                              label={gt({ context: "sidebar section" })`Active`}
                              showHint={
                                from !== null &&
                                (activeThreads.length === 0 ||
                                  (from === "active" &&
                                    activeThreads.length === 1 &&
                                    dragTargetSection !== null &&
                                    dragTargetSection !== "active"))
                              }
                              isDropTarget={dragTargetSection === "active"}
                            />,
                          );
                          break;
                        case "working-header":
                          items.push(
                            <SidebarSectionHeader
                              key="working-shelf-header"
                              marker="working-header"
                              className="mt-auto"
                              label={gt({ context: "sidebar section" })`Working`}
                              count={workingThreads.length}
                              toggle={{
                                expanded: workingShelfExpanded,
                                onToggle: toggleWorkingShelf,
                              }}
                            />,
                          );
                          break;
                        case "snoozed-header":
                          items.push(
                            <SidebarSectionHeader
                              key="snoozed-shelf-header"
                              marker="snoozed-header"
                              className={cn(workingThreads.length === 0 && "mt-auto")}
                              label={gt({ context: "sidebar section" })`Snoozed`}
                              count={snoozedThreads.length}
                              toggle={{
                                expanded: snoozedShelfExpanded,
                                onToggle: toggleSnoozedShelf,
                              }}
                            />,
                          );
                          break;
                        case "settled-header":
                          items.push(
                            <SidebarSectionHeader
                              key="settled-shelf-header"
                              marker="settled-header"
                              className={cn(
                                workingThreads.length + snoozedThreads.length === 0 && "mt-auto",
                              )}
                              label={gt({ context: "sidebar section" })`Settled`}
                              count={settledCount}
                              dragging={from !== null}
                              isDropTarget={dragTargetSection === "settled"}
                              toggle={{
                                expanded: settledShelfExpanded,
                                onToggle: toggleSettledShelf,
                              }}
                            />,
                            // Settled takes a row the way Pinned does, and
                            // says so in the same words.
                            <SidebarDropZone
                              key="settled-drop"
                              testId="sidebar-settled-drop"
                              label={gt`Settle here`}
                              open={from !== null && settledThreads.length > 0}
                              isDropTarget={dragTargetSection === "settled"}
                            />,
                          );
                          absorbed = from !== null && settledThreads.length > 0;
                          break;
                        case "settled-placeholder":
                          items.push(
                            <SidebarSectionPlaceholder
                              key="settled-placeholder"
                              marker="settled-placeholder"
                              label={gt({ context: "sidebar section" })`Settled`}
                              showHint={settledHint}
                              isDropTarget={dragTargetSection === "settled"}
                            />,
                          );
                          break;
                      }
                    }
                    return items;
                  })()}
                  {settledShelfExpanded && hiddenSettledCount > 0 ? (
                    <li className="list-none">
                      <button
                        type="button"
                        data-sidebar-row="settled:more"
                        data-sidebar-parent="shelf:settled"
                        aria-disabled={olderSettledShelf.loading}
                        onClick={() => {
                          if (olderSettledShelf.loading) return;
                          olderSettledShelf.retry();
                          // A failed page was already counted when it was first asked for.
                          if (!olderSettledShelf.failed) showMoreSettled();
                        }}
                        className={REVEAL_ROW_CLASS_NAME}
                      >
                        {/* Plus means "add", so revealing more uses a chevron. */}
                        <ChevronDownIcon aria-hidden className="size-4 shrink-0" />
                        {olderSettledShelf.loading
                          ? gt`Loading`
                          : olderSettledShelf.failed
                            ? gt`Could not load older threads. Retry`
                            : gt`${plural(
                                {
                                  count: Math.min(
                                    hiddenSettledCount,
                                    THREAD_LIST_SETTLED_PAGE_COUNT,
                                  ),
                                },
                                {
                                  one: part`Show ${{ count: Math.min(hiddenSettledCount, THREAD_LIST_SETTLED_PAGE_COUNT) }} more`,
                                  other: part`Show ${{ count: Math.min(hiddenSettledCount, THREAD_LIST_SETTLED_PAGE_COUNT) }} more`,
                                },
                              )}`}
                      </button>
                    </li>
                  ) : null}
                </ul>
              </SortableContext>
            </DndContext>
          ) : null}
        </SidebarGroup>
      </SidebarContent>
      <SidebarChromeFooter />
    </SidebarFolderDrop>
  );
}
