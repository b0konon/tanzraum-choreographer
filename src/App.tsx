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
  type RefObject,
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
import type { Routine } from "./model";
import { inkOn } from "./contrast";
import { Button, Icon, Mini, meters } from "./shared";
import { inspectMove, stageSettings, metric } from "./formations";
import { facingLabels, useSelection } from "./SelectionTools";
import { staysOff } from "./selection";
import { MarkerBadges, WingDock } from "./WingDock";
import { stagePoints } from "./wings";
import { nearestDancer } from "./pointers";
import { useMarkers } from "./useMarkers";
import { GhostLayer, GhostLegend } from "./GhostPositions";
import { ViewMenu } from "./ViewMenu";
import { ToolMenu } from "./ToolMenu";
import { stageSize } from "./StageFields";
import { ghostFrames, type GhostMode } from "./ghosts";
import { PathLayer, usePathTools } from "./PathTools";
import { pathPoint } from "./paths";
import { moveProgress } from "./timing";
import { brief } from "./timeline";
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
import { showList, toggleExpanded, useBeside, useLayout } from "./layout";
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
      title={tr("Rehearse without editing")}
      aria-label={tr("Rehearse")}
      symbol="monitor-play"
      onClick={(e) => onRehearse(e.currentTarget)}
    >
      <span>{tr("Rehearse")}</span>
    </Button>
  );
}
function duplicateFormation() {
  edit((d, i) => {
    const copy = structuredClone(d.forms[i]);
    copy.name += " " + tr("copy");
    d.forms.splice(i + 1, 0, copy);
  }, get().index + 1);
}

const found = new WeakMap<
  Routine,
  ReturnType<typeof inspectMove>["issues"][]
>();
/** What to look at in the routine, for each formation. */
const useFindings = () =>
  useEditor(({ data }) => {
    let findings = found.get(data);
    if (!findings) {
      findings = data.forms.map((form, i) => {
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
      });
      found.set(data, findings);
    }
    return findings;
  });
function CheckButton({
  id,
  onClick = () => open("quality"),
}: {
  id: string;
  onClick?: () => void;
}) {
  const count = useFindings().reduce((sum, issues) => sum + issues.length, 0),
    text = count ? quantity(count, "warning") : tr("Check routine");
  return (
    <Button
      id={id}
      title={tr("Check choreography")}
      aria-label={text}
      symbol={count ? "triangle-alert" : "circle-check"}
      className={"quality" + (count ? " warn" : "")}
      onClick={onClick}
    >
      <span>{text}</span>
      {count > 0 && <b aria-hidden>{count}</b>}
    </Button>
  );
}
function FullScreenButton({ id, leave }: { id: string; leave?: () => void }) {
  const expanded = useLayout((s) => s.expanded);
  return (
    <Button
      id={id}
      symbol={expanded ? "minimize" : "maximize"}
      onClick={() => {
        leave?.();
        toggleExpanded();
      }}
    >
      <span>{expanded ? tr("Exit full screen") : tr("Full screen")}</span>
    </Button>
  );
}

/** Below the title, in the formation list and, if neither shows, in a menu. */
function FormationActions({
  suffix = "",
  leave,
  onDone,
  onRange,
}: RangeOpener & {
  suffix?: string;
  /** After changing the formation, which the menu hides. */
  onDone?: () => void;
  /** Puts away what covers the stage and tells who opened it. */
  leave?: () => HTMLButtonElement | null;
}) {
  return (
    <>
      <Button
        id={"duplicate" + suffix}
        title={tr("Duplicate formation")}
        symbol="copy"
        onClick={() => {
          duplicateFormation();
          onDone?.();
        }}
      >
        <span className="brief">{tr("Duplicate")}</span>
        <span className="whole">{tr("Duplicate formation")}</span>
      </Button>
      <SplitButton id={"split" + suffix} onSplit={onDone} />
      <RangeButton
        id={"range" + suffix}
        onOpen={(from) => onRange(leave?.() ?? from)}
      />
      <DeleteButton id={"removeFormation" + suffix} onDelete={leave} />
    </>
  );
}

