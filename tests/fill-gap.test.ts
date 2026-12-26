import "fake-indexeddb/auto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, test } from "vitest";
import { DeletedNotice, deleteFormation, useNews } from "../src/DeleteTools";
import {
  end,
  get,
  historyStep,
  init,
  seek,
  select,
  set,
  start,
  useEditor,
} from "../src/editor";
import { planGap } from "../src/fillGap";
import { sample, type Formation, type Routine } from "../src/model";
import { library, validateRoutine } from "../src/storage";

const track = new File(["song"], "song.mp3", { type: "audio/mpeg" });

/** Formations of [duration, travel] with a curve and a timing on each move. */
function routine(times: [number, number][]): Routine {
  const data = sample();
  data.forms = times.map(([duration, travel], i) => ({
    ...structuredClone(data.forms[i % 6]),
    name: "F" + i,
    duration,
    travel,
    controls: data.dancers.map((_, k) => (k % 2 ? null : [40 + i, k])),
    timings: data.dancers.map((_, k) => (k % 3 ? null : [0.1, 0.9])),
  }));
  return data;
}
async function load(times: [number, number][], song: File | null = track) {
  await library.create({ data: routine(times), track: song });
  await init();
}
const notice = () => {
  Object.assign(useEditor.getInitialState(), get());
  Object.assign(useNews.getInitialState(), useNews.getState());
  return renderToStaticMarkup(createElement(DeletedNotice));
};
/** Start times by formation name. */
const starts = (forms = get().data.forms) =>
  Object.fromEntries(
    forms.map((f, i) => [f.name, start(i, { ...get().data, forms })]),
  );
const plain = (forms: Formation[]) =>
  forms.map((f) => [f.name, f.duration, f.travel]);

beforeEach(() => load([[8, 3], [6, 2], [7, 1.5], [9, 4], [5, 0]]));

test("a middle formation leaves its time and travel to the one before", () => {
  const { data } = get();
  select(2);
  deleteFormation();
  const { forms } = get().data;
  expect(plain(forms)).toEqual([
    ["F0", 8, 3],
    ["F1", 13, 1.5],
    ["F3", 9, 4],
    ["F4", 5, 0],
  ]);
  // Only the changed move is reset.
  expect(forms[1]).not.toHaveProperty("controls");
  expect(forms[1]).not.toHaveProperty("timings");
  expect([forms[0], forms[2], forms[3]]).toEqual([
    data.forms[0],
    data.forms[3],
    data.forms[4],
  ]);
  expect(notice()).toContain(
    "Deleted “F2”. “F1” now lasts longer, so later formations stay in time.",
  );
});

test("after the first formation, the next one starts at 0 and keeps its move", () => {
  const { data } = get();
  seek(3);
  deleteFormation();
  const { forms } = get().data;
  expect(forms).toEqual([
    { ...data.forms[1], duration: 14 },
    ...data.forms.slice(2),
  ]);
  expect(get()).toMatchObject({ index: 0, time: 3 });
  expect(notice()).toContain("“F1” now lasts longer, so later");
});

test("the last formation only shortens the routine", () => {
  const { data } = get();
  select(4);
  deleteFormation();
  expect(plain(get().data.forms)).toEqual(plain(data.forms.slice(0, 4)));
  expect(get()).toMatchObject({ index: 3, time: 21 });
  expect(notice()).toContain("Deleted “F4”.</span>");
});

test("two formations", async () => {
  await load([[8, 3], [6, 2]]);
  select(0);
  deleteFormation();
  expect(plain(get().data.forms)).toEqual([["F1", 14, 2]]);
  expect(notice()).toContain("Deleted “F0”. “F1” now lasts longer.</span>");
  historyStep();
  select(1);
  deleteFormation();
  expect(plain(get().data.forms)).toEqual([["F0", 8, 3]]);
});

test("without a song, later formations move earlier", async () => {
  await load([[8, 3], [6, 2], [7, 1.5]], null);
  select(1);
  deleteFormation();
  expect(plain(get().data.forms)).toEqual([["F0", 8, 3], ["F2", 7, 1.5]]);
  expect(get()).toMatchObject({ index: 1, time: 8 });
  expect(notice()).toContain("Deleted “F1”.</span>");
});

