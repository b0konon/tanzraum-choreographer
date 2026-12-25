import { createElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { directions, sample, type Point } from "../src/model";
import { useEditor } from "../src/editor";
import { pathPoint } from "../src/paths";
import {
  dancerPlace,
  mirrorFacing,
  RehearsalStage,
  RehearsalView,
} from "../src/RehearsalStage";
import { setWing } from "../src/wings";

function routine() {
  const data = sample();
  const [from, to] = data.forms;
  // Dancer 0 enters, 1 leaves, 2 crosses backstage.
  setWing(from, [0, 2], "left");
  setWing(to, [1, 2], "right");
  return { data, from, to };
}
type Props = Parameters<typeof RehearsalView>[0];
const view = (props: Partial<Props> = {}): Props => ({
  data: routine().data,
  index: 0,
  progress: 0,
  mirrored: false,
  focus: null,
  onFocus: () => {},
  ...props,
});
const render = (props?: Partial<Props>) =>
  renderToStaticMarkup(createElement(RehearsalView, view(props)));
const count = (html: string, pattern: RegExp) => html.match(pattern)?.length ?? 0;
const tag = (html: string, i: number) =>
  html.match(new RegExp(`<button[^>]*data-index="${i}"[^>]*>`))![0];
const wing = (html: string, side: string) =>
  [
    ...html
      .split(`class="rehearsalWing ${side}"`)[1]
      .split(/class="rehearsal(?:Area|Wing) ?/)[0]
      .matchAll(/rehearsalName">(\w+)/g),
  ].map((m) => m[1]);

test("dancers follow their curve on their own clock", () => {
  const { from, to } = routine();
  from.controls = from.points.map((_, i) => (i === 3 ? [90, 5] : null));
  from.timings = from.points.map((_, i) => (i === 3 ? [0.5, 1] : null));
  const at = (progress: number) => dancerPlace(from, to, 3, progress).point;
  expect(at(0.4)).toEqual(from.points[3]);
  expect(at(0.75)).toEqual(pathPoint(from.points[3], to.points[3], [90, 5], 0.5));
  expect(at(1)).toEqual(to.points[3]);
  expect(dancerPlace(to, undefined, 3, 0).point).toEqual(to.points[3]);
});

test("entrances and exits pass through the wing they belong to", () => {
  const { from, to } = routine();
  const at = (i: number, progress: number) => {
    const { state, side } = dancerPlace(from, to, i, progress);
    return [state, side];
  };
  expect(at(0, 0)).toEqual(["waiting", "left"]);
  expect(at(0, 0.1)).toEqual(["entering", "left"]);
  expect(at(0, 0.9)).toEqual(["onstage", null]);
  expect(at(1, 0)).toEqual(["onstage", null]);
  expect(at(1, 0.9)).toEqual(["leaving", "right"]);
  expect(at(1, 1)).toEqual(["waiting", "right"]);
  // A backstage crossing never shows, and changes wings with the formation.
  for (const t of [0, 0.5, 1]) expect(at(2, t)).toEqual(["waiting", "left"]);
  expect(dancerPlace(to, undefined, 2, 0).side).toBe("right");
});

test("individual timing ends an exit early and delays an entrance", () => {
  const { from, to } = routine();
  from.timings = from.points.map((_, i) =>
    i === 0 ? [0.5, 1] : i === 1 ? [0, 0.5] : null,
  );
  expect(dancerPlace(from, to, 0, 0.5).state).toBe("waiting");
  expect(dancerPlace(from, to, 1, 0.5)).toMatchObject({
    state: "waiting",
    side: "right",
  });
});

test("mirroring swaps left and right only, for positions, wings and facing", () => {
  expect(directions.map(mirrorFacing)).toEqual([0, 315, 270, 225, 180, 135, 90, 45]);
  expect(mirrorFacing(null)).toBeNull();
  const { from, to } = routine();
  from.controls = from.points.map(() => [70, 20]);
  from.facing = from.points.map((_, i) => directions[i]);
  const flipped = { left: "right", right: "left" } as const;
  for (const t of [0, 0.1, 0.6, 1])
    from.points.forEach((_, i) => {
      const plain = dancerPlace(from, to, i, t),
        mirror = dancerPlace(from, to, i, t, true);
      expect(mirror).toEqual({
        point: [100 - plain.point[0], plain.point[1]],
        side: plain.side && flipped[plain.side],
        state: plain.state,
        facing: mirrorFacing(plain.facing),
      });
    });
});

test("every dancer appears once, on the floor or in the wing on that side", () => {
  const { data } = routine();
  for (const progress of [0, 0.3, 1])
    expect(count(render({ data, progress }), /<button/g)).toBe(8);
  const html = render({ data });
  expect([wing(html, "left"), wing(html, "right")]).toEqual([["Mia", "Zoe"], []]);
  const mirror = render({ data, mirrored: true });
  expect([wing(mirror, "left"), wing(mirror, "right")]).toEqual([[], ["Mia", "Zoe"]]);
  expect(tag(mirror, 1)).toContain("left:12%;top:13%");
  // Without entrances, the floor gets the full width.
  expect(render({ data: sample() })).not.toContain("rehearsalWing");
});

test("the floor keeps the stage's proportions and turns markers, not letters", () => {
  const { data, from } = routine();
  data.stage = { width: 12, depth: 5, speed: 2, spacing: 1 };
  from.facing = from.points.map((_, i) => (i === 1 ? 90 : null));
  const html = render({ data, mirrored: true });
  expect(html).toContain("--ratio:2.4");
  expect(html).toContain('style="transform:rotate(270deg)"></i>L</span>');
  expect(tag(html, 1)).toContain("Leo, facing screen left");
  expect(count(html, /rotate|scale/g)).toBe(1);
});

test("the chosen dancer stands out and a wait offstage is announced", () => {
  const onstage = render({ focus: 3 });
  expect(tag(onstage, 3)).toContain('aria-pressed="true"');
  expect(tag(onstage, 3)).not.toContain("dimmed");
  expect(count(onstage, /<button[^>]* dimmed"/g)).toBe(7);
  expect(onstage).toContain('role="status"></div>');
  const waiting = render({ focus: 0 });
  expect(waiting).toContain("<b>Mia</b><span> is waiting in the left wing</span>");
  expect(render({ focus: 0, mirrored: true })).toContain("waiting in the right wing");
  expect(render({ focus: 0, progress: 0.1 })).toContain("entering from the left wing");
  expect(render({ focus: 1, progress: 0.9 })).toContain("leaving to the right wing");
  // A removed dancer leaves nobody dimmed.
  for (const focus of [null, 20])
    expect(render({ focus })).not.toMatch(/dimmed|aria-pressed="true"/);
});

test("tapping chooses a dancer, and tapping again shows everyone", () => {
  const onFocus = vi.fn();
  const press = (node: ReactNode, i: number): void => {
    if (Array.isArray(node)) return node.forEach((child) => press(child, i));
    const props = (node as ReactElement<Record<string, unknown>> | null)?.props;
    if (!props) return;
    if (props["data-index"] === i) (props.onClick as () => void)();
    else press(props.children as ReactNode, i);
  };
  press(RehearsalView(view({ onFocus })), 3);
  press(RehearsalView(view({ onFocus, focus: 3 })), 3);
  press(RehearsalView(view({ onFocus, focus: 3 })), 0); // Waiting in a wing.
  expect(onFocus.mock.calls).toEqual([[3], [null], [0]]);
});

test("the connected stage opens on the editor's current formation", () => {
  useEditor.getInitialState().data = sample();
  const html = renderToStaticMarkup(
    createElement(RehearsalStage, { mirrored: false, focus: null, onFocus: () => {} }),
  );
  expect(count(html, /class="rehearsalDancer"/g)).toBe(8);
  expect(tag(html, 0)).toContain("left:12%;top:13%");
});

test("S-curves carry dancers on stage, through the wings and mirrored", () => {
  const { from, to } = routine();
  const bends: [Point, Point] = [[30, 90], [70, 5]];
  from.controls = from.points.map(() => bends);
  const at = (i: number, t: number, mirrored = false) =>
    dancerPlace(from, to, i, t, mirrored).point;
  expect(at(3, 0.25)).toEqual(pathPoint(from.points[3], to.points[3], bends, 0.25));
  // Mia enters from the left wing and Leo leaves to the right one.
  expect(at(0, 0.25)).toEqual(pathPoint([-10, from.points[0][1]], to.points[0], bends, 0.25));
  expect(at(1, 0.75)).toEqual(pathPoint(from.points[1], [110, to.points[1][1]], bends, 0.75));
  const [x, y] = at(3, 0.6);
  expect(at(3, 0.6, true)).toEqual([100 - x, y]);
});

test("the background sits below the dancers and out of the way", () => {
  const { data } = routine();
  expect(render({ data })).not.toMatch(/<img|rehearsalBackdrop/);
  data.background = { src: "data:image/png;base64,AA", opacity: 0.4, fit: "cover" };
  const html = render({ data });
  expect(html).toContain('<div class="rehearsalBackdrop" aria-hidden="true"><img');
  expect(html).toMatch(/<img[^>]*alt="" draggable="false" style="object-fit:cover;opacity:0.4"/);
  expect(html.indexOf("rehearsalBackdrop")).toBeLessThan(html.indexOf("rehearsalDancer"));
  // The stylesheet turns the image over inside a mirrored floor.
  expect(render({ data, mirrored: true })).toMatch(
    /class="rehearsalFloor mirrored"[^>]*><div class="rehearsalBackdrop"/,
  );
});
