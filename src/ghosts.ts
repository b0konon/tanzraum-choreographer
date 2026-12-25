import type { Formation } from "./model";

export type GhostMode = "off" | "previous" | "next" | "both";
export type GhostSide = "previous" | "next";
// A side without a form means the routine starts or ends here.
export type GhostFrame = { side: GhostSide; form?: Formation };

/** Shows or hides one side without touching the other. */
export const withGhosts = (
  mode: GhostMode,
  side: GhostSide,
  shown: boolean,
): GhostMode => {
  const other = side === "previous" ? "next" : "previous",
    kept = mode === "both" || mode === other;
  return shown ? (kept ? "both" : side) : kept ? other : "off";
};

export function ghostFrames(
  forms: Formation[],
  index: number,
  mode: GhostMode,
): GhostFrame[] {
  const frames: GhostFrame[] = [
    { side: "previous", form: forms[index - 1] },
    { side: "next", form: forms[index + 1] },
  ];
  return frames.filter(({ side }) => mode === "both" || mode === side);
}
