import { ownsShortcut } from "./shortcuts";
import { tr } from "./i18n";
import {
  memo,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent as KeyPress,
  type PointerEvent,
  type ReactNode,
} from "react";
import {
  clamp,
  clock,
  end,
  fineClock,
  get,
  seek,
  select,
  set,
  start,
  useEditor,
} from "./editor";
import { loopHint } from "./LoopControls";
import { jumpMarker, loopMarker } from "./markers";
import type { Formation, Routine } from "./model";
import { pathMoves } from "./paths";
import { withGhosts, type GhostSide } from "./ghosts";
import { staysOff } from "./selection";
import {
  canMarkB,
  clearRange,
  markA,
  markB,
  toggleFormationLoop,
  toggleRange,
} from "./rehearsal";
import {
  capture,
  guardDrag,
  lostOwnCapture,
  pressOf,
  replaces,
  type Press,
} from "./pointers";
import { RehearsalCount } from "./RehearsalCount";
import { RehearsalCues } from "./RehearsalCues";
import {
  pathModes,
  setLook,
  useRehearsalLook,
  usualLook,
  type RehearsalLook,
} from "./rehearsalLook";
import { RehearsalStage } from "./RehearsalStage";
import { Button, Icon, type SymbolName } from "./shared";
import { brief } from "./timeline";
import { nudged } from "./TimelineView";
import { Segments, ToolMenu, ToolToggle } from "./ToolMenu";
import { unlockAudio } from "./Transport";
import { useRehearsalSession } from "./useRehearsalSession";
import "./rehearsalView.css";

type Session = ReturnType<typeof useRehearsalSession>;

// Phones, upright and held sideways. The condition is repeated in the CSS.
const compact = "(max-width: 640px), (max-height: 510px)";
const useCompact = () =>
  useSyncExternalStore(
    (changed) => {
      const media = matchMedia(compact);
      media.addEventListener("change", changed);
      return () => media.removeEventListener("change", changed);
    },
    () => matchMedia(compact).matches,
    () => false,
  );

/** What comes next, counted down in whole seconds. */
export function nextCue(
  data: Routine,
  index: number,
  time: number,
  focus: number | null = null,
) {
  const form = data.forms[index],
    next = data.forms[index + 1];
  if (!next) return tr("Last formation");
  const edge = start(index, data) + form.duration,
    seconds = (until: number) => Math.max(1, Math.ceil(until - time - 1e-6));
  if (
    focus !== null &&
    (staysOff(form, next, focus) ||
      (!form.wings?.[focus] &&
        !next.wings?.[focus] &&
        !pathMoves(
          form.points[focus],
          next.points[focus],
          form.controls?.[focus],
        )))
  )
    return tr("{0} in {1} s", next.name, seconds(edge));
  const [a, b] = (focus === null ? null : form.timings?.[focus]) ?? [0, 1],
    depart = edge - form.travel * (1 - a),
    arrive = edge - form.travel * (1 - b);
  if (time < depart) return tr("{0} in {1} s", next.name, seconds(depart));
  if (time < arrive)
    return tr("Moving to {0} · {1} s", next.name, seconds(arrive));
  return tr("Hold for {0} · {1} s", next.name, seconds(edge));
}

function Cue({ focus }: { focus: number | null }) {
  const form = useEditor((s) => s.data.forms[s.index]),
    index = useEditor((s) => s.index),
    count = useEditor((s) => s.data.forms.length),
    noted = useEditor((s) => s.data.forms.some(({ note }) => note)),
    next = useEditor((s) => nextCue(s.data, s.index, s.time, focus));
  return (
    <>
      <div className="rehearseCue">
        <h1>{form.name}</h1>
        <p>
          {/* The seconds never lose their unit to the next line. */}
          <b>{next.replace(/ s$/, "\u00a0s")}</b>{" "}
          <span>
            {index + 1}
            {" " + tr("of") + " "}
            {count}
          </span>
        </p>
      </div>
      {/* Its room stays, so that the stage does too. The key scrolls it back. */}
      {noted && (
        <p key={index} className="rehearseNote">
          {form.note}
        </p>
      )}
    </>
  );
}

