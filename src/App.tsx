import { historyShortcut, ownsShortcut } from "./shortcuts";
import { Modal, close } from "./Modal";
import { tr, quantity } from "./i18n";
import {
  Activity,
  useState,
  useEffect,
  useRef,
  useMemo,
  type CSSProperties,
} from "react";
import {
  get,
  set,
  useEditor,
  historyStep,
  edit,
  select,
  open,
  start,
  clock,
  clamp,
} from "./editor";
import { Button, Icon, Mini, meters } from "./shared";
import { inspectMove, stageSettings, metric } from "./formations";
import { facingLabels, useSelection } from "./SelectionTools";
import { staysOff } from "./selection";
import { MarkerBadges, WingDock } from "./WingDock";
import { stagePoints } from "./wings";
import { GhostLayer, GhostLegend } from "./GhostPositions";
import { ViewMenu } from "./ViewMenu";
import { ToolMenu } from "./ToolMenu";
import { stageSize } from "./StageFields";
import { ghostFrames, type GhostMode } from "./ghosts";
import { PathLayer, usePathTools } from "./PathTools";
import { pathPoint } from "./paths";
import { moveProgress } from "./timing";
import { RehearsalView } from "./RehearsalView";
import { Transport, togglePlay, usePlayback } from "./Transport";
import { Dialogs } from "./Dialogs";
import { GettingStarted } from "./GettingStarted";
import { rehearsalStarted } from "./guide";
import { DeleteButton, DeletedNotice, deleteFormation } from "./DeleteTools";
import { SplitButton } from "./SplitTools";
import { RangeButton, RangeDialog } from "./RangeTools";
import { ObstacleLayer } from "./ObstacleLayer";
import { ObstacleButton, ObstacleDialog } from "./ObstacleEditor";
import { BackgroundButton, BackgroundDialog } from "./BackgroundEditor";
import { PlanDialog, PlansButton } from "./PlanDialog";
import { BackdropImage, gridStep, StageGrid } from "./StageBackdrop";
import "./toolbar.css";
import "./compact.css";

type Opener = { onRehearse: (from: HTMLButtonElement) => void };
type PlansOpener = { onPlans: (from: HTMLButtonElement) => void };
type RangeOpener = { onRange: (from: HTMLButtonElement) => void };
type ObstacleOpener = { onObstacles: (from: HTMLButtonElement) => void };
type BackgroundOpener = { onBackground: (from: HTMLButtonElement) => void };
function RehearseButton({ onRehearse, ...props }: Opener & { id: string }) {
  return (
    <Button
      {...props}
      className="rehearseOpen"
      title={tr("Rehearse without editing")}
      aria-label={tr("Rehearse")}
      symbol="monitor-play"
      onClick={(e) => onRehearse(e.currentTarget)}
    >
      <span>{tr("Rehearse")}</span>
    </Button>
  );
}
function Header({ onRehearse, onPlans }: Opener & PlansOpener) {
  const title = useEditor((s) => s.data.title),
    status = useEditor((s) => s.status),
    undo = useEditor((s) => s.past.length),
    redo = useEditor((s) => s.future.length);
  return (
    <header>
      <div className="brand">
        <svg
          width="35"
          height="35"
          viewBox="0 0 36 36"
          fill="none"
          stroke="#7050eb"
          strokeWidth="6"
          strokeLinecap="round"
        >
          <path d="M4 13L15 6M5 26L30 10M20 30L31 23" />
        </svg>
        <strong>Tanzraum</strong>
      </div>
      <Button
        title={tr("Projects, versions and settings")}
        id="project"
        onClick={() => open("project")}
      >
        <span>{title}</span>
        <Icon name="chevron-down" />
      </Button>
      <span
        id="saved"
        role="status"
        className={status === "Export to save" ? "failed" : ""}
      >
        {status === "Saved locally" && <Icon name="check" />}
        {tr(status)}
      </span>
      <div className="space" />
      <PlansButton id="plans" onOpen={onPlans} />
      <RehearseButton id="rehearse" onRehearse={onRehearse} />
      <Button
        id="undo"
        title={tr("Undo")}
        symbol="undo-2"
        disabled={!undo}
        onClick={() => historyStep()}
      />
      <Button
        id="redo"
        title={tr("Redo")}
        symbol="redo-2"
        disabled={!redo}
        onClick={() => historyStep(true)}
      />
      <Button
        className="primary"
        id="export"
        title={tr("Export or share project")}
        symbol="download"
        onClick={() => open("export")}
      >
        <span>Export</span>
      </Button>
    </header>
  );
}
function duplicateFormation() {
  edit((d, i) => {
    const copy = structuredClone(d.forms[i]);
    copy.name += " " + tr("copy");
    d.forms.splice(i + 1, 0, copy);
  }, get().index + 1);
}

