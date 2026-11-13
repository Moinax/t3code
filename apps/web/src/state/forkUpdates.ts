import { msg } from "gt-react";
import { useEffect } from "react";
import { create } from "zustand";
import { useLiveRefresh } from "../hooks/useLiveRefresh";
import { m } from "../i18n/messages";
import { fetchForkUpdates, isGitHubRateLimitError, type ForkUpdates } from "../lib/forkUpdates";

const REFRESH_INTERVAL_MS = 15 * 60_000;

interface ForkUpdatesState {
  readonly data: ForkUpdates | null;
  readonly loading: boolean;
  readonly error: string | null;
  readonly nextCheckAt: number;
  readonly retryAt: number;
  readonly refresh: (force?: boolean) => Promise<void>;
}

export const createForkUpdatesStore = (fetchUpdates = fetchForkUpdates) =>
  create<ForkUpdatesState>((set, get) => ({
    data: null,
    loading: false,
    error: null,
    nextCheckAt: 0,
    retryAt: 0,
    refresh: async (force = false) => {
      const state = get();
      const now = Date.now();
      if (state.loading || now < state.retryAt || (!force && now < state.nextCheckAt)) return;
      set({ loading: true, nextCheckAt: now + REFRESH_INTERVAL_MS });
      try {
        const data = await fetchUpdates();
        set({ data, error: null, retryAt: 0 });
      } catch (error) {
        console.warn("Fork updates: GitHub check failed.", error);
        // First line only: a Schema decode failure carries a multi-line tree.
        const cause = (error instanceof Error ? error.message : String(error)).split("\n")[0];
        set({
          error: isGitHubRateLimitError(error)
            ? error.message
            : m(
                msg`Could not check GitHub (${{ cause: cause?.replace(/\.$/, "") ?? "" }}). Check your connection and try refreshing.`,
              ),
          retryAt: isGitHubRateLimitError(error) ? error.retryAt : 0,
        });
      } finally {
        set({ loading: false });
      }
    },
  }));

export const useForkUpdatesStore = createForkUpdatesStore();

/** The sidebar and page share one request and keep the last successful result on failure. */
export function useForkUpdates() {
  const state = useForkUpdatesStore();
  const { refresh } = state;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- requests fork-update status from the server when a consumer mounts
  useEffect(() => {
    void refresh();
  }, [refresh]);
  useLiveRefresh(
    () => {
      void refresh();
    },
    { key: "fork-updates" },
  );
  return state;
}