const wakeLabels = {
  get off() {
    return tr("Keep screen on");
  },
  get pending() {
    return tr("Keeping screen on…");
  },
  get active() {
    return tr("Screen stays on");
  },
  get unavailable() {
    return tr("Can’t keep screen on");
  },
  get denied() {
    return tr("Can’t keep screen on");
  },
};
export function wakeProblem({
  keepAwake,
  wakeStatus,
}: Pick<Session, "keepAwake" | "wakeStatus">) {
  if (!keepAwake) return null;
  if (wakeStatus === "unavailable")
    return tr(
      "This browser can’t keep the screen on. Turn off auto-lock instead.",
    );
  if (wakeStatus === "denied")
    return tr("The screen may turn off. Check low power mode and auto-lock.");
  return null;
}

/** The device's own picker behind a button that shows the choice. */
function Pick({
  id,
  title,
  symbol,
  text,
  on,
  value,
  onChange,
  children,
}: {
  id: string;
  title: string;
  symbol?: SymbolName;
  text: string;
  on: boolean; // Something other than usual is chosen.
  value: string | number;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <label className={"rehearsePick" + (on ? " on" : "")} title={title}>
      {symbol && <Icon name={symbol} />}
      <span aria-hidden>{text}</span>
      <select
        id={id}
        aria-label={title}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {children}
      </select>
    </label>
  );
}

const delays = [3, 5, 10] as const;

const pathLabels = {
  get off() {
    return tr("Off");
  },
  get moving() {
    return tr("While moving");
  },
  get always() {
    return tr("Always");
  },
};
const ghostLabels = {
  get previous() {
    return tr("Ghosts of previous formation");
  },
  get next() {
    return tr("Ghosts of next formation");
  },
};
const shows = ({ ghosts }: RehearsalLook, side: GhostSide) =>
  ghosts === "both" || ghosts === side;
/** What differs from how the stage usually looks. */
export const lookChanges = (look: RehearsalLook) =>
  [
    look.paths !== usualLook.paths &&
      tr("Paths: {0}", pathLabels[look.paths].toLowerCase()),
    !look.grid && tr("Grid hidden"),
    shows(look, "previous") && ghostLabels.previous,
    shows(look, "next") && ghostLabels.next,
  ].filter((change) => change !== false);

/** Only changes what the stage shows, as the editor's View menu does. */
function LookOptions() {
  const look = useRehearsalLook();
  return (
    <>
      <div id="rehearsePaths">
        <p>{tr("Paths to next formation")}</p>
        <Segments label={tr("Paths to next formation")}>
          {pathModes.map((mode) => (
            <Button
              key={mode}
              aria-pressed={mode === look.paths}
              onClick={() => setLook({ paths: mode })}
            >
              {pathLabels[mode]}
            </Button>
          ))}
        </Segments>
      </div>
      <ToolToggle
        id="rehearseGrid"
        symbol="grid-3x3"
        on={look.grid}
        onClick={() => setLook({ grid: !look.grid })}
      >
        {tr("Grid")}
      </ToolToggle>
      {(["previous", "next"] as const).map((side) => (
        <ToolToggle
          key={side}
          id={side === "previous" ? "rehearsePrevious" : "rehearseNextGhosts"}
          symbol="ghost"
          on={shows(look, side)}
          onClick={() =>
            setLook({ ghosts: withGhosts(look.ghosts, side, !shows(look, side)) })
          }
        >
          {ghostLabels[side]}
        </ToolToggle>
      ))}
    </>
  );
}

