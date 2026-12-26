import { create } from "zustand";
import type { GhostMode } from "./ghosts";

export const pathModes = ["off", "moving", "always"] as const;
export type RehearsalLook = {
  paths: (typeof pathModes)[number];
  grid: boolean;
  ghosts: GhostMode;
};
export const usualLook: RehearsalLook = {
  paths: "moving",
  grid: true,
  ghosts: "off",
};

const key = "tanzraum-rehearsal-look";
/** Fills in whatever is missing or unknown. */
export function readLook(saved: string | null): RehearsalLook {
  let value: Partial<RehearsalLook> | null = null;
  try {
    value = JSON.parse(saved ?? "null");
  } catch {}
  const { paths, grid, ghosts } = value ?? {};
  return {
    paths: pathModes.find((mode) => mode === paths) ?? usualLook.paths,
    grid: grid !== false,
    ghosts:
      (["previous", "next", "both"] as const).find((mode) => mode === ghosts) ??
      "off",
  };
}
function saved() {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** What the rehearsal stage shows. The device remembers it for next time. */
export const useRehearsalLook = create<RehearsalLook>(() => readLook(saved()));
export function setLook(change: Partial<RehearsalLook>) {
  useRehearsalLook.setState(change);
  try {
    localStorage.setItem(key, JSON.stringify(useRehearsalLook.getState()));
  } catch {}
}
