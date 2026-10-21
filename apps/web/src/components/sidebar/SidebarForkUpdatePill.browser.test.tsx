import type { ForkUpdateState } from "@t3tools/contracts/forkUpdate";
import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { act, render, type Screen } from "../../../test/render";
import { useForkMaintenance } from "../../state/forkMaintenance";
import { SidebarProvider, useSidebar } from "../ui/sidebar";
import { SidebarForkUpdatePill } from "./SidebarForkUpdatePill";

function SidebarProbe() {
  const { openMobile, setOpenMobile } = useSidebar();
  return (
    <button type="button" data-open-mobile={openMobile} onClick={() => setOpenMobile(true)}>
      Open sidebar
    </button>
  );
}
const job: ForkUpdateState = {
  available: true,
  source: "local",
  stage: "checking",
  message: "Checking desktop, web and server…",
  updatedAt: 1,
  commit: null,
  version: null,
  runningVersion: "old",
  runId: "run",
  workDir: "/tmp/build",
  attempt: 0,
  log: "",
};

function setup(state: Partial<ForkUpdateState> = {}) {
  localStorage.clear();
  useForkMaintenance.setState({ state: { ...job, ...state }, error: null, pending: false });
}

const pill = () =>
  render(
    <SidebarProvider>
      <SidebarForkUpdatePill />
      <SidebarProbe />
    </SidebarProvider>,
  );
const path = (screen: Screen) => screen.router?.state.location.pathname;
const status = (screen: Screen) => screen.container.querySelector('[role="status"]')?.textContent;
const button = (screen: Screen, label: string) =>
  [...screen.container.querySelectorAll("button")].find((element) => element.textContent === label);

it("shows successive local build stages and opens activity from the mobile sidebar", async () => {
  setup();
  await page.viewport(400, 800);
  await using screen = await pill();
  expect(status(screen)).toBe("Local: running checks…");
  await act(() => useForkMaintenance.setState({ state: { ...job, stage: "building" } }));
  expect(status(screen)).toBe("Local: building app…");
  const probe = button(screen, "Open sidebar")!;
  await act(() => probe.click());
  expect(probe.dataset.openMobile).toBe("true");
  await act(() => screen.container.querySelector<HTMLElement>("[data-update-main]")!.click());
  expect(probe.dataset.openMobile).toBe("false");
  expect(path(screen)).toBe("/fork-updates");
  await act(() => useForkMaintenance.setState({ state: { ...job, stage: "ready" } }));
  expect(status(screen)).toBeUndefined();
});

it("shows upstream repair progress, then the failure, and goes quiet once it is nobody's problem", async () => {
  setup({ source: "upstream", stage: "repairing" });
  await using screen = await pill();
  expect(status(screen)).toBe("Fork: repairing changes…");
  // A failed run is the one terminal state worth interrupting for: nothing will
  // retry it on its own.
  await act(() => useForkMaintenance.setState({ state: { ...job, stage: "error" } }));
  expect(status(screen)).toBe("Fork update failed");
  for (const stage of ["cancelled", "idle"] as const) {
    await act(() => useForkMaintenance.setState({ state: { ...job, stage } }));
    expect(status(screen)).toBeUndefined();
  }
});

it("offers the restart in place once an update is prepared", async () => {
  setup({ source: "upstream", stage: "ready", version: "new" });
  const request = vi.fn().mockResolvedValue(undefined);
  useForkMaintenance.setState({ request });
  await using screen = await pill();
  expect(status(screen)).toBe("Update ready");
  await act(() => button(screen, "Restart")!.click());
  expect(request).toHaveBeenCalledWith("restart");
  // Restarting is the action; it must not also navigate away from the thread.
  expect(path(screen)).toBe("/");
});

it("announces an arrival once, and says nothing on a first ever run", async () => {
  setup({
    source: "upstream",
    stage: "idle",
    runningVersion: "1.0.0-moinax.new",
    targetTag: "v0.1.1-nightly.20261020.3411",
  });
  // Nothing remembered: there is no earlier build this can have arrived from.
  {
    await using first = await pill();
    expect(status(first)).toBeUndefined();
    // Stored through the shared helpers, so the on-disk form is JSON.
    expect(localStorage.getItem("t3code.fork.seenVersion")).toBe('"1.0.0-moinax.new"');
  }

  localStorage.setItem("t3code.fork.seenVersion", '"1.0.0-moinax.old"');
  await using second = await pill();
  expect(status(second)).toBe("Now on v0.1.1-nightly.20261020.3411");
  await act(() => button(second, "Changes")!.click());
  expect(path(second)).toBe("/fork-updates");
});
