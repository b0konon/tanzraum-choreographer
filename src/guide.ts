import { create } from "zustand";
import { activeId, open, useEditor } from "./editor";
import type { Routine } from "./model";
import { joiningPoint, openingPoints } from "./newRoutine";

type Guide = {
  /** The welcome is still waiting for a choice. */
  welcome: boolean;
  /** The next new project is this person's first and gets the checklist. */
  waiting: boolean;
  /** The project the guide belongs to. 0 stands for one that can't be saved. */
  project: number | null;
  shown: boolean;
  /** Only the current step, without the list of all of them. */
  small: boolean;
  rehearsed: boolean;
  /** Sections, cues and counts have been pointed out. */
  pointed: boolean;
};
const settled: Guide = {
  welcome: false,
  waiting: false,
  project: null,
  shown: false,
  small: false,
  rehearsed: false,
  pointed: false,
};
export const useGuide = create<Guide>(() => settled);
const { getState: get } = useGuide;

const key = "tanzraum-guide";
/** Progress lasts for the visit if the browser can't keep it. */
export function setGuide(change: Partial<Guide>) {
  useGuide.setState(change);
  try {
    localStorage.setItem(key, JSON.stringify(get()));
  } catch {}
}
function saved(): Guide | null {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "null");
    return value && typeof value === "object" ? { ...settled, ...value } : null;
  } catch {
    return null;
  }
}
/** Without the library, any setting shows that someone was here before. */
function traces() {
  try {
    return Object.keys(localStorage).some((name) =>
      name.startsWith("tanzraum-"),
    );
  } catch {
    return false;
  }
}

const current = () => activeId() ?? 0;
export const useGuided = () => {
  const project = useGuide((s) => s.project),
    shown = useGuide((s) => s.shown),
    open = useEditor(current);
  return shown && project === open;
};

/** Decides at startup whether to welcome someone. */
export function greet({
  created,
  stored,
  legacy,
}: {
  created: boolean;
  stored: boolean;
  legacy: boolean;
}) {
  const guide = saved();
  if (guide) {
    useGuide.setState(guide);
    // The library had to start over. Its example is a different project now.
    if (created || !stored)
      setGuide({ project: guide.waiting ? current() : null });
  } else {
    const newcomer = !legacy && (created || (!stored && !traces()));
    setGuide(
      newcomer
        ? { welcome: true, waiting: true, project: current(), shown: true }
        : settled,
    );
  }
  if (get().welcome) open("welcome");
}
// Any way out of the welcome is a choice. A reload isn't.
useEditor.subscribe((state, previous) => {
  if (previous.panel === "welcome" && state.panel !== "welcome")
    setGuide({ welcome: false });
});

/** Shows the guide for the open project, keeping what it already knows. */
export function showGuide() {
  const project = current();
  setGuide({
    shown: true,
    small: matchMedia("(max-height: 700px)").matches,
    ...(project !== get().project && {
      project,
      rehearsed: false,
      pointed: false,
    }),
  });
  // The dialog that led here is gone, and its opener may be as well.
  globalThis.requestAnimationFrame?.(() => {
    if (document.activeElement === document.body)
      document.getElementById("guideNext")?.focus({ preventScroll: true });
  });
}
/** Someone just made a project of their own. */
export function projectStarted() {
  if (!get().waiting) return;
  setGuide({ waiting: false });
  showGuide();
}
export function rehearsalStarted() {
  if (get().project === current()) setGuide({ rehearsed: true });
}
/** The guide moves along when a rescue saves the project as another one. */
export async function keepGuide(rescue: () => Promise<void>) {
  const followed = get().project === current();
  await rescue();
  if (followed) setGuide({ project: current() });
}

let automatic: Set<string> | undefined;
/** Whether the app put a dancer here, rather than a person. */
function untouched(point: Routine["forms"][number]["points"][number]) {
  automatic ??= new Set(
    Array.from({ length: 60 }, (_, i) => [
      joiningPoint(i),
      ...openingPoints(i + 1),
    ])
      .flat()
      .map(String),
  );
  return automatic.has(String(point));
}
export const nameless = (name: string) => /^\d+$/.test(name.trim());

export type StepId = "music" | "names" | "places" | "next" | "rehearse";
export type Step = { id: StepId; done: boolean };
/** Read from the project itself, so undo and other tools count as well. */
export function steps(
  { dancers, forms }: Routine,
  music: boolean,
  rehearsed: boolean,
): Step[] {
  const where = (form: Routine["forms"][number]) =>
      String(form.points.map((point, i) => form.wings?.[i] ?? point)),
    moves = forms.some(
      (form, i) => i > 0 && where(form) !== where(forms[i - 1]),
    );
  return [
    { id: "music", done: music },
    { id: "names", done: !dancers.some(({ name }) => nameless(name)) },
    {
      id: "places",
      // Moving on means that the opening is fine as it is.
      done:
        moves ||
        !forms[0].points.every(untouched) ||
        !!forms[0].wings?.some(Boolean),
    },
    { id: "next", done: moves },
    { id: "rehearse", done: rehearsed },
  ];
}
/** The step after the last finished one. Skipped ones come up at the end. */
export function upcoming(list: Step[]) {
  const last = list.map(({ done }) => done).lastIndexOf(true);
  return (
    list.slice(last + 1).find(({ done }) => !done) ??
    list.find(({ done }) => !done)
  );
}
/** A routine that moves and was rehearsed is ready for the details. */
export const basicsDone = (list: Step[]) =>
  list.every(({ id, done }) => done || id === "music" || id === "names");