/** What has no room of its own on a phone. */
function MoreOptions({
  session,
  mirrored,
  onMirror,
}: {
  session: Session;
  mirrored: boolean;
  onMirror: () => void;
}) {
  const note = useEditor((s) => s.data.forms[s.index].note),
    changes = lookChanges(useRehearsalLook());
  const { delay, setDelay, keepAwake, setKeepAwake, wakeStatus } = session;
  return (
    <ToolMenu
      id="rehearseMore"
      symbol="ellipsis"
      label=""
      title={tr("View, mirror, countdown and stay awake")}
      // What is on shows without opening the menu.
      badge={
        changes.length > 0 || mirrored || delay > 0 || keepAwake ? (
          <>
            {changes.length > 0 && <Icon name="eye" />}
            {mirrored && <Icon name="flip-vertical-2" />}
            {delay > 0 && <Icon name="timer" />}
            {keepAwake && <Icon name="monitor" />}
          </>
        ) : null
      }
      status={[
        ...changes,
        mirrored && tr("mirrored"),
        delay > 0 && tr("countdown {0} s", delay),
        keepAwake && wakeLabels[wakeStatus],
      ]
        .filter(Boolean)
        .join(", ")}
    >
      {note && <p className="menuNote">{note}</p>}
      <ToolToggle
        id="rehearseMirror"
        aria-label={tr("Mirror the stage left to right")}
        symbol="flip-vertical-2"
        on={mirrored}
        onClick={onMirror}
      >
        {tr("Mirror")}
      </ToolToggle>
      <ToolToggle
        id="rehearseAwake"
        aria-label={tr("Keep screen on")}
        symbol="monitor"
        on={keepAwake}
        onClick={() => setKeepAwake(!keepAwake)}
      >
        {tr("Stay awake")}
        {keepAwake && <em>{wakeLabels[wakeStatus]}</em>}
      </ToolToggle>
      <div id="rehearseDelay">
        <p>{tr("Countdown before playing")}</p>
        <Segments label={tr("Countdown before playing")}>
          {([0, ...delays] as const).map((n) => (
            <Button
              key={n}
              aria-pressed={n === delay}
              onClick={() => setDelay(n)}
            >
              {n ? n + " s" : tr("Off")}
            </Button>
          ))}
        </Segments>
      </div>
      <LookOptions />
    </ToolMenu>
  );
}

export function RehearsalOptions({
  session,
  focus,
  onFocus,
  mirrored,
  onMirror,
}: {
  session: Session;
  focus: number | null;
  onFocus: (id: number | null) => void;
  mirrored: boolean;
  onMirror: () => void;
}) {
  const dancers = useEditor((s) => s.data.dancers),
    small = useCompact(),
    changes = lookChanges(useRehearsalLook());
  const { delay, setDelay, keepAwake, setKeepAwake, wakeStatus } = session;
  return (
    <div
      className="rehearseOptions"
      role="group"
      aria-label={tr("Rehearsal options")}
    >
      <Pick
        id="rehearseDancer"
        title={tr("Follow a dancer")}
        symbol="user-round"
        text={(focus !== null && dancers[focus]?.name) || tr("Everyone")}
        on={focus !== null}
        value={focus ?? ""}
        onChange={(value) => onFocus(value === "" ? null : Number(value))}
      >
        <option value="">{tr("Everyone")}</option>
        {dancers.map((d, i) => (
          <option key={i} value={i}>
            {d.name}
          </option>
        ))}
      </Pick>
      {small ? (
        <MoreOptions {...{ session, mirrored, onMirror }} />
      ) : (
        <>
          <ToolMenu
            id="rehearseLook"
            symbol="eye"
            label={tr("View")}
            status={changes.join(", ") || undefined}
            active={changes.length > 0}
          >
            <LookOptions />
          </ToolMenu>
          <Button
            id="rehearseMirror"
            title={tr("Mirror the stage left to right")}
            aria-label={tr("Mirror the stage left to right")}
            aria-pressed={mirrored}
            symbol="flip-vertical-2"
            onClick={onMirror}
          >
            <span>{tr("Mirror")}</span>
          </Button>
          <Pick
            id="rehearseDelay"
            title={tr("Countdown before playing")}
            symbol="timer"
            text={delay ? delay + " s" : tr("Countdown")}
            on={delay > 0}
            value={delay}
            onChange={(value) => setDelay(Number(value) as Session["delay"])}
          >
            <option value={0}>{tr("Off")}</option>
            {delays.map((n) => (
              <option key={n} value={n}>
                {n} s
              </option>
            ))}
          </Pick>
          <Button
            id="rehearseAwake"
            className={keepAwake ? wakeStatus : ""}
            title={wakeLabels[keepAwake ? wakeStatus : "off"]}
            aria-label={tr("Keep screen on")}
            aria-pressed={keepAwake}
            symbol="monitor"
            onClick={() => setKeepAwake(!keepAwake)}
          >
            <span>{tr("Stay awake")}</span>
          </Button>
        </>
      )}
    </div>
  );
}

