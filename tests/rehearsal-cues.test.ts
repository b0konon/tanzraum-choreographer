import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, expect, test, vi } from "vitest";
import { set, useEditor } from "../src/editor";
import { sample, type StepCue } from "../src/model";

// The player and theme touch the browser as soon as they load.
vi.stubGlobal("Audio", class {});
let view: typeof import("../src/RehearsalCues"),
  page: typeof import("../src/RehearsalView");
beforeAll(async () => {
  view = await import("../src/RehearsalCues");
  page = await import("../src/RehearsalView");
});

const cue = (
  id: string,
  start: number,
  end: number,
  target: StepCue["target"] = "all",
): StepCue => ({ id, text: `Step ${id}`, start, end, target });
const cues = [
  cue("a", 2, 6),
  cue("b", 4, 8, { dancer: 0 }),
  cue("c", 10, 14, { group: "front" }),
  cue("d", 10, 12, { dancer: 1 }),
  cue("e", 20, 24),
];

/** Server rendering reads the store's initial state. */
function state(part: object = {}, list: StepCue[] | undefined = cues) {
  const next = {
    time: 0,
    index: 0,
    playing: false,
    loop: false,
    loopA: null,
    loopB: null,
    rangeLoop: false,
    ...part,
    data: {
      ...sample(),
      cues: list,
      groups: [{ id: "front", name: "Front row", members: [0, 2] }],
    },
  };
  Object.assign(useEditor.getInitialState(), next);
  set(next);
  return next.data;
}
beforeEach(() => void state());

const render = (focus: number | null = null) =>
  renderToStaticMarkup(createElement(view.RehearsalCues, { focus }));
const halves = (html: string) => {
  const at = html.indexOf('class="next');
  return [html.slice(0, at), html.slice(at)];
};
const ids = (list: StepCue[]) => list.map(({ id }) => id).join("");

test("shows current and upcoming cues with targets and timing", () => {
  state({ time: 5 });
  const [now, next] = halves(render());
  expect(now).toContain("2 cues");
  // The latest one is on top.
  expect(now.indexOf("Step b")).toBeLessThan(now.indexOf("Step a"));
  expect(now).toContain("Everyone");
  expect(now).toContain("1 s left");
  expect(now).toContain("0:02.0–0:06.0");
  expect(next).toContain("Front row");
  expect(next).toContain("Leo");
  expect(next).toContain("Next in 5 s · 2 cues");
  expect(next).not.toContain("Step e");
});

test("a single cue says who it is for next to when it is", () => {
  state({ time: 7 });
  const [now] = halves(render());
  expect(now).toContain("Now · Mia");
  expect(now).not.toMatch(/\d cues/);
  // Only a cue gets a card.
  expect(now).toContain('class="now on"');
  state({ time: 9 });
  expect(halves(render())[0]).toContain('class="now"');
});

test("long texts and overlaps get more room for the whole routine", () => {
  expect(view.needsRoom([cue("a", 0, 4), cue("b", 4, 8)])).toBe(false);
  expect(view.needsRoom([cue("b", 3, 8), cue("a", 0, 4)])).toBe(true);
  expect(view.needsRoom([cue("a", 0, 9), cue("b", 1, 2), cue("c", 3, 4)])).toBe(
    true,
  );
  expect(view.needsRoom([{ ...cue("a", 0, 4), text: "x".repeat(60) }])).toBe(
    true,
  );
});

test("a seek changes the cues at their exact boundaries", () => {
  state({ time: 6 });
  expect(halves(render())[0]).not.toContain("Step a");
  state({ time: 2 });
  expect(halves(render())[0]).toContain("Step a");
  state({ time: 24 });
  const [now, next] = halves(render());
  expect(now).toContain("No step cue");
  expect(next).toContain("Nothing else");
});

test("a highlighted dancer sees their own, group and full-cast cues", () => {
  state({ time: 5 });
  let [now, next] = halves(render(0));
  expect(now).toContain("Step a");
  expect(now).toContain("Step b");
  expect(next).toContain("Step c");
  expect(next).not.toContain("Step d");
  [now, next] = halves(render(1));
  expect(now).not.toContain("Step b");
  expect(next).toContain("Step d");
  expect(next).not.toContain("Step c");
  state({ time: 9 });
  expect(render(1)).toContain("No step cue for Leo");
  // Someone no longer in the cast doesn't hide anything.
  expect(render(99)).toContain("Step c");
});

test("a loop leads back to its first cues and hides those past its end", () => {
  const data = state(),
    span = { a: 3, b: 9 };
  let result = view.playbackCues(data, 8.5, 48, span);
  expect(ids(result.current)).toBe("");
  expect(ids(result.next)).toBe("a");
  expect(result.wait).toBeCloseTo(0.5);
  expect(result.repeats).toBe(true);
  // Still ahead in this pass.
  result = view.playbackCues(data, 3, 48, span);
  expect(ids(result.next)).toBe("b");
  expect(result.repeats).toBe(false);
  // The first cue may start after the loop does.
  result = view.playbackCues(data, 15, 48, { a: 9, b: 16 });
  expect(ids(result.next)).toBe("cd");
  expect(result.wait).toBeCloseTo(2);
  // Outside the loop the playhead decides.
  result = view.playbackCues(data, 9, 48, span);
  expect(ids(result.next)).toBe("cd");
});

test("a cue lasting the whole loop isn't also upcoming", () => {
  const data = state({}, [cue("a", 0, 20), cue("b", 25, 30)]),
    result = view.playbackCues(data, 5, 48, { a: 2, b: 8 });
  expect(ids(result.current)).toBe("a");
  expect(result.next).toEqual([]);
});

test("cues past the end of the timeline are never announced", () => {
  const data = state({}, [cue("a", 60, 64)]);
  expect(view.playbackCues(data, 5, 48).next).toEqual([]);
});

test("both kinds of loop reach the view", () => {
  // The first formation lasts eight seconds.
  state({ time: 7, loop: true });
  expect(halves(render())[1]).toContain("in 3 s, on repeat");
  state({ time: 15, loopA: 9, loopB: 16, rangeLoop: true });
  expect(halves(render())[1]).toContain("in 2 s, on repeat");
  state({ time: 15, loopA: 9, loopB: 16 });
  expect(halves(render())[1]).toContain("Step e");
});

test("formation notes stay, and nothing is added without cues", () => {
  const whole = () =>
      renderToStaticMarkup(
        createElement(page.RehearsalView, { onExit: () => {} }),
      ),
    { note } = sample().forms[0];
  state({ time: 5 });
  expect(whole()).toContain(note);
  expect(whole()).toContain("rehearseSteps");
  for (const list of [undefined, []]) {
    state({ time: 5 }, list as StepCue[]);
    if (!list) delete useEditor.getInitialState().data.cues;
    expect(render()).toBe("");
    expect(whole()).toContain(note);
    expect(whole()).not.toContain("rehearseSteps");
  }
});
