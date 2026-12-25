import { tr } from "./i18n";
import { cueError } from "./cues";
import { edit, end, get } from "./editor";
import type { StepCue } from "./model";

export function saveCue(
  input: Omit<StepCue, "id"> & { id?: string },
): string | null {
  const { data } = get();
  const error = cueError(data, input);
  if (error) return error;
  const { id, start, end: stop, target } = input;
  const existing = data.cues ?? [];
  const index = existing.findIndex((cue) => cue.id === id);
  const previous = existing[index];
  if (id !== undefined && !previous) return tr("This cue no longer exists.");
  const limit = end();
  if (
    (start > limit && start !== previous?.start) ||
    (stop > limit && stop !== previous?.end)
  )
    return tr("Choose a time within the timeline.");

  const text = input.text.trim();
  if (
    previous &&
    previous.text === text &&
    previous.start === start &&
    previous.end === stop &&
    JSON.stringify(previous.target) === JSON.stringify(target)
  )
    return null;

  const cue: StepCue = {
    id: id ?? crypto.getRandomValues(new Uint32Array(4)).join("-"),
    text,
    start,
    end: stop,
    target: target === "all" ? target : { ...target },
  };
  edit((draft) => {
    const cues = (draft.cues ??= []);
    if (previous) cues[index] = cue;
    else cues.push(cue);
    cues.sort((a, b) => a.start - b.start);
  }, "playhead");
  return null;
}

export function deleteCue(id: string): void {
  if (!get().data.cues?.some((cue) => cue.id === id)) return;
  edit((data) => {
    data.cues = data.cues?.filter((cue) => cue.id !== id);
    if (!data.cues?.length) delete data.cues;
  }, "playhead");
}