/** What has no button of its own, or none on this screen. */
function MoreMenu({
  onRehearse,
  onPlans,
  onRange,
}: Opener & PlansOpener & RangeOpener) {
  const status = useEditor((s) => s.status),
    failed = status === "Export to save";
  return (
    <ToolMenu id="more" symbol="ellipsis" label={tr("More")}>
      {(close) => {
        // Closing gives the focus back to the menu's button.
        const leave = () => {
            close();
            return document.activeElement as HTMLButtonElement;
          },
          show = (panel: "project" | "add" | "export" | "quality") => () => {
            close();
            open(panel);
          };
        return (
          <>
            <Button
              id="projectShort"
              symbol="folder-open"
              onClick={show("project")}
            >
              {tr("Projects")}
            </Button>
            <Button
              id="listShort"
              symbol="list-ordered"
              onClick={() => {
                close();
                document.getElementById("formationList")?.showPopover();
              }}
            >
              {tr("Formations")}
            </Button>
            <Button id="addShort" symbol="plus" onClick={show("add")}>
              {tr("Add formation")}
            </Button>
            <FormationActions
              suffix="Short"
              onDone={close}
              {...{ leave, onRange }}
            />
            <PlansButton id="plans" onOpen={() => onPlans(leave())} />
            <RehearseButton
              id="rehearseShort"
              onRehearse={() => onRehearse(leave())}
            />
            <FullScreenButton id="focusShort" leave={close} />
            <CheckButton id="qualityShort" onClick={show("quality")} />
            <Button id="exportShort" symbol="download" onClick={show("export")}>
              Export
            </Button>
            <p className={"saveState" + (failed ? " failed" : "")}>
              {status === "Saved locally" && <Icon name="check" />}
              {tr(status)}
            </p>
          </>
        );
      }}
    </ToolMenu>
  );
}
function Header(props: Opener & PlansOpener & RangeOpener) {
  const title = useEditor((s) => s.data.title),
    status = useEditor((s) => s.status),
    failed = status === "Export to save",
    undo = useEditor((s) => s.past.length),
    redo = useEditor((s) => s.future.length),
    { list, overlay } = useLayout(),
    beside = useBeside(),
    listed = beside ? list : overlay;
  return (
    <header>
      <div className="project">
        <Button
          title={tr("Projects, versions and settings")}
          id="project"
          className="bar"
          onClick={() => open("project")}
        >
          <Icon name="chevron-left" />
          <span>
            {title}
            {failed && <em>{tr(status)}</em>}
          </span>
          <Icon name="chevron-down" />
        </Button>
        <span id="saved" className="stageAnnouncement" role="status">
          {tr(status)}
        </span>
        <Button
          id="formations"
          className={"bar" + (listed ? " on" : "")}
          title={tr("Formations")}
          aria-expanded={listed}
          aria-controls="formationList"
          symbol="list-ordered"
          {...(beside
            ? { onClick: () => showList(!list) }
            : { popoverTarget: "formationList" })}
        />
      </div>
      <div className="bar history">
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
      </div>
      <div className="bar">
        <RehearseButton id="rehearse" onRehearse={props.onRehearse} />
        <MoreMenu {...props} />
      </div>
      <Button
        className="primary bar"
        id="export"
        title={tr("Export or share project")}
        symbol="download"
        onClick={() => open("export")}
      />
    </header>
  );
}

/** The stage's size, objects and picture. */
function StageMenu({
  onObstacles,
  onBackground,
}: ObstacleOpener & BackgroundOpener) {
  const size = useEditor((s) => stageSize(stageSettings(s.data)));
  return (
    <ToolMenu
      id="stageTools"
      symbol="proportions"
      label={tr("Stage")}
      status={size}
    >
      {(close) => {
        // These dialogs return the focus to the menu's button.
        const show = (open: (from: HTMLButtonElement) => void) => () => {
          close();
          open(document.activeElement as HTMLButtonElement);
        };
        return (
          <>
            <Button
              id="dimensions"
              title={tr("Edit stage dimensions")}
              symbol="settings-2"
              onClick={show(() => open("dimensions"))}
            >
              <span>{tr("Stage dimensions")}</span>
              <em>{size}</em>
            </Button>
            <ObstacleButton onOpen={show(onObstacles)} />
            <BackgroundButton
              id="stageBackground"
              onOpen={show(onBackground)}
            />
          </>
        );
      }}
    </ToolMenu>
  );
}

/** Its button can be in the menu instead, or gone in full screen. */
const listOpener = () =>
  ["formations", "more"]
    .map((id) => document.getElementById(id) as HTMLButtonElement | null)
    .find((button) => button?.getClientRects().length) ?? null;