/** A–B marks and saved sections. None of it changes the routine. */
export function PassageTray() {
  const a = useEditor((s) => s.loopA),
    b = useEditor((s) => s.loopB),
    active = useEditor((s) => s.rangeLoop),
    ready = useEditor(canMarkB),
    markers = useEditor((s) => s.data.markers) ?? [],
    total = useEditor(end);
  const complete = a !== null && b !== null;
  return (
    <div id="rehearseTray" role="group" aria-label={tr("Loops and sections")}>
      <div className="rehearseMarks">
        <Button
          id="rehearseA"
          aria-label={
            a === null
              ? tr("Set loop start at the playhead")
              : tr("Loop start {0}. Move it to the playhead", brief(fineClock(a)))
          }
          onClick={markA}
        >
          <b>A</b> {a === null ? tr("Set A") : brief(fineClock(a))}
        </Button>
        <Button
          id="rehearseB"
          aria-label={
            b === null
              ? tr("Set loop end at the playhead")
              : tr("Loop end {0}. Move it to the playhead", brief(fineClock(b)))
          }
          disabled={!ready}
          onClick={markB}
        >
          <b>B</b> {b === null ? tr("Set B") : brief(fineClock(b))}
        </Button>
        <Button
          id="rehearseRange"
          title={tr("Repeat from A to B")}
          aria-label={tr("Repeat from A to B")}
          aria-pressed={active}
          disabled={!complete}
          symbol="repeat-2"
          onClick={toggleRange}
        />
        <Button
          id="rehearseClear"
          title={tr("Clear A and B")}
          aria-label={tr("Clear A and B")}
          disabled={a === null}
          symbol="x"
          onClick={clearRange}
        />
        <p role="status">{loopHint(a, b, active)}</p>
      </div>
      {markers.length ? (
        <ol aria-label={tr("Sections and bookmarks by time")}>
          {markers.map(({ id, name, start: from, end: to }) => {
            const looping = active && a === from && b === to;
            return (
              <li key={id} className={looping ? "looping" : ""}>
                <Button
                  title={
                    from > total
                      ? tr("Past the end of the timeline")
                      : tr("Go to {0}", name)
                  }
                  symbol={to === undefined ? "bookmark" : "section"}
                  disabled={from > total}
                  onClick={() => jumpMarker(id)}
                >
                  <span>{name}</span>
                  <em>{brief(clock(from))}</em>
                </Button>
                {to !== undefined && (
                  <Button
                    title={
                      to > total
                        ? tr("Runs past the end of the timeline")
                        : tr("Loop {0}", name)
                    }
                    aria-label={tr("Loop {0}", name)}
                    aria-pressed={looping}
                    symbol="repeat-2"
                    disabled={to > total}
                    onClick={() => (looping ? toggleRange() : loopMarker(id))}
                  />
                )}
              </li>
            );
          })}
        </ol>
      ) : (
        <p>
          {tr("Sections and bookmarks you add while editing show up here.")}
        </p>
      )}
    </div>
  );
}

const Blocks = memo(
  ({
    forms,
    index,
    total,
  }: {
    forms: Formation[];
    index: number;
    total: number;
  }) => (
    <div className="blocks">
      {forms.map((f, i) => (
        <div
          key={i}
          className={i === index ? "current" : ""}
          style={{ width: `${(100 * f.duration) / total}%` }}
        >
          <div>
            <span>{f.name}</span>
            {/* The last formation has nowhere to travel. */}
            {i < forms.length - 1 && (
              <i style={{ width: `${(100 * f.travel) / f.duration}%` }} />
            )}
          </div>
        </div>
      ))}
    </div>
  ),
);

/** The only part of the bar that moves with every frame. */
function Needle({ total }: { total: number }) {
  const time = useEditor((s) => s.time);
  return <div className="needle" style={{ left: `${(100 * time) / total}%` }} />;
}