test("no travel, and travel longer than the previous formation", async () => {
  await load([[1, 1], [12, 12], [4, 0], [8, 2]]);
  select(1);
  deleteFormation();
  expect(plain(get().data.forms)[0]).toEqual(["F0", 13, 12]);
  select(1);
  deleteFormation();
  expect(plain(get().data.forms)).toEqual([["F0", 17, 0], ["F3", 8, 2]]);
  expect(() => validateRoutine(get().data)).not.toThrow();
});

test("the playhead stays, and undo and redo take one step", () => {
  const { data } = get();
  seek(17.3);
  set({ playing: true });
  deleteFormation();
  const after = get().data;
  expect(get()).toMatchObject({ index: 1, time: 17.3, playing: false });
  expect(get().past).toHaveLength(1);
  historyStep();
  expect(get().data).toEqual(data);
  expect(get()).toMatchObject({ index: 2, time: 17.3, past: [] });
  historyStep(true);
  expect(get().data).toEqual(after);
  expect(get()).toMatchObject({ index: 1, time: 17.3 });
});

test("a loop up to the end of the routine survives", async () => {
  await load([[0.7, 0], [0.1, 0], [0.2, 0], [5.3, 0]]);
  const loop = { loopA: 0.8, loopB: end(), rangeLoop: true };
  set(loop);
  for (const i of [1, 0]) {
    select(i);
    deleteFormation();
    expect(get()).toMatchObject(loop);
  }
});

test("fractional durations never drift, shorten or turn invalid", () => {
  let seed = 7;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let run = 0; run < 3000; run++) {
    // Tenths from dragging, or any value from snapping to a count.
    const time = () =>
      run % 2 ? 0.1 + random() * 20 : Math.ceil(random() * 200) / 10;
    let { forms } = routine(
      Array.from({ length: 7 }, () => {
        const duration = time();
        return [duration, run % 3 ? duration * random() : duration];
      }),
    );
    const before = starts(forms),
      total = start(7, { ...get().data, forms });
    while (forms.length > 2) {
      const i = Math.floor(random() * (forms.length - 1)),
        plan = planGap(forms, i)!;
      expect(plan.short).toBe(false);
      expect(plan.travel).toBeLessThanOrEqual(plan.duration);
      forms = forms
        .map((f, k) =>
          k === plan.index
            ? { ...f, duration: plan.duration, travel: plan.travel }
            : f,
        )
        .filter((_, k) => k !== i);
      const now = starts(forms);
      forms.slice(1).forEach(({ name }) => {
        if (i || name !== forms[0].name)
          expect(Math.abs(now[name] - before[name])).toBeLessThan(1e-9);
      });
      const sum = start(forms.length, { ...get().data, forms });
      expect(sum).toBeGreaterThanOrEqual(total);
      expect(sum - total).toBeLessThan(1e-9);
    }
  }
  // 3000 routines take a while on a busy computer.
}, 30_000);

test("0.1 + 0.2 reads 0.3 when nothing is lost by it", () => {
  const { forms } = routine([[8, 0], [2.4, 0], [1.2, 0], [5, 0]]);
  expect(2.4 + 1.2).not.toBe(3.6);
  expect(planGap(forms, 2)!.duration).toBe(3.6);
});

test("an hour is the limit, and the message says what that means", async () => {
  await load([[3000, 3], [900, 800], [8, 2], [5, 0]]);
  select(1);
  deleteFormation();
  expect(plain(get().data.forms)[0]).toEqual(["F0", 3600, 800]);
  expect(() => validateRoutine(get().data)).not.toThrow();
  expect(notice()).toContain(
    "“F0” now lasts one hour, the maximum, so later formations start earlier.",
  );
  const exact = routine([[3000, 3], [600, 0], [8, 2]]).forms;
  expect(planGap(exact, 1)).toMatchObject({ duration: 3600, short: false });
});
