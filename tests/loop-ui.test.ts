import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { useEditor } from "../src/editor";
import { LoopChoices, LoopControls } from "../src/LoopControls";
import { fitView } from "../src/timeline";
import { LoopMarks, loopView } from "../src/TimelineView";

const choices = (props: Partial<ComponentProps<typeof LoopChoices>>) =>
  renderToStaticMarkup(
    createElement(LoopChoices, {
      a: null,
      b: null,
      active: false,
      ready: false,
      ...props,
    }),
  );
const button = (html: string, id: string) =>
  html.match(new RegExp(`<button[^>]*id="${id}".*?</button>`, "s"))![0];

/** Server rendering reads the store's initial state. */
function control(state: object) {
  Object.assign(useEditor.getInitialState(), {
    loop: false,
    rangeLoop: false,
    index: 0,
    ...state,
  });
  return button(renderToStaticMarkup(createElement(LoopControls)), "abLoop");
}

test("one button says which loop is running", () => {
  const off = control({});
  expect(off).toMatch(/popoverTarget="abLoopMenu"/i);
  expect(off).toContain('aria-label="Loop, off"');
  expect(off).not.toMatch(/running|<b>/);
  const formation = control({ loop: true, index: 1 });
  expect(formation).toMatch(/class="[^"]*running/);
  expect(formation).toContain('aria-label="Loop, repeating formation 2"');
  const range = control({ rangeLoop: true });
  expect(range).toMatch(/class="[^"]*running/);
  expect(range).toContain('aria-label="A–B loop, on"');
  expect(range).toContain("<b>A–B</b>");
  control({});
});

test("the menu offers the formation or a part from A to B", () => {
  const html = choices({});
  expect(button(html, "loop")).toContain('title="Loop current formation"');
  for (const id of ["loop", "loopRange"])
    expect(button(html, id)).toContain('aria-pressed="false"');
  expect(html).toContain("Choose what to repeat.");
  // A and B only show up once they are wanted.
  expect(html).not.toMatch(/id="(loopA|loopB|loopToggle|loopClear)"/);
  const running = choices({ formation: true, a: 12, b: 14 });
  expect(button(running, "loop")).toContain('aria-pressed="true"');
  expect(button(running, "loopToggle")).toContain("Stop loop");
  expect(running).toContain("Repeating this formation");
  expect(running).not.toContain('id="loopA"');
});

test("the menu leads from A to B to a running loop", () => {
  const empty = choices({ chosen: true });
  expect(button(empty, "loopRange")).toContain('aria-pressed="true"');
  expect(empty).toContain("Set A where the loop starts.");
  expect(button(empty, "loopA")).toContain('aria-disabled="false"');
  expect(button(empty, "loopB")).toContain('aria-disabled="true"');
  expect(empty).not.toMatch(/id="(loopToggle|loopClear)"/);

  const started = choices({ a: 12.34, ready: true });
  expect(started).toContain("then set B.");
  expect(button(started, "loopA")).toContain("0:12.3");
  expect(button(started, "loopB")).toContain('aria-disabled="false"');
  expect(started).not.toContain('id="loopToggle"');
  expect(button(started, "loopClear")).toContain("Clear A and B");

  const running = choices({ a: 12.3, b: 18.6, active: true });
  expect(running).toContain("Repeating 6.3 s");
  expect(button(running, "loopB")).toContain("0:18.6");
  expect(button(running, "loopToggle")).toContain("Stop loop");
});

test("a loop that is off keeps both times and can start again", () => {
  const off = choices({ a: 12.3, b: 18.6 });
  expect(button(off, "loopA")).toContain("0:12.3");
  expect(button(off, "loopB")).toContain("0:18.6");
  expect(button(off, "loopToggle")).toContain("Start loop");
  // Too early to move B, but its time isn't dimmed like an empty one.
  expect(button(off, "loopB")).not.toContain("unset");
});

const marks = (props: Partial<ComponentProps<typeof LoopMarks>>) =>
  renderToStaticMarkup(
    createElement(LoopMarks, {
      a: 12,
      b: 24,
      active: true,
      view: fitView(48),
      ...props,
    }),
  );

test("markers follow the timeline's zoom", () => {
  expect(marks({})).toContain('class="band" style="left:25%;width:25%"');
  expect(marks({})).toContain('class="a" style="left:25%"');
  expect(marks({})).toContain('class="b" style="left:50%"');
  const zoomed = marks({ view: { start: 18, span: 12 } });
  // A is out of view, so the band runs in from the edge.
  expect(zoomed).toContain('style="left:0%;width:50%"');
  expect(zoomed).not.toContain('class="a"');
  expect(zoomed).toContain('class="b" style="left:50%"');
  expect(marks({ view: { start: 30, span: 12 } })).not.toMatch(/band|<b/);
  // The very ends of the routine still count as in view.
  const whole = marks({ a: 0, b: 48 });
  expect(whole).toContain('class="a" style="left:0%"');
  expect(whole).toContain('class="b" style="left:100%"');
});

test("markers tell a waiting A and a loop that is off from a running one", () => {
  const waiting = marks({ b: null, active: false });
  expect(waiting).toContain('class="a"');
  expect(waiting).not.toMatch(/band|class="b"/);
  expect(marks({ active: false })).toContain('class="band off"');
  expect(marks({ a: null, b: null, active: false })).not.toMatch(/band|<b/);
});

test("a playing loop that fits the view stays in one place", () => {
  const view = { start: 10, span: 10 };
  expect(loopView(view, 60, 10, 20)).toBeNull();
  expect(loopView(view, 60, 14, 22)).toEqual({ start: 13, span: 10 });
  expect(loopView(view, 60, 52, 60)).toEqual({ start: 50, span: 10 });
  // Too long to fit, so the view turns pages as usual.
  expect(loopView(view, 60, 10, 25)).toBeUndefined();
});
