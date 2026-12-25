import type { CastChange } from "./castVariation";
import type { Routine } from "./model";

/** Gaps stay unless someone asks for more, in every formation or a few. */
export type Spacing = { mode: "gaps" | "all" | "some"; chosen: number[] };
export const keepGaps: Spacing = { mode: "gaps", chosen: [] };

type Skip = "stuck" | "unsuitable";
/** What happens to a formation's spacing, and who moved if it changed. */
export type Outcome =
  | { kind: "changed"; moved: string[] }
  | { kind: "skipped"; why: Skip }
  | { kind: "kept" | "noGap" };

const reasons: Record<Skip, string> = {
  stuck: "nobody onstage is free to move",
  unsuitable: "no suitable spacing found",
};
const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

/** The formations where an absent dancer leaves an empty spot onstage. */
export function openGaps({ forms }: Routine, changes: CastChange[]) {
  return forms.flatMap((form, i) =>
    changes.some(({ index, substitute }) => !substitute && !form.wings?.[index])
      ? [i]
      : [],
  );
}

/** The formations to redistribute. A choice whose gap has gone is left out. */
export function toRedistribute({ mode, chosen }: Spacing, open: number[]) {
  if (mode === "gaps") return [];
  return mode === "all" ? open : open.filter((i) => chosen.includes(i));
}

export function outcomes(
  data: Routine,
  variation: Routine,
  changes: CastChange[],
  asked: number[],
  adjusted: number[] = [],
): Outcome[] {
  const open = openGaps(data, changes),
    absent = new Set(changes.map(({ index }) => index)),
    gaps = new Set(
      changes.flatMap((c) => (c.substitute ? [] : [c.index])),
    ),
    // Original roster places, in the order the new cast keeps them.
    kept = data.dancers.flatMap((_, i) => (gaps.has(i) ? [] : [i]));
  return data.forms.map((form, f) => {
    if (adjusted.includes(f)) {
      const points = variation.forms[f].points;
      return {
        kind: "changed",
        moved: kept.flatMap((from, to) =>
          points[to].some((value, axis) => value !== form.points[from][axis])
            ? [variation.dancers[to].name]
            : [],
        ),
      };
    }
    if (!open.includes(f)) return { kind: "noGap" };
    if (!asked.includes(f)) return { kind: "kept" };
    const free = kept.some(
      (i) => !absent.has(i) && !form.locked?.[i] && !form.wings?.[i],
    );
    return { kind: "skipped", why: free ? "unsuitable" : "stuck" };
  });
}

/** One formation's outcome in words, for below its preview. */
export function outcomeNote(outcome: Outcome) {
  switch (outcome.kind) {
    case "changed":
      return `Redistributed. ${count(outcome.moved.length, "dancer")} moved: ${outcome.moved.join(", ")}.`;
    case "skipped":
      return `Skipped, ${reasons[outcome.why]}. The gap stays.`;
    case "kept":
      return "Not selected. The gap stays.";
    case "noGap":
      return "No gap onstage here. Nobody moved.";
  }
}

function summary(asked: number[], open: number[], results: Outcome[]) {
  if (!asked.length)
    return `Gaps stay in ${count(open.length, "formation")}.`;
  const changed = results.filter((r) => r.kind === "changed").length;
  return `${count(changed, "formation")} changed, ${asked.length - changed} skipped.`;
}

export function CastSpacing({
  data,
  open,
  asked,
  results,
  spacing,
  change,
  show,
}: {
  data: Routine;
  open: number[];
  asked: number[];
  results: Outcome[];
  spacing: Spacing;
  change: (spacing: Spacing) => void;
  show: (index: number) => void;
}) {
  const { mode, chosen } = spacing,
    label = (i: number) => `${i + 1}. ${data.forms[i].name}`;
  const options: [Spacing["mode"], string, string][] = [
    ["gaps", "Keep gaps", "Nobody moves."],
    [
      "all",
      "Redistribute the whole routine",
      "Spreads the others out wherever there's a gap.",
    ],
    [
      "some",
      "Redistribute selected formations",
      "You choose where. Other gaps stay.",
    ],
  ];
  const list = (title: string, matches: (result: Outcome) => boolean) => {
    const found = results.flatMap((r, i) => (matches(r) ? [label(i)] : []));
    return (
      found.length > 0 && (
        <p>
          <b>{title}:</b> {found.join(", ")}
        </p>
      )
    );
  };
  return (
    <div className="castSpacing">
      <fieldset>
        <legend>What should happen to the gaps?</legend>
        <div className="castFill">
          {options.map(([value, name, hint]) => (
            <label key={value}>
              <input
                id={"castSpacing-" + value}
                type="radio"
                name="castSpacing"
                checked={mode === value}
                onChange={() => change({ ...spacing, mode: value })}
              />
              <span>
                {name}
                <em>{hint}</em>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {mode === "some" && (
        <fieldset>
          <legend>Formations with a gap</legend>
          <div className="castForms">
            {open.map((i) => (
              <label key={i}>
                <input
                  id={"castForm" + i}
                  type="checkbox"
                  checked={chosen.includes(i)}
                  onChange={(e) => {
                    const rest = chosen.filter((other) => other !== i);
                    change({
                      ...spacing,
                      chosen: e.target.checked ? [...rest, i] : rest,
                    });
                    show(i);
                  }}
                />
                <span>{label(i)}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <div className="castOutcome">
        <p role="status">
          {mode === "some" && !asked.length && "No formation selected yet. "}
          {summary(asked, open, results)}
        </p>
        {asked.length > 0 && (
          <>
            {list("Changed", (r) => r.kind === "changed")}
            {(["stuck", "unsuitable"] as const).map((why) => (
              <div key={why}>
                {list(
                  `Skipped, ${reasons[why]}`,
                  (r) => r.kind === "skipped" && r.why === why,
                )}
              </div>
            ))}
            {list("No gap onstage", (r) => r.kind === "noGap")}
          </>
        )}
      </div>
      {mode !== "gaps" && (
        <p className="hint">
          Locked dancers, anyone waiting offstage and substitutes stay where
          they are. Only the others move.
        </p>
      )}
    </div>
  );
}
