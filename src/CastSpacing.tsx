import { tr, quantity } from "./i18n";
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
  get stuck() {
    return tr("nobody onstage is free to move");
  },
  get unsuitable() {
    return tr("no suitable spacing found");
  },
};
const count = quantity;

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
    gaps = new Set(changes.flatMap((c) => (c.substitute ? [] : [c.index]))),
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
      return tr(
        "Redistributed. {0} moved: {1}.",
        count(outcome.moved.length, "dancer"),
        outcome.moved.join(", "),
      );
    case "skipped":
      return tr("Skipped, {0}. The gap stays.", reasons[outcome.why]);
    case "kept":
      return tr("Not selected. The gap stays.");
    case "noGap":
      return tr("No gap onstage here. Nobody moved.");
  }
}

function summary(asked: number[], open: number[], results: Outcome[]) {
  if (!asked.length)
    return tr("Gaps stay in {0}.", count(open.length, "formation"));
  const changed = results.filter((r) => r.kind === "changed").length;
  return tr(
    "{0} changed, {1} skipped.",
    count(changed, "formation"),
    asked.length - changed,
  );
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
    ["gaps", tr("Keep gaps"), tr("Nobody moves.")],
    [
      "all",
      tr("Redistribute the whole routine"),
      tr("Spreads the others out wherever there's a gap."),
    ],
    [
      "some",
      tr("Redistribute selected formations"),
      tr("You choose where. Other gaps stay."),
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
    <div className="part">
      <fieldset>
        <legend>{tr("What should happen to the gaps?")}</legend>
        <div className="rows">
          {options.map(([value, name, hint]) => (
            <label key={value} className="pick">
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
          <legend>{tr("Formations with a gap")}</legend>
          <div className="rows">
            {open.map((i) => (
              <label key={i} className="pick">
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
      <div className="castOutcome hint">
        <p role="status">
          {mode === "some" &&
            !asked.length &&
            tr("No formation selected yet.") + " "}
          {summary(asked, open, results)}
        </p>
        {asked.length > 0 && (
          <>
            {list(tr("Changed"), (r) => r.kind === "changed")}
            {(["stuck", "unsuitable"] as const).map((why) => (
              <div key={why}>
                {list(
                  tr("Skipped, {0}", reasons[why]),
                  (r) => r.kind === "skipped" && r.why === why,
                )}
              </div>
            ))}
            {list(tr("No gap onstage"), (r) => r.kind === "noGap")}
          </>
        )}
      </div>
      {mode !== "gaps" && (
        <p className="hint">
          {tr(
            "Locked dancers, anyone waiting offstage and substitutes stay where they are. Only the others move.",
          )}
        </p>
      )}
    </div>
  );
}