function useOverlay(panel: RefObject<HTMLElement | null>, beside: boolean) {
  useEffect(() => {
    const box = panel.current!;
    if (beside) return;
    // Browsers only count taps, so a drag on the timeline would leave it open.
    const leave = (e: PointerEvent) => {
      const target = e.target as Element;
      if (!box.contains(target) && !target.closest("#formations"))
        box.hidePopover();
    };
    const place = () => {
      const opener = listOpener()?.getBoundingClientRect();
      if (opener) box.style.setProperty("--below", opener.bottom + 12 + "px");
    };
    const toggle = (e: Event) => {
      const overlay = (e as ToggleEvent).newState === "open";
      useLayout.setState({ overlay });
      if (overlay) addEventListener("pointerdown", leave, true);
      else removeEventListener("pointerdown", leave, true);
    };
    box.addEventListener("beforetoggle", place);
    box.addEventListener("toggle", toggle);
    return () => {
      box.removeEventListener("beforetoggle", place);
      box.removeEventListener("toggle", toggle);
      removeEventListener("pointerdown", leave, true);
      useLayout.setState({ overlay: false });
    };
  }, [beside]);
}
function FormationList({ onRange }: RangeOpener) {
  const data = useEditor((s) => s.data),
    index = useEditor((s) => s.index),
    shown = useLayout((s) => s.list),
    beside = useBeside();
  const panel = useRef<HTMLElement>(null);
  const selected = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const deleting = useRef(false);
  useOverlay(panel, beside);
  /** A dialog or notice can't be seen below the list. */
  const leave = () => {
    if (beside) return null;
    panel.current?.hidePopover();
    const opener = listOpener();
    opener?.focus();
    return opener;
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
    // A closed list can't scroll, so catch up when it opens.
    let open = false;
    const observer = new ResizeObserver(([entry]) => {
      const visible = entry.contentRect.height > 0;
      if (visible && !open)
        selected.current?.scrollIntoView({ block: "center" });
      open = visible;
    });
    observer.observe(list.current!);
    return () => observer.disconnect();
  }, []);
  return (
    <aside
      id="formationList"
      ref={panel}
      aria-label={tr("Formations")}
      popover={beside ? undefined : "auto"}
      hidden={beside && !shown}
    >
      <div className="heading">
        <span>
          {tr("Formations")} <small id="count">{data.forms.length}</small>
        </span>
        <Button
          id="add"
          title={tr("Add formation")}
          symbol="plus"
          onClick={() => {
            leave();
            open("add");
          }}
        />
        <Button
          id="closeList"
          title={tr("Close")}
          symbol="x"
          onClick={() => {
            if (leave()) return;
            showList(false);
            document.getElementById("formations")?.focus();
          }}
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
            <Mini data={data} points={f.points} wings={f.wings} tile />
            <span>
              <b>{f.name}</b>
              <em>
                {brief(clock(start(i, data)))} · {Number(f.duration.toFixed(2))}{" "}
                s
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
            onClick={() => {
              leave();
              open("add");
            }}
          >
            <span>
              <b>{tr("Next formation")}</b>
              <em>{tr("Where do you go from here?")}</em>
            </span>
          </Button>
        )}
      </div>
      <div
        className="listActions"
        role="group"
        aria-label={tr("Formation actions")}
      >
        <FormationActions suffix="List" {...{ leave, onRange }} />
      </div>
    </aside>
  );
}
/** Once a routine uses the wings, their docks stay, so that the stage doesn't
    move from one formation to the next. */
const hasWings = ({ forms }: Routine) =>
  forms.some((form) => form.wings?.some(Boolean));
