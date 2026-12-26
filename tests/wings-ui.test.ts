import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { defaultStage } from "../src/formations";
import { GhostLayer } from "../src/GhostPositions";
import { sample, type Formation } from "../src/model";
import { PathBar, PathLayer } from "../src/PathTools";
import { movable, onStage, setLocked, staysOff, unlocked } from "../src/selection";
import { WingPicker, WingPlaces } from "../src/SelectionTools";
import { Mini } from "../src/shared";
import { WingDock } from "../src/WingDock";
import { setWing, stagePoints } from "../src/wings";

const none = () => {};
function routine() {
  const data = sample();
  const [from, to] = data.forms;
  // Dancer 0 enters, 1 leaves, 2 crosses backstage.
  setWing(from, [0, 2], "left");
  setWing(to, [1, 2], "right");
  return { data, from, to, dancers: data.dancers };
}
const count = (html: string, pattern: RegExp) => html.match(pattern)?.length ?? 0;

test("position tools skip waiting dancers but locks still reach them", () => {
  const { from } = routine();
  setLocked(from, [2, 3], true);
  expect(onStage(from)).toEqual([1, 3, 4, 5, 6, 7]);
  expect(movable(from, [0, 1, 2, 3])).toEqual([1]);
  expect(unlocked(from, [0, 1, 2, 3])).toEqual([0, 1]);
});

test("only a dancer waiting at both ends stays off, even across wings", () => {
  const { data, from, to } = routine();
  expect([0, 1, 2, 3].map((i) => staysOff(from, to, i))).toEqual([
    false,
    false,
    true,
    false,
  ]);
  expect(staysOff(from, undefined, 0)).toBe(true);
  expect(staysOff(data.forms[3], undefined, 0)).toBe(false);
});

test("thumbnails and ghosts leave waiting dancers out", () => {
  const { data, from, dancers } = routine();
  const { points, wings } = from;
  const thumb = renderToStaticMarkup(createElement(Mini, { data, points, wings }));
  expect(count(thumb, /<circle/g)).toBe(6);
  expect(thumb).not.toContain('data-index="0"');
  const ghosts = renderToStaticMarkup(
    createElement(GhostLayer, {
      frames: [{ side: "previous", form: from }],
      dancers,
      initials: dancers.map(({ name }) => name[0]),
    }),
  );
  expect(count(ghosts, /class="ghost previous"/g)).toBe(6);
});

test("paths reach the wings and skip a crossing backstage", () => {
  const { from, to, dancers } = routine();
  const html = renderToStaticMarkup(
    createElement(PathLayer, {
      points: stagePoints(from),
      next: stagePoints(to),
      controls: undefined,
      dancers,
      hidden: (i) => staysOff(from, to, i),
    }),
  );
  expect(count(html, /<path/g)).toBe(7);
  expect(html).toContain(`M-10 ${from.points[0][1]}L`);
  expect(html).toContain(`110 ${to.points[1][1]}`);
});

test("the path bar measures entrances and explains a backstage crossing", () => {
  const { from, to, dancers } = routine();
  const bar = (who: number) =>
    renderToStaticMarkup(
      createElement(PathBar, {
        form: from,
        next: to,
        controls: undefined,
        points: stagePoints(from),
        dancers,
        stage: defaultStage,
        who,
        onPick: none,
        onReset: none,
        onHide: none,
        onDone: none,
      }),
    );
  const [x, y] = to.points[0];
  const length = Math.hypot((x + 10) / 10, ((y - from.points[0][1]) * 7) / 100);
  expect(bar(0)).toContain(length.toFixed(2) + " m");
  expect(bar(2)).toContain("Offstage for the whole move");
  expect(bar(2)).toContain("Zoe (offstage)");
});

const dock = (form: Formation, next: Formation, side: "left" | "right", moving = false) =>
  renderToStaticMarkup(
    createElement(WingDock, {
      side,
      form,
      next,
      dancers: sample().dancers,
      entered: () => moving,
      chosen: [0],
      disabled: false,
      onPick: none,
      onPickAll: none,
    }),
  );

test("each dock names who waits there from upstage to downstage", () => {
  const { from, to } = routine();
  setLocked(from, [2], true);
  const left = dock(from, to, "left");
  expect([...left.matchAll(/wingDancerName">(\w+)/g)].map((m) => m[1])).toEqual([
    "Mia",
    "Zoe",
  ]);
  expect(left).toContain("Left wing, 2 waiting");
  expect(left).toContain("Zoe, waiting in the left wing, position locked");
  expect(count(left, /aria-pressed="true"/g)).toBe(1);
  expect(count(dock(from, to, "right"), /class="wingDancer/g)).toBe(0);
  const moving = dock(from, to, "left", true);
  expect(count(moving, /class="wingDancer entering"/g)).toBe(1);
  expect(moving).toContain("Mia, entering from the left wing");
});

test("the wing picker marks the current place and needs an unlocked dancer", () => {
  const { from } = routine();
  const picker = (ids: number[]) =>
    renderToStaticMarkup(createElement(WingPicker, { form: from, ids, disabled: false }));
  const places = (ids: number[]) =>
    renderToStaticMarkup(
      createElement(WingPlaces, { form: from, ids, onDone: () => {} }),
    );
  const place = (html: string, wing: string) =>
    html.match(new RegExp(`<button[^>]*data-wing="${wing}"[^>]*>`))![0];
  expect(place(places([0]), "left")).toContain('aria-pressed="true"');
  expect(place(places([0, 1]), "left")).toContain('aria-pressed="false"');
  setLocked(from, [0], true);
  expect(picker([0]).match(/<button[^>]*id="wings"[^>]*>/)![0]).toContain("disabled");
  expect(places([0, 1])).toContain("1 locked and staying put");
});
