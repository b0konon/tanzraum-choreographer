import { tr, quantity } from "./i18n";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CastPreview } from "./CastPreview";
import {
  CastSpacing,
  keepGaps,
  openGaps,
  outcomeNote,
  outcomes,
  toRedistribute,
  type Outcome,
  type Spacing,
} from "./CastSpacing";
import { createCastProject, planCast, type CastChange } from "./castVariation";
import { dancerCount } from "./CrewManager";
import type { Crews } from "./CrewPicker";
import { useEditor } from "./editor";
import { Leave, Modal } from "./Modal";
import type { Routine } from "./model";
import { Avatar, Button, Icon } from "./shared";
import { library } from "./storage";
import "./cast-dialog.css";

type Cast = Routine["dancers"];
/** Kept when someone is marked present again, so a slip doesn't lose a name. */
export type Draft = {
  absent: boolean;
  substitute: boolean;
  name: string;
  color: string;
  pick: string; // Crew id and position, or empty for a typed substitute.
};
export type Drafts = Record<number, Draft>;

export const newDraft = (color: string): Draft => ({
  absent: false,
  substitute: false,
  name: "",
  color,
  pick: "",
});
export function toChanges(drafts: Drafts): CastChange[] {
  return Object.entries(drafts)
    .filter(([, draft]) => draft.absent)
    .map(([index, { substitute, name, color }]) => ({
      index: Number(index),
      ...(substitute && { substitute: { name: name.trim(), color } }),
    }));
}
export function suggestTitle(title: string) {
  const suffix = " " + tr("· alt cast");
  return (
    title
      .trim()
      .slice(0, 45 - suffix.length)
      .trimEnd() + suffix
  );
}
const nameKey = (name: string) => name.trim().normalize().toLowerCase();
/** Says why someone can't stand in for dancer i. Empty names are fine for now. */
export function nameProblem(
  cast: Cast,
  drafts: Drafts,
  i: number,
  name: string,
) {
  const key = nameKey(name);
  if (!key) return null;
  if (key === nameKey(cast[i].name))
    return tr("{0} is the absent dancer. Enter someone else.", cast[i].name);
  const dancing = cast.some(
    (dancer, j) => !drafts[j]?.absent && nameKey(dancer.name) === key,
  );
  if (dancing)
    return tr("{0} is already in this cast. Enter someone else.", name.trim());
  const other = cast.findIndex((_, j) => {
    const draft = drafts[j];
    return (
      j !== i &&
      draft?.absent &&
      draft.substitute &&
      nameKey(draft.name) === key
    );
  });
  return other < 0
    ? null
    : tr(
        "{0} already stands in for {1}. Enter someone else.",
        name.trim(),
        cast[other].name,
      );
}
function tally(cast: Cast, changes: CastChange[]) {
  if (!changes.length) return tr("Nobody is marked absent yet.");
  const substitutes = changes.filter((change) => change.substitute).length,
    gaps = changes.length - substitutes;
  return (
    [
      tr("{0} absent", changes.length),
      gaps && quantity(gaps, "gap"),
      substitutes && quantity(substitutes, "substitute"),
    ]
      .filter(Boolean)
      .join(" · ") +
    tr(". The new project has {0}.", dancerCount(cast.length - gaps))
  );
}
function Substitute({
  i,
  cast,
  drafts,
  crews,
  change,
}: {
  i: number;
  cast: Cast;
  drafts: Drafts;
  crews: Crews;
  change: (part: Partial<Draft>) => void;
}) {
  const draft = drafts[i],
    id = "castSubstitute" + i,
    problem = nameProblem(cast, drafts, i, draft.name);
  return (
    <div className="castSubstitute">
      {Array.isArray(crews) && crews.length > 0 && (
        <label className="field">
          {tr("From a saved crew")}
          <select
            id={id + "Crew"}
            value={draft.pick}
            onChange={(e) => {
              const pick = e.target.value,
                [crew, at] = pick.split(":").map(Number),
                dancer = crews.find((row) => row.id === crew)?.dancers[at];
              change(
                dancer
                  ? { pick, name: dancer.name, color: dancer.color }
                  : { pick: "" },
              );
            }}
          >
            <option value="">{tr("Enter details below")}</option>
            {crews.map((crew) => (
              <optgroup key={crew.id} label={crew.name}>
                {crew.dancers.map(({ name }, at) => {
                  const pick = `${crew.id}:${at}`,
                    taken =
                      pick !== draft.pick &&
                      !!nameProblem(cast, drafts, i, name);
                  return (
                    <option key={at} value={pick} disabled={taken}>
                      {name}
                      {taken ? " " + tr("(unavailable)") : ""}
                    </option>
                  );
                })}
              </optgroup>
            ))}
          </select>
        </label>
      )}
      <label className="field text">
        {tr("Substitute's name")}
        <input
          id={id}
          autoComplete="off"
          required
          maxLength={80}
          pattern=".*\S.*"
          value={draft.name}
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem ? id + "Problem" : undefined}
          onChange={(e) => change({ name: e.target.value, pick: "" })}
        />
      </label>
      {problem && (
        <p className="problem" id={id + "Problem"}>
          {problem}
        </p>
      )}
      <label className="field">
        {tr("Color")}
        <input
          id={id + "Color"}
          type="color"
          value={draft.color}
          onChange={(e) => change({ color: e.target.value })}
        />
      </label>
    </div>
  );
}