function Stage({
  onRehearse,
  onRange,
  ...stageOpeners
}: Opener & RangeOpener & ObstacleOpener & BackgroundOpener) {
  const data = useEditor((s) => s.data),
    index = useEditor((s) => s.index),
    paths = useEditor((s) => s.paths),
    highlight = useEditor((s) => s.highlight);
  const [plain, grid] = useState(false),
    [snap, snapping] = useState(false);
  const stage = stageSettings(data),
    { depth } = stage,
    step = gridStep(stage);
  const f = data.forms[index],
    next = data.forms[index + 1],
    travelStart = start(index, data) + f.duration - f.travel;
  const progress = useEditor((s) =>
    next && f.travel ? clamp((s.time - travelStart) / f.travel, 0, 1) : 0,
  );
  const warnings = useFindings();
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
  const docks = hasWings(data);
  const pathing = usePathTools({
    form: f,
    next,
    points,
    dancers: data.dancers,
    stage,
    progress,
    blocked: selection.active,
  });
  const markers = useMarkers(data, "editor");
  // In a crowd, chosen dancers show their whole names over their neighbors.
  // Several need it only if the name is cut, and those of a large selection
  // would cover each other. The upper one of two neighbors has it above.
  const chosen = pathing.active
      ? [pathing.who]
      : selection.active
        ? selection.visible
        : [],
    whole = chosen
      .filter(
        (i) =>
          chosen.length === 1 || (chosen.length < 5 && markers.cut(index, i)),
      )
      .sort(
        (a, b) => points[a][1] - points[b][1] || points[a][0] - points[b][0],
      );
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
  const [dx, dy] = metric(selection.point ?? [0, 0], stage),
    toolbar = selection.toolbar ?? pathing.toolbar;
  return (
    <>
      <div className={"tools bar" + (toolbar ? " toolMode" : "")}>
        <output id="positionReadout" hidden={!selection.point}>
          {meters(dx)}
          {" " + tr("from left ·") + " "}
          {meters(depth - dy)}
          {" " + tr("from front")}
        </output>
        {toolbar ?? (
          <>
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
              <span>{tr("Dancers")}</span>
            </Button>
            <Button
              id="paths"
              title={tr("Curve paths and set when each dancer moves")}
              aria-label={tr("Paths and timing")}
              symbol="route"
              onClick={() => pathing.enter()}
            >
              <span>{tr("Paths")}</span>
            </Button>
            <StageMenu {...stageOpeners} />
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
          </>
        )}
      </div>
      <div className="side">
        <div className="formation">
          <Button
            id="edit"
            title={tr("Edit formation timing and notes")}
            onClick={() => open("edit")}
          >
            <span>{f.name}</span>
            <Icon name="pencil" />
          </Button>
          <Button
            id="notes"
            className={f.note ? "" : "none"}
            onClick={() => open("edit")}
          >
            <span>{f.note || tr("Add a rehearsal note")}</span>
          </Button>
          <div
            className="formationActions"
            role="group"
            aria-label={tr("Formation actions")}
          >
            <FormationActions onRange={onRange} />
          </div>
        </div>
        <DeletedNotice />
        <GettingStarted onRehearse={onRehearse} />
        <FullScreenButton id="focusMode" />
      </div>
      <div className={"stageRow" + (docks ? " winged" : "")}>
        {docks && dock("left")}
        <div id="stageArea">
          <GhostLegend frames={ghosts} />
          <div id="stage" ref={markers.ref}>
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
                (selection.active
                  ? "selecting"
                  : pathing.active
                    ? "pathing"
                    : "") + markers.className
              }
              style={markers.style}
              {...(pathing.active ? {} : selection.events)}
            >
              <ObstacleLayer obstacles={data.obstacles} />
              <svg id="routes" viewBox="0 0 100 100" preserveAspectRatio="none">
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
              <GhostLayer
                frames={ghosts}
                dancers={data.dancers}
                initials={markers.initials}
              />
              {selection.box}
              <div id="people">
                {data.dancers.map((d, i) => {
                  const t = traveled(i);
                  // Waiting dancers appear in a dock until they move on.
                  if (f.wings?.[i] && (!t || staysOff(f, next, i))) return null;
                  // An early exit ends in the wing.
                  if (t === 1 && next?.wings?.[i]) return null;
                  const from = points[i],
                    [x, y] = pathPoint(
                      from,
                      targets?.[i] ?? from,
                      pathing.controls?.[i],
                      t,
                    ),
                    facing = f.facing?.[i],
                    held = selection.held === i,
                    turn = whole.indexOf(i);
                  return (
                    <Button
                      key={i}
                      className={
                        "person" +
                        (highlight.includes(i) ? " flash" : "") +
                        (held ? " held" : "") +
                        (held || turn >= 0 ? " whole" : "") +
                        (held || (turn % 2 === 0 && whole.length > 1)
                          ? " above"
                          : "")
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
                        color: inkOn(d.color),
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
                        if (pathing.active)
                          pathing.pick(
                            e.detail ? nearestDancer(e, e.currentTarget) : i,
                          );
                        else if (e.detail === 0) selection.keyboard(i);
                      }}
                    >
                      <MarkerBadges form={f} i={i} />
                      {markers.initials[i]}
                      <span style={markers.name(index, i)}>{d.name}</span>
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
      <CheckButton id="quality" />
      <span className="stageAnnouncement" id="positionHint">
        {snap
          ? tr("Use arrow keys to move by one grid line.")
          : tr("Use arrow keys to move. Hold Shift for fine adjustments.")}
      </span>
      <span className="stageAnnouncement" role="status">
        {selection.announcement}
      </span>
      {choosing && next && (
        <Modal
          title={tr("Dancers are moving")}
          label={null}
          out={tr("Cancel")}
        >
          <p className="nothing">
            {tr(
              "Choose a formation to change positions, or adjust the path between them.",
            )}
          </p>
          <div className="rows">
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
          </div>
        </Modal>
      )}
      <Dialogs findings={warnings} />
    </>
  );
}
export function App() {
  const busy = useEditor((s) => s.busy),
    ratio = useEditor(({ data }) => {
      const { width, depth } = stageSettings(data);
      return width / depth;
    }),
    winged = useEditor((s) => hasWings(s.data)),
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
        <div
          id="editor"
          className={winged ? "hasWings" : ""}
          style={{ "--ratio": ratio } as CSSProperties}
        >
          <Header {...{ onRehearse, onPlans, onRange }} />
          <main>
            <FormationList onRange={onRange} />
            <Stage {...{ onRehearse, onRange, onObstacles, onBackground }} />
          </main>
          <Transport />
        </div>
        {/* Outside the list, which can close meanwhile. */}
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
