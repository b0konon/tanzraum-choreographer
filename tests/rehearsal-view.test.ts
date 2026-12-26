import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, expect, test, vi } from "vitest";
import { set, useEditor } from "../src/editor";
import { sample, type SongMarker } from "../src/model";

// The player and theme touch the browser as soon as they load.
vi.stubGlobal("Audio", class {});
let view: typeof import("../src/RehearsalView");
beforeAll(async () => {
  view = await import("../src/RehearsalView");
});

/** Server rendering reads the store's initial state. */
function state(part: object = {}, markers?: SongMarker[]) {
  const next = {
    time: 0,
    index: 0,
    playing: false,
    loop: false,
    loopA: null,
    loopB: null,
    rangeLoop: false,
    speed: 1,
    ...part,
    data: { ...sample(), markers },
  };
  Object.assign(useEditor.getInitialState(), next);
  set(next);
}
beforeEach(() => state());
const nothing = () => {};
const button = (html: string, id: string) =>
  html.match(new RegExp(`<button[^>]*id="${id}".*?</button>`, "s"))![0];

test("the cue counts down to the move, then to the next formation", () => {
  const data = sample(),
    [first, second] = data.forms,
    leave = first.duration - first.travel;
  expect(view.nextCue(data, 0, 0)).toBe(
    `${second.name} in ${Math.ceil(leave)} s`,
  );
  expect(view.nextCue(data, 0, leave - 0.2)).toBe(`${second.name} in 1 s`);
  expect(view.nextCue(data, 0, leave)).toBe(
    `Moving to ${second.name} · ${Math.ceil(first.travel)} s`,
  );
  expect(view.nextCue(data, data.forms.length - 1, 1e3)).toBe("Last formation");
  // Without travel time the hold runs right up to the change.
  first.travel = 0;
  expect(view.nextCue(data, 0, first.duration - 1)).toBe(`${second.name} in 1 s`);
});

test("the view shows the formation, its note and no editing tools", () => {
  const { forms } = sample();
  state({ index: 1, time: forms[0].duration });
  const html = renderToStaticMarkup(
    createElement(view.RehearsalView, { onExit: nothing }),
  );
  expect(html).toContain(forms[1].name);
  expect(html).toContain(`2 of ${forms.length}`);
  expect(button(html, "rehearseExit")).toContain("Exit rehearsal");
  expect(html).not.toMatch(/id="(edit|undo|add|cast|export|loopBar|markers)"/);
  expect(html).not.toMatch(/<input|<textarea|pencil/);
  // The status line waits until the screen can't be kept on.
  expect(html).toMatch(/class="rehearseProblem"[^>]*hidden/);
});

test("the play button also cancels a countdown", () => {
  const controls = (countdown: number | null) =>
    button(
      renderToStaticMarkup(
        createElement(view.RehearsalControls, {
          countdown,
          onPlay: nothing,
          tray: false,
          onTray: nothing,
        }),
      ),
      "rehearsePlay",
    );
  expect(controls(null)).toContain('aria-label="Play"');
  expect(controls(3)).toContain('aria-label="Cancel countdown"');
  state({ playing: true });
  expect(controls(null)).toContain('aria-label="Pause"');
});

test("sections jump and loop but can't be edited", () => {
  const chorus = { id: "c", name: "Chorus", start: 4, end: 9 };
  state({ loopA: 4, loopB: 9, rangeLoop: true }, [
    chorus,
    { id: "d", name: "Drop", start: 6 },
    { id: "e", name: "Encore", start: 900, end: 910 },
  ]);
  const html = renderToStaticMarkup(createElement(view.PassageTray)),
    rows = html.match(/<li.*?<\/li>/gs)!;
  expect(rows).toHaveLength(3);
  expect(rows[0]).toContain('class="looping"');
  expect(rows[0]).toMatch(/aria-label="Loop Chorus" aria-pressed="true"/);
  expect(rows[1]).not.toContain("Loop Drop");
  // Beyond the routine there is nothing to go to.
  expect(rows[2].match(/disabled=""/g)).toHaveLength(2);
  expect(html).not.toMatch(/Edit|Add|Delete/);
});

