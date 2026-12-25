import type { Formation } from "./model";

export const ghostModes = ["off", "previous", "next", "both"] as const;
export type GhostMode = (typeof ghostModes)[number];
export type GhostSide = "previous" | "next";
// A side without a form means the routine starts or ends here.
export type GhostFrame = { side: GhostSide; form?: Formation };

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
