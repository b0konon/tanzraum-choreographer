import { tr } from "./i18n";
import type { Routine, StepCue } from "./model";

export function cueError(
  data: Routine,
  { text, start, end, target }: Omit<StepCue, "id">,
): string | null {
  if (typeof text !== "string" || !text.trim() || text.trim().length > 300)
    return tr("Enter a cue between 1 and 300 characters.");
  if (!Number.isFinite(start) || start < 0)
    return tr("Enter a non-negative start time.");
  if (!Number.isFinite(end) || end - start < 0.1 - 1e-9)
    return tr("A cue must last at least 0.1 seconds.");
  if (target === "all") return null;
  if (
    target &&
    typeof target === "object" &&
    !Array.isArray(target) &&
    Object.keys(target).length === 1
  ) {
    if (
      "dancer" in target &&
      Number.isInteger(target.dancer) &&
      target.dancer >= 0 &&
      target.dancer < data.dancers.length
    )
      return null;
    if ("group" in target && data.groups?.some(({ id }) => id === target.group))
      return null;
  }
  return tr("Choose everyone, a current dancer or a current group.");
}

export function cueLabel(data: Routine, { target }: StepCue): string {
  if (target === "all") return tr("Everyone");
  if ("dancer" in target)
    return data.dancers[target.dancer]?.name ?? tr("Missing dancer");
  return (
    data.groups?.find(({ id }) => id === target.group)?.name ??
    tr("Missing group")
  );
}

export function cueAppliesTo(
  data: Routine,
  { target }: StepCue,
  dancer: number,
): boolean {
  if (target === "all") return true;
  if ("dancer" in target) return target.dancer === dancer;
  return !!data.groups?.some(
    (group) => group.id === target.group && group.members.includes(dancer),
  );
}

export function rehearsalCues(data: Routine, time: number, dancer?: number) {
  const current: StepCue[] = [],
    next: StepCue[] = [];
  for (const cue of data.cues ?? []) {
    const { start, end } = cue;
    if (end <= time) continue;
    if (dancer !== undefined && !cueAppliesTo(data, cue, dancer)) continue;
    if (start <= time) current.push(cue);
    else {
      if (next.length && start < next[0].start) next.length = 0;
      if (!next.length || start === next[0].start) next.push(cue);
    }
  }
  return { current, next };
}