export function CastChanges({
  data,
  drafts,
  crews,
  change,
  retry,
}: {
  data: Routine;
  drafts: Drafts;
  crews: Crews;
  change: (i: number, part: Partial<Draft>) => void;
  retry: () => void;
}) {
  const cast = data.dancers,
    changes = toChanges(drafts);
  return (
    <>
      <p className="hint">
        {tr("Makes a separate one-time copy of “")}
        {data.title}
        {tr(
          "” for a different cast. The original stays as it is, and later changes to it don't carry over.",
        )}
      </p>
      <fieldset>
        <legend>{tr("Who is absent for the whole routine?")}</legend>
        <ul className="rows people">
          {cast.map((dancer, i) => {
            const draft = drafts[i],
              absent = !!draft?.absent;
            return (
              <li key={i}>
                <label className="pick">
                  <input
                    id={"castAbsent" + i}
                    type="checkbox"
                    checked={absent}
                    onChange={(e) => change(i, { absent: e.target.checked })}
                  />
                  <Avatar {...dancer} />
                  <span>
                    {i + 1}. {dancer.name}
                  </span>
                </label>
                {absent && (
                  <>
                    <div
                      className="castFill"
                      role="radiogroup"
                      aria-label={tr("Fill {0}'s place", dancer.name)}
                    >
                      {[false, true].map((substitute) => (
                        <label key={String(substitute)} className="pick">
                          <input
                            type="radio"
                            name={"castFill" + i}
                            checked={draft.substitute === substitute}
                            onChange={() => change(i, { substitute })}
                          />
                          <span>
                            {substitute ? tr("Substitute") : tr("Leave a gap")}
                            <em>
                              {substitute
                                ? tr(
                                    "Takes over every position, path and timing.",
                                  )
                                : tr(
                                    "The spot stays empty. You can close it up in the review.",
                                  )}
                            </em>
                          </span>
                        </label>
                      ))}
                    </div>
                    {draft.substitute && (
                      <Substitute
                        {...{ i, cast, drafts, crews }}
                        change={(part) => change(i, part)}
                      />
                    )}
                  </>
                )}
              </li>
            );
          })}
        </ul>
      </fieldset>
      {crews === "failed" && changes.some((c) => c.substitute) && (
        <div className="hint offer">
          <p role="status">
            {tr(
              "Couldn't load your saved crews. You can still enter a substitute.",
            )}
          </p>
          <Button className="soft" symbol="rotate-cw" onClick={retry}>
            {tr("Try again")}
          </Button>
        </div>
      )}
      <p className="notice" role="status">
        {tally(cast, changes)}
      </p>
    </>
  );
}

