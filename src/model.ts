import { tr } from "./i18n";
export type Point = [number, number];
export type PathControl = Point | [Point, Point];
export interface Stage {
  width: number;
  depth: number;
  speed: number;
  spacing: number;
}
// Clockwise degrees from the top of the floor. The audience is at 180°.
export const directions = [0, 45, 90, 135, 180, 225, 270, 315] as const;
export type Facing = (typeof directions)[number] | null;
export type Wing = "left" | "right" | null;
export type MoveTiming = [number, number]; // Start and end fractions of outgoing travel.
export interface Formation {
  timings?: (MoveTiming | null)[]; // Roster order. Null uses the full travel period.
  wings?: Wing[]; // Retain onstage points for returns. Their y sets wing depth.
  facing?: Facing[]; // Roster order. Null leaves a dancer's direction unspecified.
  name: string;
  note: string;
  points: Point[];
  controls?: (PathControl | null)[]; // Outgoing Bézier handles in stage %, null for straight.
  locked?: boolean[]; // Same roster order as points. Absent means all unlocked.
  duration: number;
  travel: number;
}
export interface PlanItem {
  text: string;
  done: boolean;
  start?: number; // Paired absolute song times, independent of routine length.
  end?: number;
}

export interface RehearsalPlan {
  id: string;
  date: string;
  title: string;
  notes: string;
  items: PlanItem[];
}

// Build a fresh snapshot for both imported plans and editor drafts.
export function normalizePlan(plan: RehearsalPlan): RehearsalPlan | string {
  const { id, date, title, notes, items } = plan;
  if (
    typeof date !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    date.startsWith("0000") ||
    !Number.isFinite(Date.parse(date)) ||
    new Date(date).toISOString().slice(0, 10) !== date
  )
    return tr("Enter a valid rehearsal date.");
  if (typeof title !== "string" || !title.trim() || title.trim().length > 100)
    return tr("Enter a title between 1 and 100 characters.");
  if (typeof notes !== "string" || notes.length > 3000)
    return tr("Use at most 3000 characters for notes.");
  if (!Array.isArray(items) || items.length > 100)
    return tr("Use at most 100 checklist items.");

  const checklist: PlanItem[] = [];
  for (const item of items) {
    if (
      typeof item?.text !== "string" ||
      !item.text.trim() ||
      item.text.trim().length > 300
    )
      return tr("Enter between 1 and 300 characters for each checklist item.");
    const { done, start, end } = item;
    if (typeof done !== "boolean") return tr("Invalid checklist status.");
    const entry: PlanItem = { text: item.text.trim(), done };
    if (start !== undefined || end !== undefined) {
      if (
        start === undefined ||
        !Number.isFinite(start) ||
        start < 0 ||
        end === undefined ||
        !Number.isFinite(end) ||
        end - start < 0.1 - 1e-9
      )
        return tr(
          "Choose a non-negative start and an end at least 0.1 seconds later.",
        );
      entry.start = start;
      entry.end = end;
    }
    checklist.push(entry);
  }
  return { id, date, title: title.trim(), notes, items: checklist };
}

export interface StepCue {
  id: string;
  text: string;
  start: number; // Absolute song seconds, inclusive.
  end: number; // Exclusive.
  target: "all" | { dancer: number } | { group: string };
}

export interface CountMarker {
  id: string;
  time: number; // Absolute song seconds.
  count: number;
  note?: string;
}

export interface SongMarker {
  id: string;
  name: string;
  start: number; // Absolute song seconds, independent of formation boundaries.
  end?: number; // Omitted for a bookmark.
}

export function markerError({ name, start, end }: Omit<SongMarker, "id">) {
  if (typeof name !== "string" || !name.trim() || name.trim().length > 80)
    return tr("Enter a name between 1 and 80 characters.");
  if (!Number.isFinite(start) || start < 0)
    return tr("Enter a non-negative start time.");
  // Match A–B playback's tolerance for decimal timestamps.
  if (end !== undefined && (!Number.isFinite(end) || end - start < 0.1 - 1e-9))
    return tr("A section must last at least 0.1 seconds.");
  return null;
}

export interface DancerGroup {
  id: string;
  name: string;
  members: number[]; // Roster positions in the order they were selected.
}

/** Checks a group against the cast and the routine's other groups. */
export function groupError(
  { name, members }: Omit<DancerGroup, "id">,
  dancers: number,
  others: DancerGroup[] = [],
) {
  if (typeof name !== "string" || !name.trim() || name.trim().length > 80)
    return tr("Enter a name between 1 and 80 characters.");
  const key = (value: string) => value.trim().normalize().toLowerCase();
  if (others.some((group) => key(group.name) === key(name)))
    return tr("Another group already has that name.");
  if (!Array.isArray(members) || !members.length)
    return tr("Select at least one dancer.");
  if (
    new Set(members).size !== members.length ||
    // Not every(), which skips the holes in a sparse array.
    [...members].some((i) => !Number.isInteger(i) || i < 0 || i >= dancers)
  )
    return tr("Choose each dancer once from the current cast.");
  return null;
}

