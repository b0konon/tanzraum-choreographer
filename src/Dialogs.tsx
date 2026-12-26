import { decimal, number, quantity, tr } from "./i18n";
import {
  Fragment,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
} from "react";
import {
  edit,
  open,
  seek,
  set,
  start,
  addProject,
  useEditor,
  changeTrack,
} from "./editor";
import {
  defaultStage,
  inspectMove,
  recommend,
  stageSettings,
} from "./formations";
import { colors, removeDancer, type Stage } from "./model";
import { Modal, Name, nameOf, num, close } from "./Modal";
import { Avatar, Button, Icon, Mini, meters } from "./shared";
import { Projects, Export } from "./Projects";
import { deleteFormation, useDeleteReason } from "./DeleteTools";
import { SplitField } from "./SplitTools";
import type { Crew } from "./storage";
import { projectStarted } from "./guide";
import { NameDancers } from "./NameDancers";
import { Segments } from "./ToolMenu";
import { Welcome } from "./Welcome";
import { CastDialog } from "./CastDialog";
import { CrewManager } from "./CrewManager";
import { CrewPicker } from "./CrewPicker";
import { obstacleKinds } from "./ObstacleLayer";
import { PresetLibrary } from "./PresetLibrary";
import { joiningPoint, newRoutine, numberedDancers } from "./newRoutine";
import {
  draftOf,
  StageFields,
  stageLimits,
  stageOf,
  stageSize,
} from "./StageFields";
import { StageLibrary } from "./StageLibrary";
import { BackgroundButton, BackgroundDialog } from "./BackgroundEditor";
import { StagePicker } from "./StagePicker";
import { stageFields } from "./stages";
import "./dialogs.css";

type Report = ReturnType<typeof inspectMove>["issues"][];
function Dimensions({ stage }: { stage: Stage }) {
  return (
    <div className="rows">
      {stageFields().map(([key, title]) => (
        <label key={key} className="field">
          {title}
          <input
            type="number"
            step=".01"
            min=".1"
            max="1000"
            required
            name={key}
            id={"stage-" + key}
            defaultValue={stage[key]}
          />
        </label>
      ))}
    </div>
  );
}
const stageFrom = (fields: FormData): Stage => ({
  width: num(fields, "width"),
  depth: num(fields, "depth"),
  speed: num(fields, "speed"),
  spacing: num(fields, "spacing"),
});
// Tight spacing, and standing in an object, happen before anyone moves.
const moving = ({ kind, t }: Report[number][number]) =>
  kind !== "spacing" && !(kind === "obstacle" && t === 0);
const needed = (distance: number, stage: Stage) =>
  Math.ceil((distance / stage.speed) * 10) / 10;
