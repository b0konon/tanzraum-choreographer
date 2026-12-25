import { create } from "zustand";
import { flushEdits, get as editor, set as setEditor } from "./editor";
import { tr } from "./i18n";

/** Why the last tap on Update didn't lead to a reload. */
export type UpdateProblem = "exporting" | "busy" | "unsaved" | "failed";
type Updates = {
  /** A new build is installed and waits for permission to take over. */
  waiting: boolean;
  /** Another tab switched builds, so this one can't load its remaining files. */
  outdated: boolean;
  dismissed: boolean;
  updating: boolean;
  problem: UpdateProblem | null;
};
export const useUpdates = create<Updates>(() => ({
  waiting: false,
  outdated: false,
  dismissed: false,
  updating: false,
  problem: null,
}));
const { setState: set, getState: get } = useUpdates;

/** Explains a failed export in a tab whose code is no longer available. */
export const outdatedFailure = () =>
  tr(
    "Tanzraum was updated in another tab. Close this window and tap Update, then try again.",
  );

const checkEvery = 60_000,
  patience = 15_000;
let registration: ServiceWorkerRegistration | undefined,
  lastCheck = -Infinity,
  takingOver: ((changed: boolean) => void) | undefined;

const exports = new Set<symbol>();
/** Keeps updates from interrupting an export until the returned function runs. */
export function holdUpdates() {
  const token = Symbol();
  exports.add(token);
  return () => {
    exports.delete(token);
  };
}

const pointers = new Set<number>();
export const touching = () => pointers.size > 0;
/** Whether the layout can move without disturbing a drag or a run-through. */
export const calm = () => !touching() && !editor().playing;

export const dismissUpdate = () => set({ dismissed: true, problem: null });

function obstacle(): UpdateProblem | null {
  return exports.size ? "exporting" : editor().busy ? "busy" : null;
}

/** Saves, lets the waiting build take over and reloads. Only on request. */
export async function applyUpdate() {
  if (get().updating) return;
  let problem = obstacle();
  if (problem) return set({ problem });
  set({ updating: true, problem: null });
  const saved = await flushEdits();
  problem = obstacle() ?? (saved ? null : "unsaved");
  if (problem) return set({ updating: false, problem });
  // No more edits from here on.
  setEditor({ busy: true, playing: false });
  const worker = registration?.waiting;
  // Without one, another tab has already switched and a reload is enough.
  if (worker) {
    const changed = await new Promise<boolean>((resolve) => {
      takingOver = resolve;
      setTimeout(resolve, patience, false);
      worker.postMessage("skipWaiting");
    });
    takingOver = undefined;
    if (changed) noticeTakeover();
    else problem = "failed";
  }
  // A drag that was under way may still have ended in an edit.
  if (!problem && !(await flushEdits())) problem = "unsaved";
  if (!problem) return location.reload();
  setEditor({ busy: false });
  set({ updating: false, problem });
}

/** Whether a change of worker means that this page's build was replaced. */
let established = false;
function noticeTakeover() {
  // The very first worker takes over a page of its own build.
  if (established)
    set({ waiting: false, outdated: true, dismissed: false, problem: null });
  established = true;
}

async function check() {
  // The first installation is still under way without an active worker.
  if (!registration?.active || Date.now() - lastCheck < checkEvery) return;
  lastCheck = Date.now();
  try {
    await registration.update();
  } catch {
    // Offline. Ask again as soon as the app comes back.
    lastCheck = -Infinity;
  }
}

function follow(worker: ServiceWorker | null) {
  worker?.addEventListener("statechange", () => {
    if (worker.state === "installed") offer(true);
    else if (registration) set({ waiting: isWaiting() });
  });
}
// The very first worker has nothing to replace.
const isWaiting = () => !!(registration?.waiting && registration.active);
function offer(fresh = false) {
  if (isWaiting())
    set({ waiting: true, ...(fresh && { dismissed: false, problem: null }) });
}

/** Registers the offline worker and watches for newer builds. */
export async function startUpdates(worker: string) {
  established = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (takingOver) takingOver(true);
    else noticeTakeover();
  });
  // Exports load their code on first use, which fails in an outdated tab.
  addEventListener("vite:preloadError", () => {
    if (get().outdated) set({ dismissed: false });
  });
  addEventListener(
    "pointerdown",
    (event) => {
      if (event.isPrimary) pointers.clear();
      pointers.add(event.pointerId);
    },
    true,
  );
  for (const type of ["pointerup", "pointercancel"] as const)
    addEventListener(type, (event) => pointers.delete(event.pointerId), true);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) void check();
  });
  try {
    registration = await navigator.serviceWorker.register(worker, {
      updateViaCache: "none",
    });
  } catch (error) {
    console.warn("Offline launch unavailable", error);
    return;
  }
  // A forced reload leaves the page without its worker, but not without a build.
  established ||= !!registration.active;
  registration.addEventListener("updatefound", () =>
    follow(registration!.installing),
  );
  follow(registration.installing);
  offer();
  await check();
}