export function CastReview({
  data,
  variation,
  changes,
  index,
  open,
  asked,
  results,
  spacing,
  respace,
  title,
  rename,
}: {
  data: Routine;
  variation: Routine | null;
  changes: CastChange[];
  index: number;
  open: number[]; // Formations with a gap onstage.
  asked: number[]; // The ones to redistribute.
  results: Outcome[];
  spacing: Spacing;
  respace: (spacing: Spacing) => void;
  title: string;
  rename: (title: string) => void;
}) {
  // Ticking a formation shows it, even again after browsing elsewhere.
  const [shown, show] = useState({ index, turn: 0 });
  return (
    <>
      <div className="part">
        <h3 id="castReview" tabIndex={-1}>
          {data.dancers.length} → {dancerCount(variation?.dancers.length ?? 0)}
        </h3>
        <ul className="castSummary rows" aria-label={tr("Cast changes")}>
          {changes.map(({ index, substitute }) => (
            <li key={index}>
              <span>
                <Avatar {...data.dancers[index]} />
                <span>
                  {data.dancers[index].name}
                  <em>{tr("is absent")}</em>
                </span>
              </span>
              <Icon name="arrow-right" />
              {substitute ? (
                <span>
                  <Avatar {...substitute} />
                  <span>
                    {substitute.name}
                    <em>{tr("stands in")}</em>
                  </span>
                </span>
              ) : (
                <span>
                  <em>{tr("Leaves a gap")}</em>
                </span>
              )}
            </li>
          ))}
        </ul>
      </div>
      {open.length > 0 && (
        <CastSpacing
          {...{ data, open, asked, results, spacing }}
          change={respace}
          show={(index) => show({ index, turn: shown.turn + 1 })}
        />
      )}
      {variation && (
        <CastPreview
          key={shown.turn}
          original={data}
          variation={variation}
          initialIndex={shown.index}
          notes={asked.length ? results.map(outcomeNote) : undefined}
        />
      )}
      <label className="field text rows">
        {tr("New project title")}
        <input
          id="castTitle"
          autoComplete="off"
          required
          maxLength={45}
          pattern=".*\S.*"
          value={title}
          onChange={(e) => rename(e.target.value)}
        />
      </label>
      <div className="castNote hint">
        <p>
          <b>{tr("This is a one-time copy.")}</b>
          {" " +
            tr(
              "It includes the formations, notes and music. Later changes to either project don't carry over to the other.",
            )}
        </p>
        {asked.length > 0 ? (
          <p>
            <b>{tr("Check the movement warnings.")}</b>
            {" " +
              tr(
                "New positions change how far and how close together people move. Paths and timing stay as they were. Tap the warning count below the stage in the new project.",
              )}
          </p>
        ) : (
          <p>
            <b>{tr("Nobody is moved.")}</b>
            {" " + tr("Everyone keeps their current positions")}
            {open.length > 0 &&
              tr(", so close any gaps yourself in the new project")}
            .
          </p>
        )}
      </div>
    </>
  );
}

