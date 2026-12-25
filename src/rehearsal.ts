import { tr } from "./i18n";
import { end, get, seek, set, start } from "./editor";

function valid(a: number | null, b: number | null) {
  // Allow for floating point error when subtracting decimal timestamps.
  return a !== null && b !== null && b - a >= 0.1 - 1e-9 && b <= end();
}

export function markA() {
  const { time, loopB } = get();
  if (valid(time, loopB)) set({ loopA: time });
  else set({ loopA: time, loopB: null, rangeLoop: false });
}

export function canMarkB() {
  const { loopA, time } = get();
  return valid(loopA, time);
}

export function markB() {
  if (canMarkB()) set({ loopB: get().time, rangeLoop: true, loop: false });
}

export function toggleRange() {
  const { rangeLoop, loopA, loopB } = get();
  if (valid(loopA, loopB)) set({ rangeLoop: !rangeLoop, loop: false });
}

export function clearRange() {
  set({ loopA: null, loopB: null, rangeLoop: false });
}

export function toggleFormationLoop() {
  set({ loop: !get().loop, rangeLoop: false });
}

/** What playback repeats, if anything. */
export function bounds(state = get()) {
  const { rangeLoop, loopA, loopB, loop, index, data } = state;
  if (rangeLoop && loopA !== null && loopB !== null)
    return { a: loopA, b: loopB };
  if (loop) return { a: start(index, data), b: start(index + 1, data) };
}

export function togglePlay() {
  const { playing, time } = get();
  if (playing) {
    set({ playing: false });
    return;
  }
  const span = bounds();
  if (span && (time < span.a || time >= span.b)) seek(span.a);
  else if (!span && time >= end()) seek(0);
  set({ playing: true });
}

export function runPlayback(audio: HTMLAudioElement) {
  let last = performance.now(),
    frame: number;
  function sync() {
    const { time, speed } = get();
    if (!audio.src || time >= audio.duration) {
      audio.pause();
      return;
    }
    audio.currentTime = time;
    audio.playbackRate = speed;
    audio.play().catch((error) => {
      if (error.name !== "AbortError") {
        set({ playing: false });
        alert(tr("Unable to play this track."));
      }
    });
  }
  function tick(now: number) {
    const { time, speed, playing } = get();
    if (!playing) return;
    const span = bounds();
    let t = time + (Math.max(0, now - last) * speed) / 1000;
    if (audio.src) {
      // The final media timestamp can arrive before the next animation frame.
      if (audio.ended) t = Math.max(t, audio.currentTime);
      else if (!audio.paused) t = audio.currentTime;
    }
    last = now;
    if (span && (time < span.a || time >= span.b || t < span.a)) {
      // The loop was enabled or re-marked during playback.
      seek(span.a);
      sync();
    } else if (span && t >= span.b) {
      // Keep the excess elapsed time, even across several missed cycles.
      const wrapped = span.a + ((t - span.b) % (span.b - span.a));
      seek(span.b - wrapped < 1e-9 ? span.a : wrapped);
      sync();
    } else seek(t);
    if (get().time >= end()) set({ playing: false });
    else frame = requestAnimationFrame(tick);
  }
  sync();
  frame = requestAnimationFrame(tick);
  return () => {
    cancelAnimationFrame(frame);
    audio.pause();
  };
}
