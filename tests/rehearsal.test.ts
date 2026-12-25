import "fake-indexeddb/auto";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  changeTrack,
  edit,
  get,
  historyStep,
  init,
  listProjects,
  seek,
  set,
  switchProject,
} from "../src/editor";
import { sample } from "../src/model";
import { library } from "../src/storage";
import {
  canMarkB,
  clearRange,
  markA,
  markB,
  runPlayback,
  toggleFormationLoop,
  togglePlay,
  toggleRange,
} from "../src/rehearsal";

beforeEach(async () => {
  await library.create({ data: sample() });
  await init();
  set({ speed: 1, duration: 0 });
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await listProjects();
});

function range(a: number, b: number) {
  seek(a);
  markA();
  seek(b);
  markB();
}

test("B requires A and accepts exactly one tenth of a second", () => {
  markB();
  toggleRange();
  expect(get().rangeLoop).toBe(false);
  range(0.2, 0.29999);
  expect(canMarkB()).toBe(false);
  expect(get().loopB).toBeNull();
  seek(0.3);
  expect(canMarkB()).toBe(true);
  markB();
  expect(get()).toMatchObject({ loopA: 0.2, loopB: 0.3, rangeLoop: true });
  seek(0);
  markA();
  expect(get().loopB).toBe(0.3);
  seek(0.25);
  markA();
  expect(get()).toMatchObject({ loopA: 0.25, loopB: null, rangeLoop: false });
});

test("loop modes are exclusive and switching preserves both markers", () => {
  toggleFormationLoop();
  range(0, 17);
  expect(get()).toMatchObject({ loop: false, rangeLoop: true });
  toggleFormationLoop();
  expect(get()).toMatchObject({ loop: true, rangeLoop: false });
  toggleRange();
  expect(get()).toMatchObject({ loop: false, rangeLoop: true });
  toggleRange();
  expect(get()).toMatchObject({ loopA: 0, loopB: 17, rangeLoop: false });
  clearRange();
  expect(get()).toMatchObject({ loopA: null, loopB: null, rangeLoop: false });
});

test("pause allows free seeking, play resumes inside [A,B) and restarts outside", () => {
  range(3.125, 25);
  for (const [time, expected] of [
    [25, 3.125],
    [8, 8],
    [2, 3.125],
    [48, 3.125],
  ]) {
    seek(time);
    expect(get().time).toBe(time);
    togglePlay();
    expect(get().time).toBe(expected);
    togglePlay();
    expect(get().playing).toBe(false);
  }
});

test("shorter edits, history and media changes discard only out-of-bounds markers", () => {
  range(10, 48);
  edit((d) => {
    d.forms.pop();
  });
  expect(get()).toMatchObject({ loopA: 10, loopB: null, rangeLoop: false });
  historyStep();
  expect(get().loopB).toBeNull();
  range(41, 46);
  historyStep(true);
  expect(get()).toMatchObject({ loopA: null, loopB: null, rangeLoop: false });
  set({ duration: 60 });
  range(39, 55);
  set({ duration: 50 });
  expect(get()).toMatchObject({ loopA: 39, loopB: null, rangeLoop: false });
});

test("project and track changes reset loop state", async () => {
  const empty = { loopA: null, loopB: null, rangeLoop: false, loop: false };
  range(1, 2);
  changeTrack(null);
  expect(get()).toMatchObject(empty);
  range(3, 5);
  toggleFormationLoop();
  await switchProject(() => library.create({ data: sample() }));
  expect(get()).toMatchObject(empty);
});

function playback(duration = 0) {
  let tick: FrameRequestCallback;
  vi.spyOn(performance, "now").mockReturnValue(0);
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => {
    tick = fn;
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  const audio = {
    src: duration ? "blob:track" : "",
    duration,
    paused: true,
    playbackRate: 1,
    currentTime: 0,
    ended: false,
    async play() {
      this.paused = this.ended = false;
    },
    pause() {
      this.paused = true;
    },
  };
  togglePlay();
  const stop = runPlayback(audio as HTMLAudioElement);
  return { audio, stop, advance: (ms: number) => tick(ms) };
}

test.each([0.5, 1, 1.5])(
  "silent playback at %sx keeps excess time over multiple cycles",
  (speed) => {
    range(7.5, 48);
    set({ speed });
    const { advance, stop } = playback();
    advance(12000 / speed);
    expect(get()).toMatchObject({ index: 2, time: 19.5 });
    advance(81250 / speed);
    expect(get()).toMatchObject({ index: 0, time: 7.75, playing: true });
    stop();
  },
);

test.each([0.5, 1.5])(
  "music at %sx drives the clock and seeks to the wrapped position",
  (speed) => {
    range(6.125, 24.5);
    set({ speed });
    const { advance, audio, stop } = playback(48);
    expect(audio.playbackRate).toBe(speed);
    expect(audio.currentTime).toBe(6.125);
    audio.currentTime = 16;
    advance(16);
    expect(get().index).toBe(2);
    audio.currentTime = 24.625;
    advance(32);
    expect(get()).toMatchObject({ index: 0, time: 6.25, playing: true });
    expect(audio.currentTime).toBe(6.25);
    stop();
    expect(audio.paused).toBe(true);
  },
);

test("a silent tail loops back into the music", () => {
  range(7, 10);
  const { advance, audio, stop } = playback(8);
  audio.currentTime = 8;
  audio.ended = audio.paused = true;
  advance(1000);
  advance(3000);
  expect(get().time).toBe(7);
  expect(audio.currentTime).toBe(7);
  expect(audio.paused).toBe(false);
  stop();
});

test("short decimal loops land at A after an exact number of cycles", () => {
  range(0.1, 0.2);
  const { advance, stop } = playback();
  advance(500);
  expect(get().time).toBeCloseTo(0.1);
  stop();
});

test("enabling a saved range during playback outside it resyncs music", () => {
  range(9, 17);
  toggleRange();
  seek(1);
  const { audio, advance, stop } = playback(48);
  toggleRange();
  advance(16);
  expect(audio.currentTime).toBe(9);
  expect(get()).toMatchObject({ time: 9, index: 1 });
  stop();
});

test("formation mode wraps the selected formation and normal playback stops at the end", () => {
  seek(15.75);
  toggleFormationLoop();
  const { advance, stop } = playback();
  advance(500);
  expect(get()).toMatchObject({ time: 8.25, index: 1, playing: true });
  toggleFormationLoop();
  advance(40500);
  expect(get()).toMatchObject({ time: 48, playing: false });
  stop();
});

test("the final audio timestamp triggers a wrap even if the frame clock lags", () => {
  range(2, 48);
  const { audio, advance, stop } = playback(48);
  audio.currentTime = 47.98;
  advance(45980);
  audio.currentTime = 48;
  audio.ended = audio.paused = true;
  advance(45999);
  expect(get()).toMatchObject({ time: 2, playing: true, index: 0 });
  expect(audio.currentTime).toBe(2);
  expect(audio.paused).toBe(false);
  stop();
});
