import { ownsShortcut } from "./shortcuts";
import { tr } from "./i18n";
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as KeyPress,
  type PointerEvent,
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
import type { Routine } from "./model";
import { pathMoves } from "./paths";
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
import { RehearsalStage } from "./RehearsalStage";
import { Button, Icon } from "./shared";
import { nudged } from "./TimelineView";
import { unlockAudio } from "./Transport";
import { useRehearsalSession } from "./useRehearsalSession";
import "./rehearsalView.css";

type Session = ReturnType<typeof useRehearsalSession>;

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
    next = useEditor((s) => nextCue(s.data, s.index, s.time, focus));
  return (
    <div className="rehearseCue">
      <h1>
        <span>{form.name}</span>
        <small>
          {index + 1}
          {" " + tr("of") + " "}
          {count}
        </small>
      </h1>
      <p>
        <b>{next}</b>
        {form.note && <span>{form.note}</span>}
      </p>
    </div>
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
  const dancers = useEditor((s) => s.data.dancers);
  const { delay, setDelay, keepAwake, setKeepAwake, wakeStatus } = session;
  return (
    <div
      className="rehearseOptions"
      role="group"
      aria-label={tr("Rehearsal options")}
    >
      <label className="rehearsePick dancer" title={tr("Follow a dancer")}>
        <Icon name="user-round" />
        <select
          id="rehearseDancer"
          aria-label={tr("Follow a dancer")}
          value={focus ?? ""}
          onChange={({ target: { value } }) =>
            onFocus(value === "" ? null : Number(value))
          }
        >
          <option value="">{tr("Everyone")}</option>
          {dancers.map((d, i) => (
            <option key={i} value={i}>
              {d.name}
            </option>
          ))}
        </select>
      </label>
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
      <label className="rehearsePick" title={tr("Countdown before playing")}>
        <Icon name="timer" />
        <select
          id="rehearseDelay"
          aria-label={tr("Countdown before playing")}
          value={delay}
          onChange={(e) => setDelay(Number(e.target.value) as Session["delay"])}
        >
          <option value={0}>{tr("Off")}</option>
          {[3, 5, 10].map((n) => (
            <option key={n} value={n}>
              {n} s
            </option>
          ))}
        </select>
      </label>
      <Button
        id="rehearseAwake"
        className={keepAwake ? wakeStatus : ""}
        title={wakeLabels[keepAwake ? wakeStatus : "off"]}
        aria-label={tr("Keep screen on")}
        aria-pressed={keepAwake}
        symbol="monitor"
        onClick={() => setKeepAwake(!keepAwake)}
      >
        <span>{wakeLabels[keepAwake ? wakeStatus : "off"]}</span>
      </Button>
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
              : tr("Loop start {0}. Move it to the playhead", fineClock(a))
          }
          onClick={markA}
        >
          <b>A</b> {a === null ? tr("Set A") : fineClock(a)}
        </Button>
        <Button
          id="rehearseB"
          aria-label={
            b === null
              ? tr("Set loop end at the playhead")
              : tr("Loop end {0}. Move it to the playhead", fineClock(b))
          }
          disabled={!ready}
          onClick={markB}
        >
          <b>B</b> {b === null ? tr("Set B") : fineClock(b)}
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
                  <em>{clock(from)}</em>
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

/** The whole routine as one bar. Seeking pauses, as in the editor. */
export function SeekBar() {
  const time = useEditor((s) => s.time),
    data = useEditor((s) => s.data),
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
      <b>{fineClock(time)}</b>
      <div
        id="rehearseSeek"
        ref={guardDrag}
        role="slider"
        tabIndex={0}
        aria-label={tr("Playhead")}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={Number(time.toFixed(1))}
        aria-valuetext={tr(
          "{0} of {1}, {2}",
          fineClock(time),
          clock(total),
          data.forms[index].name,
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
        <div className="blocks">
          {data.forms.map((f, i) => (
            <div
              key={i}
              className={i === index ? "current" : ""}
              style={{ width: at(f.duration) }}
            >
              <span>{f.name}</span>
              <i style={{ width: `${(100 * f.travel) / f.duration}%` }} />
            </div>
          ))}
        </div>
        {a !== null && b !== null && (
          <div
            className={"range" + (active ? "" : " off")}
            style={{ left: at(a), width: at(b - a) }}
          />
        )}
        <div className="needle" style={{ left: at(time) }} />
      </div>
      <span>{clock(total)}</span>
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
          <span>{tr("Repeat formation")}</span>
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
        <label className="rehearsePick" title={tr("Playback speed")}>
          <select
            id="rehearseSpeed"
            aria-label={tr("Playback speed")}
            value={speed}
            onChange={(e) => set({ speed: Number(e.target.value) })}
          >
            {speeds.map((n) => (
              <option key={n} value={n}>
                {n}×
              </option>
            ))}
          </select>
        </label>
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
          symbol="arrow-left"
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
      <div className="rehearseMiddle">
        <RehearsalCount />
        <RehearsalCues focus={focus} />
        <div className="rehearseFloor">
          <RehearsalStage
            mirrored={mirrored}
            focus={focus}
            onFocus={setFocus}
          />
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