test("the seek bar keeps formations and the loop in scale", () => {
  const data = sample(),
    total = data.forms.reduce((sum, f) => sum + f.duration, 0);
  state({ loopA: total / 4, loopB: total / 2, time: total / 2 });
  const html = renderToStaticMarkup(createElement(view.SeekBar));
  expect(html).toContain('class="range off" style="left:25%;width:25%"');
  expect(html).toContain('class="needle" style="left:50%"');
  expect(html).toContain(`aria-valuemax="${total}"`);
});

test("screen problems are explained only while the option is on", () => {
  type Wake = ComponentProps<typeof view.RehearsalOptions>["session"];
  const say = (keepAwake: boolean, wakeStatus: Wake["wakeStatus"]) =>
    view.wakeProblem({ keepAwake, wakeStatus });
  expect(say(true, "active")).toBeNull();
  expect(say(true, "pending")).toBeNull();
  expect(say(false, "denied")).toBeNull();
  expect(say(true, "unavailable")).toContain("This browser");
  expect(say(true, "denied")).toContain("low power mode");
});

test("following a dancer counts down to their departure and arrival", () => {
  const data = sample();
  const [form, next] = data.forms;
  form.duration = 13;
  form.travel = 4;
  form.timings = [[0.5, 1]];
  expect(view.nextCue(data, 0, 9)).toBe(`Moving to ${next.name} · 4 s`);
  expect(view.nextCue(data, 0, 9, 0)).toBe(`${next.name} in 2 s`);
  expect(view.nextCue(data, 0, 11, 0)).toBe(`Moving to ${next.name} · 2 s`);
  form.timings = [[0.25, 0.75]];
  expect(view.nextCue(data, 0, 10, 0)).toBe(`Moving to ${next.name} · 2 s`);
  expect(view.nextCue(data, 0, 12, 0)).toBe(`Hold for ${next.name} · 1 s`);
  next.points[0] = form.points[0];
  expect(view.nextCue(data, 0, 10, 0)).toBe(`${next.name} in 3 s`);
  next.wings = ["left"];
  expect(view.nextCue(data, 0, 10, 0)).toBe(`Moving to ${next.name} · 2 s`);
  form.wings = ["right"];
  expect(view.nextCue(data, 0, 10, 0)).toBe(`${next.name} in 3 s`);
});

test("options show what is chosen and switched on", () => {
  type Wake = ComponentProps<typeof view.RehearsalOptions>["session"];
  const render = (session: Partial<Wake>, focus: number | null, mirrored = false) =>
    renderToStaticMarkup(
      createElement(view.RehearsalOptions, {
        session: { delay: 0, keepAwake: false, wakeStatus: "off", ...session } as Wake,
        focus,
        onFocus: nothing,
        mirrored,
        onMirror: nothing,
      }),
    );
  // One of the choices in a menu is always chosen.
  const bar = (html: string) => html.replace(/<div class="choices".*?<\/div>/g, "");
  const plain = bar(render({}, null));
  expect(plain).not.toMatch(/rehearsePick on|aria-pressed="true"/);
  for (const word of ["Everyone", "View", "Mirror", "Countdown", "Stay awake"])
    expect(plain).toContain(`>${word}</span>`);
  const html = bar(render({ delay: 5, keepAwake: true, wakeStatus: "active" }, 1, true));
  expect(html.match(/rehearsePick on/g)).toHaveLength(2);
  expect(html.match(/aria-pressed="true"/g)).toHaveLength(2);
  expect(html).toContain(`>${sample().dancers[1].name}</span>`);
  expect(html).toContain(">5 s</span>");
});

test("the seek bar shows every move, except out of the last formation", () => {
  const { forms } = sample(),
    html = renderToStaticMarkup(createElement(view.SeekBar));
  expect(html.match(/<i style/g)).toHaveLength(forms.length - 1);
  expect(html).toContain(`<i style="width:${(100 * forms[0].travel) / forms[0].duration}%"`);
});