function Quality({ findings }: { findings: Report }) {
  const data = useEditor((s) => s.data),
    stage = stageSettings(data);
  const [expanded, expand] = useState(false),
    kinds = new Set(findings.flat().map(({ kind }) => kind));
  return (
    <Modal
      title={tr("Check routine")}
      wide
      label={expanded ? tr("Recheck") : undefined}
      fullLabel={expanded ? tr("Save & recheck") : undefined}
      submit={(fields) => {
        if (!expanded) return close();
        edit((d) => {
          d.stage = stageFrom(fields);
        });
        expand(false);
        open("quality");
      }}
    >
      <details
        id="settings"
        className="rows"
        open={expanded}
        onToggle={(e) => expand(e.currentTarget.open)}
      >
        <summary>
          <Icon name="settings-2" />
          <span>
            {tr("Limits")}
            <em>
              {stageSize(stage)} · {stageLimits(stage)}
            </em>
          </span>
          <Icon name="chevron-down" />
        </summary>
        <Dimensions stage={stage} />
      </details>
      <p className="hint">
        {tr(
          "Estimates follow straight or curved paths. Speed is averaged over each move. Gaps are measured center to center. Tap a warning to inspect it on stage.",
        )}
        {!!data.obstacles?.length &&
          " " +
            tr(
              "Props and restricted zones are checked against the center of each dancer only, so leave extra room around them.",
            )}
      </p>
      {kinds.size > 0 && (
        <div className="explained rows">
          <p>
            {tr(
              "Warnings are hints. You can keep a formation that works in rehearsal.",
            )}
          </p>
          <ul>
            {kinds.has("collision") && (
              <li>
                <b>{tr("Possible collision")}</b>{" "}
                {tr(
                  "Two dancers get too close on the way. Under Paths & timing, curve one path or let one of them start later.",
                )}
              </li>
            )}
            {kinds.has("spacing") && (
              <li>
                <b>{tr("Tight spacing")}</b>{" "}
                {tr("Two dancers stand very close. Move them apart.")}
              </li>
            )}
            {kinds.has("speed") && (
              <li>
                <b>{tr("Too fast")}</b>{" "}
                {tr(
                  "The way is long for the time. Give the formation more travel seconds or shorten the way.",
                )}
              </li>
            )}
          </ul>
        </div>
      )}
      <div className="report part">
        {!findings.some((group) => group.length) && (
          <p className="nothing rows">
            {tr("No issues found at these limits.")}
          </p>
        )}
        {findings.map((group, i) => {
          if (!group.length) return null;
          const f = data.forms[i];
          return (
            <div className="issueGroup" key={i}>
              <h3>
                {i + 1} · {f.name}
                {group.some(moving) ? " → " + data.forms[i + 1].name : ""}
              </h3>
              <div className="rows">
                {group.map((issue, k) => {
                  const { kind, distance, t, i: a, j: b } = issue,
                    travels = moving(issue);
                  const object = data.obstacles?.find(
                      (o) => o.id === issue.obstacleId,
                    ),
                    type = object
                      ? obstacleKinds[object.kind]
                      : tr("stage object");
                  const timing = f.timings?.[a];
                  const seconds =
                    f.travel * (timing ? timing[1] - timing[0] : 1);
                  const offset =
                    !travels || !f.travel
                      ? 0
                      : f.duration - f.travel + t * f.travel;
                  return (
                    <Button
                      key={k}
                      className="finding more"
                      data-form={i}
                      data-issue={k}
                      onClick={() => {
                        close();
                        set({
                          paths: travels,
                          highlight: b === undefined ? [a] : [a, b],
                        });
                        seek(start(i) + offset);
                      }}
                    >
                      <span>
                        <b>
                          {data.dancers[a].name}
                          {b !== undefined
                            ? " & " + data.dancers[b].name
                            : ""}{" "}
                          ·{" "}
                          {kind === "speed"
                            ? seconds
                              ? decimal(distance / seconds) + " m/s"
                              : tr("No travel time")
                            : kind === "spacing"
                              ? tr("Tight spacing")
                              : kind === "obstacle"
                                ? object
                                  ? `${object.name} (${type})`
                                  : tr("Stage object")
                                : tr("Possible collision")}
                        </b>
                        <em>
                          {kind !== "obstacle" && meters(distance) + " "}
                          {kind === "speed"
                            ? tr(
                                "in {0} s. Allow at least {1} s.",
                                Number(seconds.toPrecision(6)),
                                needed(distance, stage),
                              )
                            : kind === "spacing"
                              ? tr("apart in this formation.")
                              : kind === "obstacle"
                                ? travels
                                  ? tr(
                                      "Center reaches this {0} {1} s into travel.",
                                      type,
                                      decimal(t * f.travel),
                                    )
                                  : tr(
                                      "Center is inside this {0} at the start of the formation.",
                                      type,
                                    )
                                : tr(
                                    "apart {0} s into travel.",
                                    decimal(t * f.travel),
                                  )}
                        </em>
                      </span>
                      <Icon name="chevron-right" />
                    </Button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </Modal>
  );
}
// Time fields use step="any". Snapped cues hold exact times such as 3.125, and
// a coarser step would block the whole form even when the time is untouched.
// Browsers nudge those fields by 1, so the arrow keys and the - and + buttons
// add 0.1 here instead, keeping every decimal the time already has.
export function nudge(value: string, by: number, min: string, max: string) {
  const time = Number(value);
  const decimals = String(time).split(".")[1]?.length ?? 1;
  const next = Number((time + by).toFixed(decimals));
  return String(Math.min(Number(max || Infinity), Math.max(Number(min), next)));
}
function TimeField({
  label,
  write,
  ...props
}: ComponentProps<"input"> & {
  id: string;
  label: string;
  write?: (value: string) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  function step(by: number) {
    const input = ref.current!;
    const next = nudge(input.value, by, input.min, input.max);
    if (write) write(next);
    else input.value = next;
  }
  // The label sits outside the group so tapping it focuses the input.
  return (
    <div className="field">
      <label htmlFor={props.id}>{label}</label>
      <div className="stepper">
        <Button
          aria-label={tr("Decrease {0} by 0.1", label)}
          onClick={() => step(-0.1)}
        >
          −
        </Button>
        <input
          {...props}
          ref={ref}
          type="number"
          step="any"
          required
          onChange={write && ((e) => write(e.target.value))}
          onKeyDown={(e) => {
            if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
            e.preventDefault();
            step(e.key === "ArrowUp" ? 0.1 : -0.1);
          }}
        />
        <Button
          aria-label={tr("Increase {0} by 0.1", label)}
          onClick={() => step(0.1)}
        >
          +
        </Button>
      </div>
    </div>
  );
}
function SuggestViews({
  saved,
  show,
}: {
  saved: boolean;
  show: (saved: boolean) => void;
}) {
  return (
    <Segments label={tr("Formation source")}>
      <Button
        id="suggestedShapes"
        symbol="sparkles"
        aria-pressed={!saved}
        onClick={() => show(false)}
      >
        {tr("Suggested")}
      </Button>
      <Button
        id="savedPresets"
        symbol="bookmark"
        aria-pressed={saved}
        onClick={() => show(true)}
      >
        {tr("My presets")}
      </Button>
    </Segments>
  );
}
function Suggest() {
  const data = useEditor((s) => s.data),
    index = useEditor((s) => s.index),
    f = data.forms[index],
    stage = stageSettings(data);
  const [value, travelTime] = useState(
      String(f.travel || Math.min(3, f.duration)),
    ),
    [name, choose] = useState(""),
    [play, replay] = useState(0),
    [saved, show] = useState(false);
  const travel = Number(value);
  function retime(value: string) {
    travelTime(value);
    replay(0);
  }
  const choices = useMemo(
    () =>
      recommend({ ...f, travel }, stageSettings(data), data.obstacles).filter(
        (c) => c.max > 1e-6,
      ),
    [data, f, travel],
  );
  // Every view is a Modal here, so switching keeps the dialog open and focused.
  const views = <SuggestViews saved={saved} show={show} />;
  if (saved)
    return (
      <Modal title={tr("Formation presets")} wide>
        {views}
        <PresetLibrary />
      </Modal>
    );
  if (!choices.length)
    return (
      <Modal title={tr("Suggest next formation")} wide>
        {views}
        <p className="nothing rows">
          {tr("Bring at least one dancer onstage to see suggestions.")}
        </p>
      </Modal>
    );
  const onstage = (_: unknown, i: number) => !f.wings?.[i];
  const preview = { ...data, dancers: data.dancers.filter(onstage) };
  const pick = choices.find((c) => c.name === name) ?? choices[0];
  return (
    <Modal
      title={tr("Suggest next formation")}
      wide
      label={tr("Insert")}
      fullLabel={tr("Insert after current")}
      submit={() =>
        edit((d, i) => {
          d.forms[i].travel = travel;
          d.forms.splice(i + 1, 0, {
            name: pick.name,
            points: structuredClone(pick.points),
            wings: f.wings?.slice(),
            travel,
            duration: f.duration,
            note: "",
          });
        }, index + 1)
      }
    >
      {views}
      <div className="suggestHead">
        <div id="preview">
          <Mini
            key={play}
            data={preview}
            points={pick.points.filter(onstage)}
            from={play ? f.points.filter(onstage) : undefined}
            duration={travel}
          />
        </div>
        <div className="rows">
          <p id="distance">
            <strong id="pickName">{pick.name}</strong>
            {tr("Longest trip") + " "}
            {meters(pick.max)}
            {" " + tr("· Needs") + " "}
            {number(needed(pick.max, stage))}
            {" " + tr("s at") + " "}
            {number(stage.speed)} m/s
          </p>
          <TimeField
            label={tr("Travel from {0} (s)", f.name)}
            id="moveTime"
            min={Math.min(0.1, f.travel || 0.1)}
            max={f.duration}
            value={value}
            write={retime}
          />
          <Button
            id="replay"
            symbol="play"
            disabled={travel <= 0 || travel > f.duration}
            onClick={() => replay(play + 1)}
          >
            {tr("Preview")}
          </Button>
        </div>
      </div>
      <p className="hint">
        {tr(
          "Fewer warnings and shorter trips from this formation rank first. Inserting a formation shifts later cues by",
        )}{" "}
        {Number(f.duration.toPrecision(6))} s.
      </p>
      <div id="choices">
        {choices.map((c, i) => (
          <Button
            key={c.name}
            className="shape"
            data-pick={i}
            aria-pressed={pick === c}
            onClick={() => {
              choose(c.name);
              replay(play + 1);
            }}
          >
            <Mini data={preview} points={c.points.filter(onstage)} />
            <b>{c.name}</b>
            <em className={c.warnings ? "warn" : ""}>
              {c.warnings
                ? quantity(c.warnings, "warning")
                : meters(c.max) + " max"}
            </em>
          </Button>
        ))}
      </div>
    </Modal>
  );
}
// Each of these closes the form without saving it.
const leaving = "#close, #earlier, #later, #splitHere, #remove";
/** Asks before a form closes with unsaved changes, however it is closed. */
export function guardForm(form: HTMLFormElement) {
  const dialog = form.closest("dialog")!,
    listening = new AbortController(),
    options = { capture: true, signal: listening.signal };
  const typed = () => JSON.stringify([...new FormData(form)]),
    initial = typed();
  const mayLeave = () =>
    typed() === initial ||
    confirm(tr("Discard your changes to this formation?"));
  function leave(e: Event) {
    e.preventDefault();
    e.stopImmediatePropagation();
    if (mayLeave()) close();
  }
  form.addEventListener(
    "click",
    (e) => {
      if ((e.target as Element).closest(leaving) && !mayLeave())
        e.stopPropagation();
    },
    options,
  );
  // Handled here because a browser may ignore a second refusal to close.
  dialog.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Escape") leave(e);
    },
    options,
  );
  dialog.addEventListener("cancel", leave, options);
  // The back gesture on a phone can close it without asking at all.
  dialog.addEventListener(
    "close",
    (e) => {
      dialog.showModal();
      leave(e);
    },
    options,
  );
  return () => listening.abort();
}
function EditFormation({ add }: { add: boolean }) {
  const data = useEditor((s) => s.data),
    index = useEditor((s) => s.index),
    f = data.forms[index],
    kept = useDeleteReason(),
    note = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => guardForm(note.current!.form!), []);
  function move(delta: number) {
    edit((d, i) => {
      const [current] = d.forms.splice(i, 1);
      d.forms.splice(i + delta, 0, current);
    }, index + delta);
  }
  return (
    <Modal
      title={add ? tr("Add formation") : tr("Edit formation")}
      label={add ? tr("Add") : tr("Save")}
      fullLabel={add ? tr("Add after current") : tr("Save changes")}
      submit={(fields) => {
        const duration = num(fields, "duration"),
          travel = num(fields, "travel");
        if (travel > duration)
          return alert(tr("Travel cannot exceed the total time."));
        edit(
          (d, i) => {
            const details = {
              name: nameOf(fields),
              note: String(fields.get("cue")),
              duration,
              travel,
            };
            if (add)
              d.forms.splice(i + 1, 0, {
                ...details,
                points: structuredClone(f.points),
                wings: f.wings?.slice(),
              });
            else Object.assign(d.forms[i], details);
          },
          index + Number(add),
        );
      }}
    >
      <div className="rows">
        <Name
          value={add ? tr("Formation") + " " + (data.forms.length + 1) : f.name}
        />
      </div>
      <div className="rows">
        <TimeField
          label={tr("Total seconds")}
          id="duration"
          name="duration"
          defaultValue={f.duration}
          min=".1"
          max="3600"
        />
        <TimeField
          label={tr("Travel seconds")}
          id="travel"
          name="travel"
          defaultValue={f.travel}
          min="0"
        />
      </div>
      <p className="hint">
        {tr(
          "Travel to the next formation takes place at the end of this time. The last formation stays in place.",
        )}
      </p>
      <label className="rows field text">
        {tr("Rehearsal note")}
        <textarea
          ref={note}
          id="cue"
          name="cue"
          rows={3}
          defaultValue={add ? "" : f.note}
        />
      </label>
      {!add && (
        <>
          <div className="rows">
            <div className="row">
              <Button
                id="earlier"
                symbol="arrow-up"
                disabled={!index}
                onClick={() => move(-1)}
              >
                {tr("Earlier")}
              </Button>
              <Button
                id="later"
                symbol="arrow-down"
                disabled={index === data.forms.length - 1}
                onClick={() => move(1)}
              >
                {tr("Later")}
              </Button>
            </div>
            <SplitField />
          </div>
          <Button
            id="remove"
            symbol="trash-2"
            className="rows danger"
            disabled={kept !== undefined}
            aria-describedby={kept && "removeInfo"}
            onClick={deleteFormation}
          >
            {tr("Delete formation")}
          </Button>
          {kept && (
            <p className="hint" id="removeInfo">
              {kept}
            </p>
          )}
        </>
      )}
    </Modal>
  );
}
function NewProject() {
  const [crew, choose] = useState<Crew | null>(null);
  return (
    <Modal
      title={tr("New project")}
      label={tr("Create")}
      fullLabel={tr("Create project")}
      submit={async (fields) => {
        const data = newRoutine({
          title: nameOf(fields),
          stage: stageFrom(fields),
          dancers: crew?.dancers ?? numberedDancers(num(fields, "size")),
        });
        if (await addProject(() => ({ data }))) projectStarted();
      }}
    >
      <div className="rows">
        <Name label={tr("Project title")} value={tr("Untitled")} />
      </div>
      <CrewPicker crew={crew} choose={choose} />
      <StagePicker initial={defaultStage} />
    </Modal>
  );
}
function StageDimensions() {
  const data = useEditor((s) => s.data);
  const [draft, write] = useState(() => draftOf(stageSettings(data))),
    [picturing, editBackground] = useState(false),
    opener = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Modal
        title={tr("Stage dimensions")}
        wide
        label={tr("Save")}
        fullLabel={tr("Save stage")}
        submit={(fields) =>
          edit((d) => {
            d.stage = stageFrom(fields);
          })
        }
      >
        <StageFields draft={draft} write={write} />
        <p className="hint">
          {tr(
            "Width runs along the audience edge. Depth runs from the audience to backstage. Changing the size scales all formations proportionally and recalculates warnings. Max speed and min gap set the limits for warnings and suggestions.",
          )}
        </p>
        <BackgroundButton
          id="dimensionsBackground"
          className="rows"
          onOpen={(from) => {
            opener.current = from;
            editBackground(true);
          }}
        />
        <StageLibrary settings={stageOf(draft)} />
      </Modal>
      {/* Beside the dialog, because a form can't contain another one. */}
      {picturing && (
        <BackgroundDialog
          opener={opener}
          onClose={() => editBackground(false)}
        />
      )}
    </>
  );
}
type TrackChange = "replace" | "remove";
/** Undo doesn't cover the track, so losing it takes a second step. */
export function MusicFields({
  name,
  asking,
  ask,
  last,
}: {
  name: string;
  asking: TrackChange | null;
  ask: (change: TrackChange | null) => void;
  last?: TrackChange; // Gets the focus back.
}) {
  if (asking)
    return (
      // The keys give each step new buttons, so the focus moves along.
      <Fragment key="ask">
        <p id="trackWarning" className="nothing">
          {asking === "replace" ? tr("Replace") : tr("Remove")} “{name}
          {tr("”? Undo can’t bring it back.")}
        </p>
        <Button
          id="keepTrack"
          autoFocus
          aria-describedby="trackWarning"
          onClick={() => ask(null)}
        >
          {tr("Keep track")}
        </Button>
        {asking === "replace" ? (
          // Its own tap, since browsers only open the file picker right after one.
          <Button
            id="confirmReplace"
            symbol="music-2"
            className="danger"
            onClick={() => {
              close();
              document.getElementById("audioFile")?.click();
            }}
          >
            {tr("Choose new track")}
          </Button>
        ) : (
          <Button
            id="confirmRemove"
            symbol="trash-2"
            className="danger"
            onClick={() => changeTrack(null)}
          >
            {tr("Remove track")}
          </Button>
        )}
      </Fragment>
    );
  return (
    <Fragment key="choose">
      <Button
        id="changeTrack"
        symbol="music-2"
        autoFocus={last === "replace"}
        onClick={() => ask("replace")}
      >
        {tr("Replace track")}
      </Button>
      <Button
        id="remove"
        className="danger"
        symbol="trash-2"
        autoFocus={last === "remove"}
        onClick={() => ask("remove")}
      >
        {tr("Remove track")}
      </Button>
      <p>
        {tr(
          "Music is saved locally with this project. Include it in an export to transfer it to another device.",
        )}
      </p>
    </Fragment>
  );
}
function Music() {
  const name = useEditor((s) => s.track?.name ?? "");
  const [asking, choose] = useState<TrackChange | null>(null),
    [last, remember] = useState<TrackChange>();
  return (
    <Modal title={tr("Music")}>
      {name && <h3>{name}</h3>}
      <div className="rows music">
        <MusicFields
          name={name}
          asking={asking}
          last={last}
          ask={(change) => {
            if (change) remember(change);
            choose(change);
          }}
        />
      </div>
    </Modal>
  );
}
export function Dialogs({ findings }: { findings: Report }) {
  const panel = useEditor((s) => s.panel);
  const data = useEditor((s) => s.data);
  if (panel === null) return null;
  switch (panel) {
    case "transition":
      return null; // Stage owns the path editor.
    case "welcome":
      return <Welcome />;
    case "project":
      return <Projects />;
    case "export":
      return <Export />;
    case "quality":
      return <Quality findings={findings} />;
    case "suggest":
      return <Suggest />;
    case "edit":
    case "add":
      return <EditFormation add={panel === "add"} />;
    case "newProject":
      return <NewProject />;
    case "rename":
      return (
        <Modal
          title={tr("Rename project")}
          label={tr("Save")}
          submit={(fields) =>
            edit((d) => {
              const title = nameOf(fields);
              // With a name of its own, it's nobody's example anymore.
              if (title !== d.title) delete d.example;
              d.title = title;
            })
          }
        >
          <div className="rows">
            <Name label={tr("Project title")} value={data.title} />
          </div>
        </Modal>
      );
    case "dimensions":
      return <StageDimensions />;
    case "music":
      return <Music />;
    case "cast":
      return (
        <Modal title={quantity(data.dancers.length, "dancer")}>
          <div className="roster rows people">
            {data.dancers.map((d, i) => (
              <Button
                key={i}
                id={"d" + i}
                className="more"
                onClick={() => open(i)}
              >
                <Avatar {...d} />
                <span>{d.name}</span>
                <Icon name="chevron-right" />
              </Button>
            ))}
          </div>
          <div className="rows">
            <Button
              id="newDancer"
              symbol="plus"
              onClick={() => open(data.dancers.length)}
            >
              {tr("Add dancer")}
            </Button>
            <Button
              id="nameDancers"
              symbol="pencil"
              onClick={() => open("names")}
            >
              {tr("Enter names")}
            </Button>
            <Button
              id="castVariation"
              symbol="users-round"
              onClick={() => open("castVariation")}
            >
              {tr("Create alternative cast")}
            </Button>
          </div>
          <CrewManager />
        </Modal>
      );
    case "names":
      return <NameDancers />;
    case "castVariation":
      return <CastDialog />;
    default: {
      const i = panel,
        dancer = data.dancers[i];
      return (
        <Modal
          title={dancer ? tr("Edit dancer") : tr("Add dancer")}
          label={dancer ? tr("Save") : tr("Add")}
          submit={(fields) =>
            edit((d) => {
              d.dancers[i] = {
                name: nameOf(fields),
                color: String(fields.get("color")),
              };
              if (!dancer)
                d.forms.forEach((f) => {
                  f.points.push(joiningPoint(i));
                  f.wings?.push(null);
                  f.locked?.push(false);
                  f.facing?.push(null);
                  f.timings?.push(null);
                  f.controls?.push(null);
                });
            })
          }
        >
          <div className="rows">
            <Name value={dancer?.name || ""} />
            <label className="field">
              {tr("Marker color")}
              <input
                id="color"
                name="color"
                type="color"
                defaultValue={dancer?.color || colors[i % colors.length]}
              />
            </label>
          </div>
          {dancer && (
            <Button
              id="remove"
              symbol="trash-2"
              className="rows danger"
              disabled={data.dancers.length === 1}
              onClick={() => edit((d) => removeDancer(d, i))}
            >
              {tr("Remove from routine")}
            </Button>
          )}
        </Modal>
      );
    }
  }
}
