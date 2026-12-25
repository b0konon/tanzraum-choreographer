import { cueAppliesTo } from "./cues";
import type { Routine, StepCue } from "./model";

export function personalCues(
  data: Routine,
  focus: number,
  start: number,
  end: number,
): StepCue[] {
  // Summing decimal formation durations can move a shared boundary slightly.
  return (data.cues ?? [])
    .filter(
      (cue) =>
        Math.min(end, cue.end) - Math.max(start, cue.start) > 1e-9 &&
        cueAppliesTo(data, cue, focus),
    )
    .sort((a, b) => a.start - b.start);
}
