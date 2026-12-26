import { createElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { Dialogs } from "../src/Dialogs";
import { useEditor } from "../src/editor";
import { inspectMove, stageSettings } from "../src/formations";
import { sample, type Obstacle, type Point } from "../src/model";
import { ObstacleLayer } from "../src/ObstacleLayer";
import { RehearsalView } from "../src/RehearsalStage";
import { Mini } from "../src/shared";
import { stagePoints } from "../src/wings";

const piano: Obstacle = {
  id: "p", name: "Piano", kind: "prop", shape: "rect", x: 20, y: 30, width: 10, height: 20,
};
const pit: Obstacle = {
  id: "z", name: "Pit <edge>", kind: "zone", shape: "ellipse", x: 50, y: 80, width: 20, height: 10,
};
const obstacles = [piano, pit];
const count = (html: string, pattern: RegExp) => html.match(pattern)?.length ?? 0;
const layer = (props: Parameters<typeof ObstacleLayer>[0]) =>
  renderToStaticMarkup(createElement(ObstacleLayer, props));

test("the layer names each object and tells props from zones", () => {
  const html = layer({ obstacles });
  expect(html).toContain('class="obstacle prop rect" style="--x:20;--y:30;--w:10;--h:20"');
  expect(html).toContain('class="obstacle zone ellipse"');
  expect(html).toContain('aria-label="Piano, prop"');
  expect(html).toContain('aria-label="Pit &lt;edge&gt;, restricted zone"');
  expect(count(html, /class="obstacleName/g)).toBe(2);
  expect(html).not.toMatch(/<button|tabindex/i);
  expect(layer({})).toBe("");
  expect(layer({ obstacles: [] })).toBe("");
});

test("mirroring moves objects across the center line", () => {
  const html = layer({ obstacles, mirrored: true });
  expect(count(html, /--x:80;--y:30/g)).toBe(2);
  expect(piano.x).toBe(20);
});

test("rehearsal shows objects below the dancers, mirrored with them", () => {
  const render = (mirrored: boolean) =>
    renderToStaticMarkup(
      createElement(RehearsalView, {
        data: { ...sample(), obstacles },
        index: 0,
        progress: 0,
        mirrored,
        focus: null,
        onFocus: () => {},
      }),
    );
  const html = render(false);
  expect(html.indexOf("obstacleLayer")).toBeGreaterThan(html.indexOf("rehearsalFloor"));
  expect(html.indexOf("obstacleLayer")).toBeLessThan(html.indexOf("rehearsalDancer"));
  expect(html).toContain("--x:20;");
  expect(render(true)).toContain("--x:80;");
});

test("thumbnails draw objects before dancers and without names", () => {
  const data = { ...sample(), obstacles, stage: { width: 10, depth: 5, speed: 2, spacing: 1 } };
  const html = renderToStaticMarkup(
    createElement(Mini, { data, points: data.forms[0].points }),
  );
  expect(html).toContain('<rect x="15" y="10" width="10" height="10"');
  expect(html).toContain('<ellipse cx="50" cy="40" rx="10" ry="2.5"');
  expect(html.indexOf("<ellipse")).toBeLessThan(html.indexOf("<circle"));
  expect(count(html, /<circle/g)).toBe(8);
  expect(html).not.toContain("Piano");
});

test("thumbnails show the background between the floor and the objects", () => {
  const data = { ...sample(), obstacles },
    draw = (fit?: "contain" | "cover" | "fill") =>
      renderToStaticMarkup(
        createElement(Mini, {
          data: fit
            ? { ...data, background: { src: "data:image/png;base64,AA", opacity: 0.4, fit } }
            : data,
          points: data.forms[0].points,
        }),
      );
  expect(draw()).not.toMatch(/<image|undefined/);
  const html = draw("contain");
  expect(html).toMatch(/<image href="data:image\/png;base64,AA" width="100" height="70"/);
  expect(html).toContain('preserveAspectRatio="xMidYMid meet" opacity="0.4"');
  expect(html.indexOf("<image")).toBeGreaterThan(html.indexOf("var(--floor)"));
  expect(html.indexOf("<image")).toBeLessThan(html.indexOf("<ellipse"));
  expect(draw("cover")).toContain('preserveAspectRatio="xMidYMid slice"');
  expect(draw("fill")).toContain('preserveAspectRatio="none"');
});

// The first dancer stands in the pit, the second crosses the piano.
function routine() {
  const data = { ...sample(), obstacles };
  data.forms = data.forms.slice(0, 2);
  const [from, to] = data.forms;
  from.points = from.points.map((_, i): Point => [90, 5 + i * 12]);
  to.points = structuredClone(from.points);
  from.points[0] = to.points[0] = [50, 80];
  from.points[1] = [5, 30];
  to.points[1] = [35, 30];
  Object.assign(from, { duration: 8, travel: 4 });
  const findings = data.forms.map((form, i) => {
    const next = data.forms[i + 1];
    return inspectMove(
      stagePoints(form), next && stagePoints(next), form.travel,
      stageSettings(data), form.controls, form.timings, obstacles,
    ).issues.filter((issue) => issue.kind === "obstacle");
  });
  return { data, findings };
}

test("the report names the object, its kind and the moment", () => {
  const { data, findings } = routine();
  Object.assign(useEditor.getInitialState(), { data, panel: "quality" });
  const html = renderToStaticMarkup(createElement(Dialogs, { findings }));
  expect(html).toContain("Pit &lt;edge&gt; (restricted zone)");
  expect(html).toContain("Center is inside this restricted zone at the start of the formation.");
  expect(html).toContain("Piano (prop)");
  // The near edge is a third of the way there.
  expect(html).toContain("Center reaches this prop 1.33 s into travel.");
  expect(html).toContain("checked against the center of each dancer only");
  expect(html).not.toContain("0.00 m");
  // Standing in the pit in the last formation leads nowhere.
  expect(count(html, / → /g)).toBe(1);
  data.obstacles = [];
  expect(renderToStaticMarkup(createElement(Dialogs, { findings: [[], []] }))).not.toContain(
    "checked against",
  );
});

test("an obstacle warning jumps to the contact, or to the formation's start", () => {
  const { data, findings } = routine();
  Object.assign(useEditor.getInitialState(), { data, panel: "quality" });
  // The hooks need a render, but the buttons come from the dialog's own tree.
  const buttons: Record<string, unknown>[] = [];
  const collect = (node: ReactNode): void => {
    if (Array.isArray(node)) return node.forEach(collect);
    const props = (node as ReactElement<Record<string, unknown>> | null)?.props;
    if (!props) return;
    if (String(props.className).startsWith("finding")) buttons.push(props);
    else collect(props.children as ReactNode);
  };
  const Probe = () => {
    const quality = Dialogs({ findings }) as ReactElement<{ findings: typeof findings }>;
    collect((quality.type as (props: object) => ReactNode)(quality.props));
    return null;
  };
  renderToStaticMarkup(createElement(Probe));
  expect(buttons).toHaveLength(3);
  const jump = (n: number) => {
    (buttons[n].onClick as () => void)();
    const { index, time, paths, highlight, panel } = useEditor.getState();
    return { index, time: Number(time.toFixed(3)), paths, highlight, panel };
  };
  expect(jump(0)).toEqual({ index: 0, time: 0, paths: false, highlight: [0], panel: null });
  // Travel starts at 4 s and lasts 4 s.
  expect(jump(1)).toEqual({ index: 0, time: 5.333, paths: true, highlight: [1], panel: null });
  expect(jump(2)).toEqual({ index: 1, time: 8, paths: false, highlight: [0], panel: null });
});