/** The whole routine as one bar. Seeking pauses, as in the editor. */
export function SeekBar() {
  // In tenths, as they are shown.
  const time = useEditor((s) => Math.floor(s.time * 10 + 1e-5) / 10),
    forms = useEditor((s) => s.data.forms),
    index = useEditor((s) => s.index),
    a = useEditor((s) => s.loopA),
    b = useEditor((s) => s.loopB),
    active = useEditor((s) => s.rangeLoop),
    total = useEditor(end);
  const press = useRef<Press>(null);
  const at = (t: number) => `${(100 * t) / total}%`;
  const release = (e: PointerEvent) => {
    if (press.current?.id === e.pointerId) press.current = null;
  };
  function scrub(e: PointerEvent<HTMLElement>) {
    const { left, width } = e.currentTarget.getBoundingClientRect();
    set({ playing: false });
    seek(clamp((e.clientX - left) / width, 0, 1) * end());
  }
  function keys(e: KeyPress) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const to = nudged(get().time, e.key, true);
    if (to === undefined) return;
    e.preventDefault();
    // Elsewhere the arrow keys step through formations.
    e.stopPropagation();
    set({ playing: false });
    seek(to);
  }
  return (
    <div className="rehearseSeek">
      <b>{brief(fineClock(time))}</b>
      <div
        id="rehearseSeek"
        ref={guardDrag}
        role="slider"
        tabIndex={0}
        aria-label={tr("Playhead")}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={time}
        aria-valuetext={tr(
          "{0} of {1}, {2}",
          brief(fineClock(time)),
          brief(clock(total)),
          forms[index].name,
        )}
        onKeyDown={keys}
        // Selected text would otherwise be dragged away instead.
        onDragStart={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          if (e.button || (press.current && !replaces(e, press.current)))
            return;
          press.current = pressOf(e);
          capture(e.currentTarget, e.pointerId);
          scrub(e);
        }}
        onPointerMove={(e) => {
          if (press.current?.id === e.pointerId) scrub(e);
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onLostPointerCapture={(e) => {
          if (lostOwnCapture(e)) release(e);
        }}
      >
        <Blocks {...{ forms, index, total }} />
        {a !== null && b !== null && (
          <div
            className={"range" + (active ? "" : " off")}
            style={{ left: at(a), width: at(b - a) }}
          />
        )}
        <Needle total={total} />
      </div>
      <span>{brief(clock(total))}</span>
    </div>
  );
}

const speeds = [0.5, 0.75, 1, 1.25, 1.5];

export function RehearsalControls({
  countdown,
  onPlay,
  tray,
  onTray,
}: {
  countdown: number | null;
  onPlay: () => void;
  tray: boolean;
  onTray: () => void;
}) {
  const playing = useEditor((s) => s.playing),
    speed = useEditor((s) => s.speed),
    loop = useEditor((s) => s.loop),
    range = useEditor((s) => s.rangeLoop),
    index = useEditor((s) => s.index),
    last = useEditor((s) => s.data.forms.length - 1);
  const running = playing || countdown !== null,
    label = playing
      ? tr("Pause")
      : running
        ? tr("Cancel countdown")
        : tr("Play");
  return (
    <div className="rehearseControls" role="group" aria-label={tr("Playback")}>
      <div>
        <Button
          id="rehearsePassages"
          title={tr("Loops and sections") + (range ? tr(", A–B loop on") : "")}
          aria-label={
            tr("Loops and sections") + (range ? tr(", A–B loop on") : "")
          }
          aria-expanded={tray}
          aria-controls="rehearseTray"
          className={range ? "looping" : ""}
          symbol="bookmark"
          onClick={onTray}
        >
          <span>{tr("Loops & sections")}</span>
        </Button>
        <Button
          id="rehearseLoop"
          title={tr("Repeat current formation")}
          aria-label={tr("Repeat current formation")}
          aria-pressed={loop}
          symbol="repeat-2"
          onClick={toggleFormationLoop}
        >
          <span>{tr("Repeat")}</span>
        </Button>
      </div>
      <div>
        <Button
          id="rehearsePrev"
          title={tr("Previous formation")}
          aria-label={tr("Previous formation")}
          symbol="skip-back"
          onClick={() => select(index - 1)}
        />
        <Button
          id="rehearsePlay"
          title={label}
          aria-label={label}
          symbol={playing ? "pause" : running ? "x" : "play"}
          onClick={onPlay}
        />
        <Button
          id="rehearseNext"
          title={tr("Next formation")}
          aria-label={tr("Next formation")}
          aria-disabled={index === last}
          symbol="skip-forward"
          onClick={() => index < last && select(index + 1)}
        />
      </div>
      <div>
        <Pick
          id="rehearseSpeed"
          title={tr("Playback speed")}
          text={speed + "×"}
          on={speed !== 1}
          value={speed}
          onChange={(value) => set({ speed: Number(value) })}
        >
          {speeds.map((n) => (
            <option key={n} value={n}>
              {n}×
            </option>
          ))}
        </Pick>
      </div>
    </div>
  );
}