/** The stage's size, objects and picture. Below the stage and in its menu. */
function StageTools({
  suffix = "",
  close,
  onObstacles,
  onBackground,
}: ObstacleOpener &
  BackgroundOpener & { suffix?: string; close: () => void }) {
  const size = useEditor((s) => stageSize(stageSettings(s.data)));
  // These dialogs return the focus to the menu's button.
  const show = (open: (from: HTMLButtonElement) => void) => () => {
    close();
    open(document.activeElement as HTMLButtonElement);
  };
  return (
    <>
      <Button
        id={"dimensions" + suffix}
        title={tr("Edit stage dimensions")}
        symbol="settings-2"
        onClick={show(() => open("dimensions"))}
      >
        <span>{tr("Stage dimensions")}</span>
        <em>{size}</em>
      </Button>
      <ObstacleButton id={"obstacles" + suffix} onOpen={show(onObstacles)} />
      <BackgroundButton
        id={"stageBackground" + suffix}
        onOpen={show(onBackground)}
      />
    </>
  );
}
function CheckButton({
  id,
  count,
  onOpen,
}: {
  id: string;
  count: number;
  onOpen: () => void;
}) {
  const text = count ? quantity(count, "warning") : tr("Check routine");
  return (
    <Button
      id={id}
      title={tr("Check choreography")}
      aria-label={text}
      symbol={count ? "triangle-alert" : "circle-check"}
      className={"quality" + (count ? " warn" : "")}
      onClick={onOpen}
    >
      <span>{text}</span>
      {count > 0 && <b aria-hidden>{count}</b>}
    </Button>
  );
}

/** What the header, formation list and row below the stage offer, for where
    they are hidden. */
