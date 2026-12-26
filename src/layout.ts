import { useSyncExternalStore } from "react";
import { create } from "zustand";

const key = "tanzraum-list";
const remembered = () => {
  try {
    return localStorage.getItem(key) === "open";
  } catch {
    return false;
  }
};

/** What is open around the stage. */
export const useLayout = create(() => ({
  /** Full screen: only the stage, its tools and playback. */
  expanded: false,
  /** The formation list beside the stage, as it was left last time. */
  list: remembered(),
  /** The same list on top of the stage, until a tap somewhere else. */
  overlay: false,
}));

export function toggleExpanded() {
  const expanded = !useLayout.getState().expanded;
  document.body.classList.toggle("expanded", expanded);
  useLayout.setState({ expanded });
}
export function showList(list: boolean) {
  useLayout.setState({ list });
  try {
    localStorage.setItem(key, list ? "open" : "closed");
  } catch {}
}

// The same condition as for the wide layout in compact.css.
const wide =
  "(min-width: 980px) and (min-height: 511px) and (min-aspect-ratio: 1/1)";
/** Whether the formation list has room beside the stage. */
export const useBeside = () =>
  useSyncExternalStore(
    (changed) => {
      const media = matchMedia(wide);
      media.addEventListener("change", changed);
      return () => media.removeEventListener("change", changed);
    },
    () => matchMedia(wide).matches,
    () => true,
  );