/** Shows and plays the routine. Nothing here can change it. */
export function RehearsalView({ onExit }: { onExit: () => void }) {
  const session = useRehearsalSession(),
    { countdown, delay } = session;
  const [mirrored, mirror] = useState(false),
    [focus, setFocus] = useState<number | null>(null),
    [tray, showTray] = useState(false);
  function play() {
    if (delay && countdown === null && !get().playing) unlockAudio();
    session.toggle();
  }
  function exit() {
    session.cancel();
    set({ playing: false });
    onExit();
  }
  const keys = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    const picker = e.target instanceof HTMLSelectElement ? e.target : null;
    if (e.key === "Escape") {
      // The browser closes an open menu.
      if (document.querySelector(".toolMenu:popover-open")) return;
      if (countdown !== null) session.cancel();
      // Escape may only have been meant for the open list of options.
      else if (picker) picker.blur();
      else if (tray) {
        showTray(false);
        document.getElementById("rehearsePassages")?.focus();
      } else exit();
    } else if (ownsShortcut(e)) return;
    else if (e.code === "Space") {
      e.preventDefault();
      if (!e.repeat) play();
    } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      const { index, data } = get(),
        to = index + (e.key === "ArrowRight" ? 1 : -1);
      if (to < data.forms.length) select(to);
    }
  };
  const latest = useRef(keys);
  useEffect(() => {
    latest.current = keys;
  });
  useEffect(() => {
    const listen = (e: KeyboardEvent) => latest.current(e);
    document.addEventListener("keydown", listen);
    document.getElementById("rehearsePlay")?.focus();
    return () => document.removeEventListener("keydown", listen);
  }, []);
  const problem = wakeProblem(session);
  return (
    <main className="rehearse" aria-label={tr("Rehearse")}>
      <div className="rehearseTop">
        <Button
          id="rehearseExit"
          title={tr("Back to editing")}
          aria-label={tr("Exit rehearsal")}
          symbol="x"
          onClick={exit}
        >
          <span>{tr("Exit")}</span>
        </Button>
        <Cue focus={focus} />
        <RehearsalOptions
          session={session}
          focus={focus}
          onFocus={setFocus}
          mirrored={mirrored}
          onMirror={() => mirror(!mirrored)}
        />
      </div>
      <p className="rehearseProblem" role="status" hidden={!problem}>
        {problem}
      </p>
      <RehearsalCount />
      <RehearsalCues focus={focus} />
      <div className="rehearseFloor">
        <RehearsalStage mirrored={mirrored} focus={focus} onFocus={setFocus} />
        <div role="status">
          {countdown !== null && (
            <button
              type="button"
              className="rehearseCountdown"
              aria-label={tr("Starting in {0}. Cancel", countdown)}
              onClick={session.cancel}
            >
              <b key={countdown}>{countdown}</b>
              <span>{tr("Tap to cancel")}</span>
            </button>
          )}
        </div>
      </div>
      <div className="rehearseBottom">
        {tray && <PassageTray />}
        <SeekBar />
        <RehearsalControls
          countdown={countdown}
          onPlay={play}
          tray={tray}
          onTray={() => showTray(!tray)}
        />
      </div>
    </main>
  );
}