// Center and full dimensions in stage percentages, fixed across formations.
export type Obstacle = {
  id: string;
  name: string;
  kind: "prop" | "zone";
  shape: "rect" | "ellipse";
  x: number;
  y: number;
  width: number;
  height: number;
};

export type StageBackground = {
  src: string;
  opacity: number;
  fit: "contain" | "cover" | "fill";
};

export interface Routine {
  example?: boolean; // The example the app comes with, until it is renamed.
  background?: StageBackground;
  obstacles?: Obstacle[];
  groups?: DancerGroup[]; // Shared by all formations. Absent means none.
  markers?: SongMarker[];
  counts?: CountMarker[]; // Ordered by time, one marker per instant.
  cues?: StepCue[];
  plans?: RehearsalPlan[];
  title: string;
  stage?: Stage;
  dancers: { name: string; color: string }[];
  forms: Formation[];
}

export function pruneGroupCues(data: Routine) {
  if (!data.cues) return;
  const ids = new Set(data.groups?.map(({ id }) => id));
  data.cues = data.cues.filter(
    ({ target }) =>
      target === "all" || !("group" in target) || ids.has(target.group),
  );
  if (!data.cues.length) delete data.cues;
}

export function removeDancer(data: Routine, i: number) {
  data.dancers.splice(i, 1);
  for (const form of data.forms) {
    form.points.splice(i, 1);
    form.timings?.splice(i, 1);
    form.controls?.splice(i, 1);
    form.locked?.splice(i, 1);
    form.wings?.splice(i, 1);
    form.facing?.splice(i, 1);
  }
  // Later dancers move up one place. A group without members goes away.
  data.groups = data.groups
    ?.map((group) => ({
      ...group,
      members: group.members
        .filter((member) => member !== i)
        .map((member) => (member > i ? member - 1 : member)),
    }))
    .filter((group) => group.members.length);
  if (!data.groups?.length) delete data.groups;
  if (data.cues) {
    data.cues = data.cues.filter((cue) => {
      const { target } = cue;
      if (target === "all" || !("dancer" in target)) return true;
      if (target.dancer === i) return false;
      if (target.dancer > i) cue.target = { dancer: target.dancer - 1 };
      return true;
    });
    pruneGroupCues(data);
  }
}

export interface Project {
  data: Routine;
  track?: File | null;
}
export interface Row {
  id: number;
  data: Routine;
  revision: number;
  updated: number;
  music: string;
}
export type Loaded = Row & { track: File | null };
/** White initials stand out on each, and none looks like the berry controls. */
export const colors = [
  "#2b5fd0",
  "#b4530c",
  "#0b7a75",
  "#6f48d8",
  "#2f7a45",
  "#8a5a2b",
  "#4d6178",
  "#c03a2b",
];
export const line = (n: number, y: number): Point[] =>
  Array.from({ length: n }, (_, i) => [
    n === 1 ? 50 : 9 + (i * 82) / (n - 1),
    y,
  ]);
/** The routine older versions started with. Only tests still build on it. */
export function sample(): Routine {
  const layouts: Point[][] = [
    [
      [12, 13],
      [88, 13],
      [23, 36],
      [77, 36],
      [34, 59],
      [66, 59],
      [45, 82],
      [55, 82],
    ],
    [...line(4, 26), ...line(4, 74)],
    Array.from({ length: 8 }, (_, i) => [
      50 + 32 * Math.cos((i * Math.PI) / 4),
      50 + 41 * Math.sin((i * Math.PI) / 4),
    ]),
    line(8, 50),
    [
      [50, 6],
      [33, 28],
      [67, 28],
      [16, 50],
      [84, 50],
      [33, 72],
      [67, 72],
      [50, 94],
    ],
    [
      [45, 14],
      [55, 14],
      [34, 37],
      [66, 37],
      [23, 60],
      [77, 60],
      [12, 83],
      [88, 83],
    ],
  ];
  return {
    title: "Midnight Motion",
    dancers: ["Mia", "Leo", "Zoe", "Finn", "Ava", "Noah", "Ella", "Kai"].map(
      (name, i) => ({ name, color: colors[Math.floor(i / 2)] }),
    ),
    forms: [
      tr("Opening V"),
      tr("Two Rows"),
      tr("Circle"),
      tr("Straight Line"),
      tr("Diamond"),
      tr("Final Pose"),
    ].map((name, i) => ({
      name,
      points: layouts[i],
      duration: 8,
      travel: i === 5 ? 0 : 3,
      note: [
        tr("Face the audience. Hold for the first four counts."),
        tr("Front row turns, back row waits."),
        tr("Turn inward together."),
        tr("Step forward on one."),
        tr("Reach toward the center."),
        tr("Hold until the music ends."),
      ][i],
    })),
  };
}
