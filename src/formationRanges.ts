import { tr } from "./i18n";
import { edit, get, set, useEditor } from "./editor";
import { mirrorRange } from "./mirrorRange";
import type { Formation } from "./model";
import { validateRoutine } from "./storage";

export function useRangeClipboard() {
  return useEditor((state) => state.rangeClipboard);
}

// Formation arrays address dancers by position. Without stable dancer IDs,
// discard the clipboard if the ordered roster changes, even during undo.
useEditor.subscribe(({ data, rangeClipboard }, previous) => {
  if (!rangeClipboard || data.dancers === previous.data.dancers) return;
  const before = previous.data.dancers;
  if (
    data.dancers.length !== before.length ||
    data.dancers.some(
      (d, i) => d.name !== before[i].name || d.color !== before[i].color,
    )
  )
    set({ rangeClipboard: null });
});

function validRange(first: number, last: number) {
  return (
    Number.isInteger(first) &&
    Number.isInteger(last) &&
    first >= 0 &&
    first <= last &&
    last < get().data.forms.length
  );
}

function validSequence(forms: Formation[]) {
  // Validate only the sequence. Storage normalizes markers in place.
  const { title, dancers } = get().data;
  try {
    validateRoutine({ title, dancers, forms });
    return true;
  } catch {
    return false;
  }
}

export function copyRange(first: number, last: number, cut = false) {
  if (!validRange(first, last)) return tr("Select a valid formation range.");
  const { forms } = get().data;
  const sequence = forms.slice(first, last + 1);
  if (cut && sequence.length === forms.length)
    return tr("Keep at least one formation.");
  if (!validSequence(sequence)) return tr("Cannot copy invalid formations.");
  set({ rangeClipboard: structuredClone(sequence) });
  if (cut)
    edit((draft) => {
      draft.forms.splice(first, sequence.length);
    }, first);
  return null;
}

export function pasteRange(
  first: number,
  last: number,
  mode: "before" | "after" | "replace",
  mirror = false,
) {
  if (!validRange(first, last)) return tr("Select a valid formation range.");
  const { rangeClipboard } = get();
  if (!rangeClipboard) return tr("Copy or cut formations first.");
  const sequence = mirror
    ? mirrorRange(rangeClipboard)
    : structuredClone(rangeClipboard);
  if (!validSequence(sequence)) return tr("Cannot paste invalid formations.");

  // edit resets changed destinations on existing forms. The inserted tail
  // is new, so explicitly drop its move to the original destination.
  const tail = sequence[sequence.length - 1];
  delete tail.controls;
  delete tail.timings;
  const at = mode === "after" ? last + 1 : first;
  const count = mode === "replace" ? last - first + 1 : 0;
  edit((draft) => {
    draft.forms.splice(at, count, ...sequence);
  }, at);
  return null;
}
