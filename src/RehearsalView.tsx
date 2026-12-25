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
  if (!next) return "Last formation";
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
    return `${next.name} in ${seconds(edge)} s`;
  const [a, b] = (focus === null ? null : form.timings?.[focus]) ?? [0, 1],
    depart = edge - form.travel * (1 - a),
    arrive = edge - form.travel * (1 - b);
  if (time < depart) return `${next.name} in ${seconds(depart)} s`;
  if (time < arrive) return `Moving to ${next.name} · ${seconds(arrive)} s`;
  return `Hold for ${next.name} · ${seconds(edge)} s`;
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
          {index + 1} of {count}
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
  off: "Keep screen on",
  pending: "Keeping screen on…",
  active: "Screen stays on",
  unavailable: "Can’t keep screen on",
  denied: "Can’t keep screen on",
};
export function wakeProblem({
  keepAwake,
  wakeStatus,
}: Pick<Session, "keepAwake" | "wakeStatus">) {
  if (!keepAwake) return null;
  if (wakeStatus === "unavailable")
    return "This browser can’t keep the screen on. Turn off auto-lock instead.";
  if (wakeStatus === "denied")
    return "The screen may turn off. Check low power mode and auto-lock.";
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
    <div className="rehearseOptions" role="group" aria-label="Rehearsal options">
      <label className="rehearsePick dancer" title="Follow a dancer">
        <Icon name="user-round" />
        <select
          id="rehearseDancer"
          aria-label="Follow a dancer"
          value={focus ?? ""}
          onChange={({ target: { value } }) =>
            onFocus(value === "" ? null : Number(value))
          }
        >
          <option value="">Everyone</option>
          {dancers.map((d, i) => (
            <option key={i} value={i}>
              {d.name}
            </option>
          ))}
        </select>
      </label>
      <Button
        id="rehearseMirror"
        title="Mirror the stage left to right"
        aria-label="Mirror the stage left to right"
        aria-pressed={mirrored}
        symbol="flip-vertical-2"
        onClick={onMirror}
      >
        <span>Mirror</span>
      </Button>
      <label className="rehearsePick" title="Countdown before playing">
        <Icon name="timer" />
        <select
          id="rehearseDelay"
          aria-label="Countdown before playing"
          value={delay}
          onChange={(e) => setDelay(Number(e.target.value) as Session["delay"])}
        >
          <option value={0}>Off</option>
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
        aria-label="Keep screen on"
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
    <div id="rehearseTray" role="group" aria-label="Loops and sections">
      <div className="rehearseMarks">
        <Button
          id="rehearseA"
          aria-label={
            a === null
              ? "Set loop start at the playhead"
              : `Loop start ${fineClock(a)}. Move it to the playhead`
          }
          onClick={markA}
        >
          <b>A</b> {a === null ? "Set A" : fineClock(a)}
        </Button>
        <Button
          id="rehearseB"
          aria-label={
            b === null
              ? "Set loop end at the playhead"
              : `Loop end ${fineClock(b)}. Move it to the playhead`
          }
          disabled={!ready}
          onClick={markB}
        >
          <b>B</b> {b === null ? "Set B" : fineClock(b)}
        </Button>
        <Button
          id="rehearseRange"
          title="Repeat from A to B"
          aria-label="Repeat from A to B"
          aria-pressed={active}
          disabled={!complete}
          symbol="repeat-2"
          onClick={toggleRange}
        />
        <Button
          id="rehearseClear"
          title="Clear A and B"
          aria-label="Clear A and B"
          disabled={a === null}
          symbol="x"
          onClick={clearRange}
        />
        <p role="status">{loopHint(a, b, active)}</p>
      </div>
      {markers.length ? (
        <ol aria-label="Sections and bookmarks by time">
          {markers.map(({ id, name, start: from, end: to }) => {
            const looping = active && a === from && b === to;
            return (
              <li key={id} className={looping ? "looping" : ""}>
                <Button
                  title={from > total ? "Past the end of the timeline" : `Go to ${name}`}
                  symbol={to === undefined ? "bookmark" : "section"}
                  disabled={from > total}
                  onClick={() => jumpMarker(id)}
                >
                  <span>{name}</span>
                  <em>{clock(from)}</em>
                </Button>
                {to !== undefined && (
                  <Button
                    title={to > total ? "Runs past the end of the timeline" : `Loop ${name}`}
                    aria-label={`Loop ${name}`}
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
        <p>Sections and bookmarks you add while editing show up here.</p>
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
  const at = (t: number) => `${(100 * t) / total}%`;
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
        role="slider"
        tabIndex={0}
        aria-label="Playhead"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={Number(time.toFixed(1))}
        aria-valuetext={`${fineClock(time)} of ${clock(total)}, ${data.forms[index].name}`}
        onKeyDown={keys}
        // Selected text would otherwise be dragged away instead.
        onDragStart={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          if (e.button || !e.isPrimary) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          scrub(e);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) scrub(e);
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
    label = playing ? "Pause" : running ? "Cancel countdown" : "Play";
  return (
    <div className="rehearseControls" role="group" aria-label="Playback">
      <div>
        <Button
          id="rehearsePassages"
          title={"Loops and sections" + (range ? ", A–B loop on" : "")}
          aria-label={"Loops and sections" + (range ? ", A–B loop on" : "")}
          aria-expanded={tray}
          aria-controls="rehearseTray"
          className={range ? "looping" : ""}
          symbol="bookmark"
          onClick={onTray}
        >
          <span>Loops & sections</span>
        </Button>
        <Button
          id="rehearseLoop"
          title="Repeat current formation"
          aria-label="Repeat current formation"
          aria-pressed={loop}
          symbol="repeat-2"
          onClick={toggleFormationLoop}
        >
          <span>Repeat formation</span>
        </Button>
      </div>
      <div>
        <Button
          id="rehearsePrev"
          title="Previous formation"
          aria-label="Previous formation"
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
          title="Next formation"
          aria-label="Next formation"
          aria-disabled={index === last}
          symbol="skip-forward"
          onClick={() => index < last && select(index + 1)}
        />
      </div>
      <div>
        <label className="rehearsePick" title="Playback speed">
          <select
            id="rehearseSpeed"
            aria-label="Playback speed"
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
    } else if (e.code === "Space") {
      if (picker) return;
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
    <main className="rehearse" aria-label="Rehearse">
      <div className="rehearseTop">
        <Button
          id="rehearseExit"
          title="Back to editing"
          aria-label="Exit rehearsal"
          symbol="arrow-left"
          onClick={exit}
        >
          <span>Exit</span>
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
          <RehearsalStage mirrored={mirrored} focus={focus} onFocus={setFocus} />
          <div role="status">
            {countdown !== null && (
              <button
                type="button"
                className="rehearseCountdown"
                aria-label={`Starting in ${countdown}. Cancel`}
                onClick={session.cancel}
              >
                <b key={countdown}>{countdown}</b>
                <span>Tap to cancel</span>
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