export function CastDialog() {
  const data = useEditor((s) => s.data),
    index = useEditor((s) => s.index);
  const [drafts, draft] = useState<Drafts>({}),
    [reviewing, review] = useState(false),
    [spacing, respace] = useState(keepGaps),
    [title, rename] = useState(() => suggestTitle(data.title)),
    [error, fail] = useState<string | null>(null),
    [crews, load] = useState<Crews>("loading"),
    [attempt, retry] = useState(0);
  const content = useRef<HTMLDivElement>(null),
    focusNext = useRef(""),
    reviewed = useRef(0),
    creating = useRef(false);
  const changes = useMemo(() => toChanges(drafts), [drafts]);
  // Typing a title must not rebuild the preview or make it disappear.
  const plan = useMemo(() => {
    if (!reviewing) return null;
    const open = openGaps(data, changes),
      asked = toRedistribute(spacing, open),
      {
        data: variation,
        error,
        adjusted,
      } = planCast(data, tr("Preview"), changes, asked),
      results = variation
        ? outcomes(data, variation, changes, asked, adjusted)
        : [];
    return { open, asked, variation, error, results };
  }, [data, changes, reviewing, spacing]);
  useEffect(() => {
    let current = true;
    library.listCrews().then(
      (rows) => current && load(rows),
      () => current && load("failed"),
    );
    return () => {
      current = false;
    };
  }, [attempt]);
  useLayoutEffect(() => {
    if (!focusNext.current) return;
    const id = focusNext.current;
    focusNext.current = "";
    document.getElementById(id)?.focus();
  });
  function back() {
    if (creating.current) return;
    focusNext.current = "castAbsent" + changes[0]?.index;
    fail(null);
    review(false);
  }
  // The buttons outside this content need it too, so listen on the dialog.
  useEffect(() => {
    if (!reviewing) return;
    const dialog = content.current?.closest("dialog");
    function step(e: KeyboardEvent) {
      if (e.key !== "Escape" || e.isComposing || e.defaultPrevented) return;
      // Step back first. The next Escape closes the dialog.
      e.preventDefault();
      back();
    }
    dialog?.addEventListener("keydown", step);
    return () => dialog?.removeEventListener("keydown", step);
  }, [reviewing]);
  function next() {
    const wrong = changes.find(
      ({ index, substitute }) =>
        substitute && nameProblem(data.dancers, drafts, index, substitute.name),
    );
    if (wrong)
      return document.getElementById("castSubstitute" + wrong.index)?.focus();
    const { error } = planCast(data, tr("Preview"), changes);
    fail(error);
    if (error) return;
    focusNext.current = "castReview";
    reviewed.current = performance.now();
    review(true);
  }
  async function finish() {
    // A double tap on the first step's button must not skip the review.
    if (creating.current || performance.now() - reviewed.current < 500) return;
    creating.current = true;
    fail(null);
    let problem: string | null;
    try {
      problem = await createCastProject(title.trim(), changes, plan?.asked);
    } catch {
      problem = tr("Could not create the project. Try again.");
    }
    creating.current = false;
    if (problem) fail(problem);
  }
  return (
    <Modal
      title={reviewing ? tr("Review alternative cast") : tr("Alternative cast")}
      wide
      label={reviewing ? tr("Create") : tr("Review")}
      fullLabel={reviewing ? tr("Create project") : tr("Review changes")}
      out={
        reviewing && (
          <Leave
            id="castBack"
            back
            title={tr("Edit changes")}
            aria-label={tr("Edit changes")}
            onClick={back}
          >
            {tr("Back")}
          </Leave>
        )
      }
      disabled={!changes.length}
      submit={reviewing ? () => void finish() : next}
    >
      <div className="part" ref={content}>
        {plan ? (
          <CastReview
            {...{ data, changes, index, spacing, title, rename }}
            {...plan}
            respace={(spacing) => {
              if (creating.current) return;
              fail(null);
              respace(spacing);
            }}
          />
        ) : (
          <CastChanges
            {...{ data, drafts, crews }}
            change={(i, part) => {
              fail(null);
              draft({
                ...drafts,
                [i]: {
                  ...(drafts[i] ?? newDraft(data.dancers[i].color)),
                  ...part,
                },
              });
            }}
            retry={() => {
              load("loading");
              retry(attempt + 1);
            }}
          />
        )}
        {(error ?? plan?.error) && (
          <p className="problem" role="alert">
            {error ?? plan?.error}
          </p>
        )}
      </div>
    </Modal>
  );
}
