import { createElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { directions, sample, type Point } from "../src/model";
import { useEditor } from "../src/editor";
import { pathPoint } from "../src/paths";
import {
  cuedDancers,
  dancerPlace,
  mirrorFacing,
  pathAhead,
  RehearsalStage,
  RehearsalView,
} from "../src/RehearsalStage";
import { readLook } from "../src/rehearsalLook";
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

test("the view decides on paths, grid and ghosts", () => {
  const look = { paths: "moving", grid: true, ghosts: "off" } as const,
    lines = (html: string) => count(html, /<path /g);
  expect(lines(render({ look }))).toBe(0);
  const moving = lines(render({ look, progress: 0.5 }));
  expect(moving).toBeGreaterThan(0);
  expect(lines(render({ look: { ...look, paths: "off" }, progress: 0.5 }))).toBe(0);
  const always = { ...look, paths: "always" } as const;
  expect(lines(render({ look: always }))).toBe(moving);
  expect(lines(render({ look: always, index: sample().forms.length - 1 }))).toBe(0);

  expect(render({ look })).toContain("gridLines");
  expect(render({ look: { ...look, grid: false } })).not.toContain("gridLines");

  const ghosts = { ...look, ghosts: "both" } as const,
    { data } = routine();
  expect(count(render({ look }), /class="ghost /g)).toBe(0);
  const html = render({ data, look: ghosts, index: 1, mirrored: true, focus: 0 });
  expect(count(html, /class="ghost previous/g)).toBe(data.dancers.length - 2);
  expect(count(html, /class="ghost next/g)).toBe(data.dancers.length);
  expect(html).toContain(`class="ghost next" style="--dancer:${data.dancers[0].color};left:${100 - data.forms[2].points[0][0]}%`);
  expect(count(html, /class="ghost next faded"/g)).toBe(data.dancers.length - 1);
});

test("the view is remembered, whatever was saved", () => {
  const usual = readLook(null);
  expect(usual).toEqual({ paths: "moving", grid: true, ghosts: "off" });
  for (const broken of ["", "{", "3", '{"paths":"up","grid":1,"ghosts":"all"}'])
    expect(readLook(broken)).toEqual(usual);
  const own = { paths: "off", grid: false, ghosts: "next" } as const;
  expect(readLook(JSON.stringify(own))).toEqual(own);
});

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
    if (props["data-index"] === i)
      (props.onClick as (e: object) => void)({ detail: 0 });
    else press(props.children as ReactNode, i);
  };
  const pressIn = (props: Partial<Props>, i: number) =>
    renderToStaticMarkup(
      createElement(function Probe() {
        press(RehearsalView(view(props)), i);
        return null;
      }),
    );
  pressIn({ onFocus }, 3);
  pressIn({ onFocus, focus: 3 }, 3);
  pressIn({ onFocus, focus: 3 }, 0); // Waiting in a wing.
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

const numbers = (d: string) => d.match(/-?[\d.]+/g)!.map(Number);
test("the way ahead is the rest of the same curve, drawn from its end", () => {
  const from: Point = [10, 20],
    to: Point = [90, 60];
  for (const control of [null, [30, 95], [[20, 90], [80, 0]]] as const)
    for (const t of [0.2, 0.7]) {
      const [x, y, ...rest] = numbers(pathAhead(from, to, control as never, t));
      expect([x, y]).toEqual(to);
      const end = rest.splice(-2) as Point,
        bend = rest.length > 2 ? [rest.slice(0, 2), rest.slice(2)] : rest,
        here = pathPoint(from, to, control as never, t);
      expect(end[0]).toBeCloseTo(here[0]);
      expect(end[1]).toBeCloseTo(here[1]);
      // Halfway along the drawn part is halfway between t and the end.
      const drawn = pathPoint(to, end, (rest.length ? bend : null) as never, 0.5),
        real = pathPoint(from, to, control as never, (1 + t) / 2);
      expect(drawn[0]).toBeCloseTo(real[0]);
      expect(drawn[1]).toBeCloseTo(real[1]);
    }
});

test("only dancers on their way get a line and a goal", () => {
  const { data, from, to } = routine();
  to.points[4] = [...from.points[4]];
  from.timings = from.points.map((_, i) => (i === 5 ? [0.5, 1] : null));
  const routes = (props: Partial<Props>) => {
    const html = render({ data, ...props });
    return [count(html, /<path/g), count(html, /<i class="[^"]*" style="[^"]*left/g) || count(html, /<i style="[^"]*left/g)];
  };
  expect(routes({ progress: 0 })).toEqual([0, 0]);
  expect(routes({ progress: 1 })).toEqual([0, 0]);
  // Of eight, 2 waits backstage, 4 stands still and 5 leaves later. 1 goes to
  // the wing, which has no room for a goal.
  expect(routes({ progress: 0.3 })).toEqual([5, 4]);
  expect(routes({ progress: 0.7 })).toEqual([6, 5]);
  const [x, y] = to.points[3];
  expect(render({ data, progress: 0.3 })).toContain(`left:${x}%;top:${y}%"></i>`);
  expect(render({ data, progress: 0.3, mirrored: true })).toContain(
    `left:${100 - x}%;top:${y}%"></i>`,
  );
  // The last formation leads nowhere.
  expect(routes({ index: data.forms.length - 1, progress: 0.5 })).toEqual([0, 0]);
});

test("a ring marks those a current cue is for, unless it is for all", () => {
  const data = sample(),
    cue = (id: string, target: "all" | { dancer: number } | { group: string }) => ({
      id, text: id, start: 2, end: 6, target,
    });
  data.groups = [{ id: "g", name: "Row", members: [5, 1] }];
  data.cues = [cue("a", "all"), cue("b", { dancer: 3 }), cue("c", { group: "g" })];
  expect(cuedDancers(data, 1)).toEqual([]);
  expect(cuedDancers(data, 2)).toEqual([1, 3, 5]);
  expect(cuedDancers(data, 6)).toEqual([]);
  // Someone followed only sees their own cues.
  expect(cuedDancers(data, 2, 5)).toEqual([1, 5]);
  expect(cuedDancers(data, 2, 0)).toEqual([]);
  data.cues = [cue("a", "all")];
  expect(cuedDancers(data, 2)).toEqual([]);
  const html = render({ data, cued: [1, 3] });
  expect(count(html, /<button[^>]* cued"/g)).toBe(2);
  expect(tag(html, 3)).toContain("cued");
});
