import {
  useState,
  useEffect,
  useRef,
  useMemo,
  Fragment,
  type CSSProperties,
  type PointerEvent,
} from "react";
import {
  get,
  set,
  useEditor,
  historyStep,
  edit,
  select,
  open,
  start,
  clock,
  clamp,
} from "./editor";
import { Button, Icon, Mini, meters } from "./shared";
import { deviceTheme, preferredTheme } from "./theme";
import { inspectMove, stageSettings, metric } from "./formations";
import type { Point } from "./model";
import { Transport, togglePlay } from "./Transport";
import { Dialogs } from "./Dialogs";

function Header() {
  const title = useEditor((s) => s.data.title),
    status = useEditor((s) => s.status),
    undo = useEditor((s) => s.past.length),
    redo = useEditor((s) => s.future.length);
  const [theme, choose] = useState(preferredTheme),
    [system, systemTheme] = useState(deviceTheme.matches);
  const dark = theme ? theme === "dark" : system;
  useEffect(() => {
    deviceTheme.onchange = (e) => systemTheme(e.matches);
    return () => {
      deviceTheme.onchange = null;
    };
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }, [dark]);
  return (
    <header>
      <div className="brand">
        <svg
          width="35"
          height="35"
          viewBox="0 0 36 36"
          fill="none"
          stroke="#7050eb"
          strokeWidth="6"
          strokeLinecap="round"
        >
          <path d="M4 13L15 6M5 26L30 10M20 30L31 23" />
        </svg>
        <strong>Tanzraum</strong>
      </div>
      <Button id="project" onClick={() => open("project")}>
        <span>{title}</span>
        <Icon name="chevron-down" />
      </Button>
      <span
        id="saved"
        role="status"
        className={status === "Export to save" ? "failed" : ""}
      >
        {status === "Saved locally" && <Icon name="check" />}
        {status}
      </span>
      <div className="space" />
      <Button
        id="theme"
        title={dark ? "Switch to light mode" : "Switch to dark mode"}
        aria-label="Dark mode"
        aria-pressed={dark}
        symbol={dark ? "sun" : "moon"}
        onClick={() => {
          const value = dark ? "light" : "dark";
          choose(value);
          try {
            localStorage.setItem("tanzraum-theme", value);
          } catch {}
        }}
      />
      <Button
        id="undo"
        title="Undo"
        symbol="undo-2"
        disabled={!undo}
        onClick={() => historyStep()}
      />
      <Button
        id="redo"
        title="Redo"
        symbol="redo-2"
        disabled={!redo}
        onClick={() => historyStep(true)}
      />
      <Button
        className="primary"
        id="export"
        title="Export or share project"
        symbol="download"
        onClick={() => open("export")}
      >
        <span>Export</span>
      </Button>
    </header>
  );
}
function Sidebar() {
  const data = useEditor((s) => s.data),
    index = useEditor((s) => s.index);
  const selected = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    selected.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [index, data]);
  return (
    <aside>
      <div className="heading">
        Formations <small id="count">{data.forms.length}</small>
        <div className="space" />
        <Button
          id="add"
          title="Add formation"
          symbol="plus"
          onClick={() => open("add")}
        />
      </div>
      <div id="list">
        {data.forms.map((f, i) => (
          <Button
            key={i}
            className={"card" + (i === index ? " selected" : "")}
            data-index={i}
            onClick={() => select(i)}
            ref={i === index ? selected : null}
          >
            <Mini data={data} points={f.points} />
            <span>
              <b>{f.name}</b>
              <em>
                {clock(start(i, data))} · {f.duration}s
              </em>
            </span>
          </Button>
        ))}
      </div>
      <div className="addbox">
        <Button
          id="duplicate"
          symbol="copy"
          onClick={() =>
            edit((d, i) => {
              const copy = structuredClone(d.forms[i]);
              copy.name += " copy";
              d.forms.splice(i + 1, 0, copy);
            }, index + 1)
          }
        >
          Duplicate formation
        </Button>
      </div>
    </aside>
  );
}
type Drag = { id: number; i: number; x: number; y: number; point?: Point };
function Stage() {
  const data = useEditor((s) => s.data),
    index = useEditor((s) => s.index),
    paths = useEditor((s) => s.paths),
    highlight = useEditor((s) => s.highlight);
  const [plain, grid] = useState(false),
    [expanded, expand] = useState(false),
    [drag, setDrag] = useState<Drag | null>(null);
  const floor = useRef<HTMLDivElement>(null);
  const stage = stageSettings(data),
    { width, depth } = stage,
    longest = Math.max(width, depth),
    step = longest > 25 ? Math.ceil(longest / 20) : longest < 3 ? 0.25 : 1;
  const f = data.forms[index],
    next = data.forms[index + 1],
    travelStart = start(index, data) + f.duration - f.travel;
  const progress = useEditor((s) =>
    next && f.travel ? clamp((s.time - travelStart) / f.travel, 0, 1) : 0,
  );
  const warnings = useMemo(
    () =>
      data.forms.map(
        (form, i) =>
          inspectMove(
            form.points,
            data.forms[i + 1]?.points,
            form.travel,
            stageSettings(data),
          ).issues,
      ),
    [data],
  );
  const count = warnings.reduce((sum, w) => sum + w.length, 0);
  const move = (e: PointerEvent) => {
    if (
      !drag ||
      drag.id !== e.pointerId ||
      (!drag.point && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5)
    )
      return;
    if (!drag.point) select(index);
    const r = floor.current!.getBoundingClientRect();
    setDrag({
      ...drag,
      point: [
        clamp(((e.clientX - r.left) * 100) / r.width, 0, 100),
        clamp(((e.clientY - r.top) * 100) / r.height, 0, 100),
      ],
    });
  };
  const [dx, dy] = metric(drag?.point ?? [0, 0], stage);
  return (
    <>
      <section>
        <div className="tools">
          <output id="positionReadout" hidden={!drag?.point}>
            {meters(dx)} from left · {meters(depth - dy)} from front
          </output>
          <Button
            id="edit"
            title="Edit formation timing and notes"
            onClick={() => open("edit")}
          >
            <span>{f.name}</span>
            <Icon name="pencil" />
          </Button>
          <div className="space" />
          <Button
            id="suggest"
            title="Suggest next formation"
            symbol="sparkles"
            onClick={() => open("suggest")}
          >
            <span>Suggest</span>
          </Button>
          <Button id="cast" symbol="users-round" onClick={() => open("cast")}>
            <span>{data.dancers.length} Dancers</span>
          </Button>
          <div className="line" />
          <Button
            id="grid"
            className={plain ? "" : "active"}
            title={`Toggle grid (${step} m squares)`}
            symbol="grid-3x3"
            onClick={() => grid(!plain)}
          />
          <Button
            id="paths"
            title="Show paths to next formation"
            className={paths ? "active" : ""}
            symbol="route"
            onClick={() => set({ paths: !paths })}
          />
          <Button
            id="focusMode"
            title="Expand stage"
            symbol={expanded ? "minimize" : "maximize"}
            onClick={() => expand(document.body.classList.toggle("expanded"))}
          />
        </div>
        <div id="stageArea">
          <div
            id="stage"
            className={plain ? "plain" : ""}
            style={
              {
                "--ratio": width / depth,
                backgroundSize: `${(100 * step) / width}% ${(100 * step) / depth}%`,
              } as CSSProperties
            }
          >
            <div className="label back">Backstage</div>
            <div id="floor" ref={floor}>
              <svg id="routes" viewBox="0 0 100 100" preserveAspectRatio="none">
                {paths &&
                  next &&
                  f.points.map(([x, y], i) => (
                    <Fragment key={i}>
                      <line
                        x1={x}
                        y1={y}
                        x2={next.points[i][0]}
                        y2={next.points[i][1]}
                        stroke={data.dancers[i].color}
                        strokeWidth="2"
                        strokeDasharray="6 4"
                        vectorEffect="non-scaling-stroke"
                      />
                      <circle
                        cx={next.points[i][0]}
                        cy={next.points[i][1]}
                        r=".7"
                        fill={data.dancers[i].color}
                      />
                    </Fragment>
                  ))}
              </svg>
              <div id="people">
                {data.dancers.map((d, i) => {
                  const [x, y] =
                      drag?.i === i && drag.point ? drag.point : f.points[i],
                    [a, b] = next?.points[i] ?? [x, y];
                  return (
                    <Button
                      key={i}
                      className={
                        "person" + (highlight.includes(i) ? " flash" : "")
                      }
                      data-index={i}
                      style={{
                        backgroundColor: d.color,
                        left: x + (a - x) * progress + "%",
                        top: y + (b - y) * progress + "%",
                      }}
                      onPointerDown={(e) => {
                        if (drag || e.button !== 0) return;
                        set({ playing: false });
                        e.currentTarget.setPointerCapture(e.pointerId);
                        setDrag({
                          i,
                          id: e.pointerId,
                          x: e.clientX,
                          y: e.clientY,
                        });
                      }}
                      onPointerMove={move}
                      onPointerCancel={() => setDrag(null)}
                      onPointerUp={(e) => {
                        if (drag?.id !== e.pointerId) return;
                        const point = drag.point;
                        setDrag(null);
                        if (point)
                          edit((draft, k) => {
                            draft.forms[k].points[i] = point;
                          });
                        else open(i);
                      }}
                      onClick={(e) => {
                        if (!e.detail) open(i);
                      }}
                    >
                      {d.name[0]}
                      <span>{d.name}</span>
                    </Button>
                  );
                })}
              </div>
            </div>
            <div className="label front">Audience</div>
          </div>
        </div>
        <div className="stageInfo">
          <Button
            id="dimensions"
            title="Edit stage dimensions"
            symbol="settings-2"
            onClick={() => open("dimensions")}
          >
            <span>
              {width} × {depth} m
            </span>
          </Button>
          <Button id="notes" symbol="sticky-note" onClick={() => open("edit")}>
            <span>{f.note || "Add a rehearsal note"}</span>
          </Button>
          <Button
            id="quality"
            title="Check choreography"
            symbol={count ? "triangle-alert" : "circle-check"}
            className={count ? "warn" : ""}
            onClick={() => open("quality")}
          >
            {count
              ? count + " warning" + (count === 1 ? "" : "s")
              : "Check routine"}
          </Button>
        </div>
      </section>
      <Dialogs findings={warnings} />
    </>
  );
}
export function App() {
  const busy = useEditor((s) => s.busy);
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      const { busy, panel, index } = get();
      if (busy || panel !== null || e.target instanceof HTMLInputElement)
        return;
      if (e.code === "Space") {
        e.preventDefault();
        togglePlay();
      }
      if (e.key === "ArrowRight") select(index + 1);
      if (e.key === "ArrowLeft") select(index - 1);
      if ((e.metaKey || e.ctrlKey) && e.key === "z") {
        e.preventDefault();
        historyStep(e.shiftKey);
      }
    }
    document.addEventListener("keydown", keys);
    return () => document.removeEventListener("keydown", keys);
  }, []);
  useEffect(() => {
    document.body.inert = busy;
  }, [busy]);
  return (
    <>
      <Header />
      <main>
        <Sidebar />
        <Stage />
      </main>
      <Transport />
    </>
  );
}