function StageMenu({
  warnings,
  onRehearse,
  onPlans,
  onRange,
  onObstacles,
  onBackground,
}: Opener &
  PlansOpener &
  RangeOpener &
  ObstacleOpener &
  BackgroundOpener & { warnings: number }) {
  const undo = useEditor((s) => s.past.length),
    redo = useEditor((s) => s.future.length),
    menu = useRef<HTMLDivElement>(null),
    opener = useRef<HTMLButtonElement>(null);
  // Put the menu away before a dialog takes over.
  const close = () => {
    menu.current?.hidePopover();
    opener.current?.focus();
  };
  const show = (panel: "project" | "add" | "export" | "quality") => {
    close();
    open(panel);
  };
  const lead = (to: (from: HTMLButtonElement) => void) => () => {
    close();
    to(opener.current!);
  };
  return (
    <>
      <Button
        id="stageMenuOpen"
        ref={opener}
        title={tr("Projects, undo, add and export")}
        aria-label={tr("More")}
        symbol="ellipsis"
        popoverTarget="stageMenu"
      >
        <span>{tr("More")}</span>
      </Button>
      <div
        id="stageMenu"
        ref={menu}
        popover="auto"
        role="group"
        aria-label={tr("Project tools")}
      >
        <Button
          id="projectShort"
          symbol="folder-open"
          onClick={() => show("project")}
        >
          {tr("Projects")}
        </Button>
        <PlansButton id="plansShort" onOpen={lead(onPlans)} />
        {/* Above the stage instead where it fits. */}
        <RehearseButton id="rehearseMenu" onRehearse={lead(onRehearse)} />
        <Button id="addShort" symbol="plus" onClick={() => show("add")}>
          {tr("Add formation")}
        </Button>
        <Button
          id="duplicateShort"
          symbol="copy"
          onClick={() => {
            menu.current?.hidePopover();
            duplicateFormation();
          }}
        >
          {tr("Duplicate formation")}
        </Button>
        <SplitButton
          id="splitShort"
          onSplit={() => menu.current?.hidePopover()}
        />
        <RangeButton id="rangeShort" onOpen={lead(onRange)} />
        {/* These leave the menu open to step several times. */}
        <Button
          id="undoShort"
          symbol="undo-2"
          disabled={!undo}
          onClick={() => historyStep()}
        >
          {tr("Undo")}
        </Button>
        <Button
          id="redoShort"
          symbol="redo-2"
          disabled={!redo}
          onClick={() => historyStep(true)}
        >
          {tr("Redo")}
        </Button>
        <Button
          id="exportShort"
          symbol="download"
          onClick={() => show("export")}
        >
          Export
        </Button>
        {/* A phone held sideways keeps the row below the stage. */}
        <div className="stageShort">
          <StageTools
            suffix="Short"
            {...{ close, onObstacles, onBackground }}
          />
          <CheckButton
            id="qualityShort"
            count={warnings}
            onOpen={() => show("quality")}
          />
        </div>
        <DeleteButton
          id="removeShort"
          onDelete={() => menu.current?.hidePopover()}
        />
      </div>
    </>
  );
}
function Sidebar({ onRange }: RangeOpener) {
  const data = useEditor((s) => s.data),
    index = useEditor((s) => s.index);
  const selected = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const deleting = useRef(false);
  const actions = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const media = matchMedia("(max-width: 760px) and (min-height: 511px)");
    const update = () => setCompact(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  const dismiss = () => {
    if (!compact) return;
    actions.current?.hidePopover();
    trigger.current?.focus();
  };
  useEffect(() => {
    selected.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [index, data]);
  useEffect(() => {
    // Focus follows the arrow keys, so that Delete means the marked card.
    // Deleting the last card leaves the focus nowhere.
    const { activeElement } = document;
    if (
      (!get().playing && list.current?.contains(activeElement)) ||
      (deleting.current && activeElement === document.body)
    )
      selected.current?.focus({ preventScroll: true });
    deleting.current = false;
  }, [index, data.forms.length]);
  useEffect(() => {
    // A hidden list can't scroll, so catch up when it comes back.
    let shown = true;
    const observer = new ResizeObserver(([entry]) => {
      const visible = entry.contentRect.height > 0;
      if (visible && !shown)
        selected.current?.scrollIntoView({
          block: "nearest",
          inline: "nearest",
        });
      shown = visible;
    });
    observer.observe(list.current!);
    return () => observer.disconnect();
  }, []);
  return (
    <aside>
      <div className="heading">
        {tr("Formations") + " "}
        <small id="count">{data.forms.length}</small>
        <div className="space" />
        <Button
          id="add"
          title={tr("Add formation")}
          symbol="plus"
          onClick={() => open("add")}
        />
      </div>
      <div id="list" ref={list}>
        {data.forms.map((f, i) => (
          <Button
            key={i}
            className={"card" + (i === index ? " selected" : "")}
            data-index={i}
            onClick={() => select(i)}
            aria-keyshortcuts={i === index ? "Delete" : undefined}
            onKeyDown={(e) => {
              if (e.key !== "Delete" && e.key !== "Backspace") return;
              if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
              // Playback can move on from the focused card.
              if (e.repeat || i !== index) return;
              e.preventDefault();
              deleting.current = data.forms.length > 1;
              deleteFormation();
            }}
            ref={i === index ? selected : null}
          >
            <Mini data={data} points={f.points} wings={f.wings} />
            <span>
              <b>{f.name}</b>
              <em>
                {clock(start(i, data))} · {Number(f.duration.toFixed(2))}s
              </em>
            </span>
          </Button>
        ))}
        {/* A single formation goes nowhere, so say what comes next. */}
        {data.forms.length === 1 && (
          <Button
            id="nextCard"
            className="card"
            symbol="plus"
            onClick={() => open("add")}
          >
            <span>
              <b>{tr("Next formation")}</b>
              <em>{tr("Where do you go from here?")}</em>
            </span>
          </Button>
        )}
      </div>
      {compact && (
        <Button
          id="formationActions"
          ref={trigger}
          title={tr("Formation actions")}
          aria-label={tr("Formation actions")}
          symbol="ellipsis"
          popoverTarget="formationMenu"
        />
      )}
      <div
        className="addbox"
        id="formationMenu"
        ref={actions}
        role="group"
        aria-label={tr("Formation actions")}
        popover={compact ? "auto" : undefined}
      >
        <Button
          id="duplicate"
          symbol="copy"
          onClick={() => {
            dismiss();
            duplicateFormation();
          }}
        >
          {tr("Duplicate formation")}
        </Button>
        <SplitButton onSplit={dismiss} />
        <RangeButton
          id="range"
          onOpen={(from) => {
            dismiss();
            onRange(trigger.current ?? from);
          }}
        />
        <DeleteButton id="removeFormation" onDelete={dismiss} />
      </div>
    </aside>
  );
}
function Stage({
  onRehearse,
  onPlans,
  onRange,
  onObstacles,
  onBackground,
}: Opener & PlansOpener & RangeOpener & ObstacleOpener & BackgroundOpener) {
  const data = useEditor((s) => s.data),
    index = useEditor((s) => s.index),
    paths = useEditor((s) => s.paths),
    highlight = useEditor((s) => s.highlight);
  const [plain, grid] = useState(false),
    [snap, snapping] = useState(false),
    [expanded, expand] = useState(false);
  const stage = stageSettings(data),
    { width, depth } = stage,
    step = gridStep(stage);
  const f = data.forms[index],
    next = data.forms[index + 1],
    travelStart = start(index, data) + f.duration - f.travel;
  const progress = useEditor((s) =>
    next && f.travel ? clamp((s.time - travelStart) / f.travel, 0, 1) : 0,
  );
  const warnings = useMemo(
    () =>
      data.forms.map((form, i) => {
        const next = data.forms[i + 1];
        return inspectMove(
          stagePoints(form),
          next && stagePoints(next),
          form.travel,
          stageSettings(data),
          form.controls,
          form.timings,
          data.obstacles,
        ).issues;
      }),
    [data],
  );
  const count = warnings.reduce((sum, w) => sum + w.length, 0);
  const playing = useEditor((s) => s.playing),
    [ghostMode, ghost] = useState<GhostMode>("off");
  const ghosts = useMemo(
    () => ghostFrames(data.forms, index, playing ? "off" : ghostMode),
    [data.forms, index, playing, ghostMode],
  );
  const choosing = useEditor((s) => s.panel === "transition");
  const [moving, setMoving] = useState<number | null>(null);
  const selection = useSelection(
    f,
    stage,
    snap ? step : 0,
    (i) => pathing.enter(i),
    progress > 0
      ? (marker) => {
          setMoving(marker);
          open("transition");
        }
      : undefined,
  );
  const points = stagePoints({ ...f, points: selection.preview }),
    targets = next && stagePoints(next);
  // Once a routine uses the wings, keep their docks so the stage stays put
  // from one formation to the next.
  const docks = data.forms.some((form) => form.wings?.some(Boolean));
  const pathing = usePathTools({
    form: f,
    next,
    points,
    dancers: data.dancers,
    stage,
    progress,
    blocked: selection.active,
  });
  const traveled = (i: number) => moveProgress(progress, pathing.timings?.[i]);
  const dock = (side: "left" | "right") => (
    <WingDock
      side={side}
      form={f}
      next={next}
      dancers={data.dancers}
      entered={(i) => traveled(i) > 0}
      chosen={
        pathing.active
          ? [pathing.who]
          : selection.active
            ? selection.visible
            : undefined
      }
      disabled={selection.transforming}
      onPick={(ids) =>
        pathing.active ? pathing.pick(ids[0]) : selection.pickWaiting(ids)
      }
      onPickAll={pathing.active ? undefined : selection.pickWaiting}
    />
  );
  const [dx, dy] = metric(selection.point ?? [0, 0], stage);
  return (
    <>
      <section>
        <div className="tools">
          <output id="positionReadout" hidden={!selection.point}>
            {meters(dx)}
            {" " + tr("from left ·") + " "}
            {meters(depth - dy)}
            {" " + tr("from front")}
          </output>
          {selection.toolbar ?? pathing.toolbar ?? (
            <>
              {" "}
              <Button
                id="edit"
                title={tr("Edit formation timing and notes")}
                onClick={() => open("edit")}
              >
                <span>{f.name}</span>
                <Icon name="pencil" />
              </Button>
              <div className="space" />
              <Button
                id="selectDancers"
                title={tr("Select dancers")}
                aria-label={tr("Select dancers")}
                symbol="square-dashed-mouse-pointer"
                onClick={selection.enter}
              >
                <span>{tr("Select")}</span>
              </Button>
              <Button
                id="suggest"
                title={tr("Suggest next formation or use a preset")}
                aria-label={tr("Suggest")}
                symbol="sparkles"
                onClick={() => open("suggest")}
              >
                <span>{tr("Suggest")}</span>
              </Button>
              <Button
                id="cast"
                aria-label={quantity(data.dancers.length, "dancer")}
                symbol="users-round"
                onClick={() => open("cast")}
              >
                <span>
                  {data.dancers.length}
                  {" " + tr("Dancers")}
                </span>
              </Button>
              <Button
                id="paths"
                title={tr("Curve paths and set when each dancer moves")}
                aria-label={tr("Paths and timing")}
                symbol="route"
                onClick={() => pathing.enter()}
              >
                <span>{tr("Paths & timing")}</span>
              </Button>
              <div className="line" />
              <ViewMenu
                step={step}
                grid={!plain}
                onGrid={(shown) => {
                  grid(!shown);
                  if (!shown) snapping(false);
                }}
                snap={snap}
                onSnap={(on) => {
                  if (on) grid(false);
                  snapping(on);
                }}
                ghosts={ghostMode}
                onGhosts={ghost}
              />
              <Button
                id="focusMode"
                className={expanded ? "active" : ""}
                title={tr("Expand stage")}
                aria-label={tr("Expand stage")}
                aria-pressed={expanded}
                symbol={expanded ? "minimize" : "maximize"}
                onClick={() =>
                  expand(document.body.classList.toggle("expanded"))
                }
              />
              {/* Only shown where the header isn't. */}
              <RehearseButton id="rehearseShort" onRehearse={onRehearse} />
              <StageMenu
                warnings={count}
                {...{
                  onRehearse,
                  onPlans,
                  onRange,
                  onObstacles,
                  onBackground,
                }}
              />
            </>
          )}{" "}
        </div>
        <div className={"stageRow" + (docks ? " winged" : "")}>
          {docks && dock("left")}
          <div id="stageArea">
            <GhostLegend frames={ghosts} />
            <div
              id="stage"
              style={{ "--ratio": width / depth } as CSSProperties}
            >
              <BackdropImage background={data.background} />
              {!plain && <StageGrid stage={stage} />}
              <div className="label back">{tr("Backstage")}</div>
              {selection.outside && (
                <div className="outsideStage" role="alert">
                  {tr("Outside stage · Adjust size or angle")}
                </div>
              )}
              <div
                id="floor"
                inert={selection.transforming}
                className={
                  selection.active
                    ? "selecting"
                    : pathing.active
                      ? "pathing"
                      : ""
                }
                {...(pathing.active ? {} : selection.events)}
              >
                <ObstacleLayer obstacles={data.obstacles} />
                <svg
                  id="routes"
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                >
                  {paths && targets && (
                    <PathLayer
                      points={points}
                      next={targets}
                      hidden={(i) => staysOff(f, next, i)}
                      controls={pathing.controls}
                      dancers={data.dancers}
                      chosen={pathing.active ? pathing.who : undefined}
                    />
                  )}
                </svg>
                <GhostLayer frames={ghosts} dancers={data.dancers} />
                {selection.box}
                <div id="people">
                  {data.dancers.map((d, i) => {
                    const t = traveled(i);
                    // Waiting dancers appear in a dock until they move on.
                    if (f.wings?.[i] && (!t || staysOff(f, next, i)))
                      return null;
                    // An early exit ends in the wing.
                    if (t === 1 && next?.wings?.[i]) return null;
                    const from = points[i],
                      [x, y] = pathPoint(
                        from,
                        targets?.[i] ?? from,
                        pathing.controls?.[i],
                        t,
                      ),
                      facing = f.facing?.[i];
                    return (
                      <Button
                        key={i}
                        className={
                          "person" + (highlight.includes(i) ? " flash" : "")
                        }
                        aria-pressed={
                          selection.active
                            ? selection.visible.includes(i)
                            : pathing.active
                              ? pathing.who === i
                              : undefined
                        }
                        aria-label={
                          d.name +
                          (f.locked?.[i] ? tr(", position locked") : "") +
                          (facing == null
                            ? ""
                            : tr(", facing") + " " + facingLabels[facing])
                        }
                        data-index={i}
                        style={{
                          backgroundColor: d.color,
                          left: x + "%",
                          top: y + "%",
                        }}
                        aria-describedby={
                          pathing.active ? undefined : "positionHint"
                        }
                        onKeyDown={(e) => {
                          if (!pathing.active) selection.nudge(e, i);
                        }}
                        onClick={(e) => {
                          if (pathing.active) pathing.pick(i);
                          else if (e.detail === 0) selection.keyboard(i);
                        }}
                      >
                        <MarkerBadges form={f} i={i} />
                        {d.name[0]}
                        <span>{d.name}</span>
                      </Button>
                    );
                  })}
                </div>
                {pathing.handles}
              </div>
              <div className="label front">{tr("Audience")}</div>
            </div>
          </div>
          {docks && dock("right")}
        </div>
        <div className="stageInfo">
          <ToolMenu
            id="stageTools"
            symbol="proportions"
            label={tr("Stage")}
            badge={stageSize(stage)}
          >
            {(close) => (
              <StageTools {...{ close, onObstacles, onBackground }} />
            )}
          </ToolMenu>
          <Button id="notes" symbol="sticky-note" onClick={() => open("edit")}>
            <span>{f.note || tr("Add a rehearsal note")}</span>
          </Button>
          <CheckButton
            id="quality"
            count={count}
            onOpen={() => open("quality")}
          />
        </div>
        <DeletedNotice />
      </section>
      <span className="stageAnnouncement" id="positionHint">
        {snap
          ? tr("Use arrow keys to move by one grid line.")
          : tr("Use arrow keys to move. Hold Shift for fine adjustments.")}
      </span>
      <span className="stageAnnouncement" role="status">
        {selection.announcement}
      </span>
      {choosing && next && (
        <Modal title={tr("Dancers are moving")} label={tr("Cancel")}>
          <p>
            {tr(
              "Choose a formation to change positions, or adjust the path between them.",
            )}
          </p>
          <Button
            onClick={() => {
              close();
              select(index);
            }}
          >
            {tr("Edit {0}", f.name)}
          </Button>
          <Button
            onClick={() => {
              close();
              select(index + 1);
            }}
          >
            {tr("Edit {0}", next.name)}
          </Button>
          <Button
            onClick={() => {
              close();
              pathing.enter(moving ?? undefined);
            }}
          >
            {tr("Paths and timing")}
          </Button>
        </Modal>
      )}
      <Dialogs findings={warnings} />
    </>
  );
}
export function App() {
  const busy = useEditor((s) => s.busy),
    [rehearsing, rehearse] = useState(false),
    [ranging, range] = useState(false),
    [placing, placeObstacles] = useState(false),
    [picturing, editBackground] = useState(false),
    [planning, plan] = useState(false),
    opener = useRef<HTMLButtonElement>(null),
    rangeOpener = useRef<HTMLButtonElement>(null),
    obstacleOpener = useRef<HTMLButtonElement>(null),
    backgroundOpener = useRef<HTMLButtonElement>(null),
    planOpener = useRef<HTMLButtonElement>(null);
  usePlayback();
  useEffect(() => {
    if (rehearsing || !opener.current) return;
    // The checklist moves on during the rehearsal it opened.
    (opener.current.isConnected
      ? opener.current
      : document.getElementById("guideNext")
    )?.focus();
  }, [rehearsing]);
  useEffect(() => {
    if (rehearsing || ranging || placing || picturing || planning) return;
    function keys(e: KeyboardEvent) {
      const { busy, panel, index } = get();
      if (busy || panel !== null || ownsShortcut(e)) return;
      const history = historyShortcut(e);
      if (history) {
        e.preventDefault();
        historyStep(history === "redo");
        return;
      }
      if (e.metaKey || e.ctrlKey) return;
      if (e.code === "Space") {
        e.preventDefault();
        if (!e.repeat) togglePlay();
      }
      if (e.key === "ArrowRight") select(index + 1);
      if (e.key === "ArrowLeft") select(index - 1);
    }
    document.addEventListener("keydown", keys);
    return () => document.removeEventListener("keydown", keys);
  }, [rehearsing, ranging, placing, picturing, planning]);
  useEffect(() => {
    document.body.inert = busy;
  }, [busy]);
  const onRehearse = (from: HTMLButtonElement) => {
    opener.current = from;
    rehearsalStarted();
    rehearse(true);
  };
  const onRange = (from: HTMLButtonElement) => {
    rangeOpener.current = from;
    range(true);
  };
  const onObstacles = (from: HTMLButtonElement) => {
    obstacleOpener.current = from;
    placeObstacles(true);
  };
  const onBackground = (from: HTMLButtonElement) => {
    backgroundOpener.current = from;
    editBackground(true);
  };
  const onPlans = (from: HTMLButtonElement) => {
    planOpener.current = from;
    plan(true);
  };
  return (
    <>
      {/* Hiding keeps the editor's view as it was but stops its shortcuts. */}
      <Activity mode={rehearsing ? "hidden" : "visible"}>
        <Header onRehearse={onRehearse} onPlans={onPlans} />
        <GettingStarted onRehearse={onRehearse} />
        <main>
          <Sidebar onRange={onRange} />
          <Stage
            onRehearse={onRehearse}
            onPlans={onPlans}
            onRange={onRange}
            onObstacles={onObstacles}
            onBackground={onBackground}
          />
        </main>
        <Transport />
        {/* Outside the list, which hides when a phone turns sideways. */}
        {ranging && (
          <RangeDialog opener={rangeOpener} onClose={() => range(false)} />
        )}
        {placing && (
          <ObstacleDialog
            opener={obstacleOpener}
            onClose={() => placeObstacles(false)}
          />
        )}
        {picturing && (
          <BackgroundDialog
            opener={backgroundOpener}
            onClose={() => editBackground(false)}
          />
        )}
        {planning && (
          <PlanDialog opener={planOpener} onClose={() => plan(false)} />
        )}
      </Activity>
      {rehearsing && <RehearsalView onExit={() => rehearse(false)} />}
    </>
  );
}
