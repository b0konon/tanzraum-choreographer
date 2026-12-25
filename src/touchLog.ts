// Shows which touch and pointer events a device sends. Loaded for ?touchlog
// only. It just listens, keeps the log in memory and sends it nowhere.

type Row = {
  key: string;
  move: boolean;
  first: number;
  last: number;
  count: number;
  prevented: number;
  text: string;
};
type Seen = { event: Event; label: string };

const types = [
  ...["down", "move", "up", "cancel"].map((type) => "pointer" + type),
  "gotpointercapture",
  "lostpointercapture",
  ...["start", "move", "end", "cancel"].map((type) => "touch" + type),
  "selectstart",
  "contextmenu",
  "gesturestart",
  "dragstart",
  "click",
  "error",
  "unhandledrejection",
];
const limit = 400;

/** Names an element by id and classes, never by its text. */
export function targetLabel(target: EventTarget | null): string {
  if (!target || !("nodeName" in target)) return "window";
  let node = target as Element | null;
  if (node!.nodeType === 3) node = node!.parentElement;
  if (!node?.getAttribute) return "document";
  const id = node.getAttribute("id"),
    names = node.getAttribute("class")?.trim().split(/\s+/).join("."),
    name = node.nodeName.toLowerCase();
  const own = name + (id ? "#" + id : "") + (names ? "." + names : "");
  // Something without a name of its own is found through its parent.
  return id || names || !node.parentElement
    ? own
    : targetLabel(node.parentElement) + ">" + own;
}

const point = (e: { clientX: number; clientY: number }) =>
  `${Math.round(e.clientX)},${Math.round(e.clientY)}`;

export function describe(event: Event) {
  if (event.type === "error") return (event as ErrorEvent).message ?? "";
  if (event.type === "unhandledrejection")
    return String((event as PromiseRejectionEvent).reason);
  const parts: string[] = [];
  if ("pointerId" in event) {
    const e = event as PointerEvent;
    parts.push(
      `${e.pointerType || "?"} id=${e.pointerId}`,
      e.isPrimary ? "primary" : "NOT-primary",
      `button=${e.button}`,
    );
  }
  if ("changedTouches" in event) {
    const e = event as TouchEvent;
    parts.push(
      `down=${e.touches.length}`,
      ...[...e.changedTouches].map((t) => `id=${t.identifier} at ${point(t)}`),
    );
  } else if ("clientX" in event)
    parts.push("at " + point(event as unknown as MouseEvent));
  parts.push(event.cancelable ? "cancelable" : "NOT-cancelable");
  return parts.join(" ");
}

const format = (row: Row, start: number) => {
  const at = (time: number) => Math.round(time - start);
  const time =
    row.count > 1 ? `${at(row.first)}-${at(row.last)}` : String(at(row.first));
  const prevented = !row.prevented
    ? ""
    : row.count > 1
      ? ` prevented=${row.prevented}/${row.count}`
      : " prevented";
  return `${time}ms ${row.key}${row.count > 1 ? " x" + row.count : ""} ${row.text}${prevented}`;
};

/** Keeps the latest rows, with moves in one row until something else happens. */
export function createLog() {
  let rows: Row[] = [],
    start: number | undefined;
  return {
    add({ event, label }: Seen) {
      const { timeStamp: time, type } = event,
        move = type.endsWith("move"),
        id = "pointerId" in event ? ` [${event.pointerId}]` : "",
        key = `${type}${id} ${label}`,
        prevented = Number(event.defaultPrevented);
      start ??= time;
      let old: Row | undefined;
      if (move)
        for (let i = rows.length - 1; !old && rows[i]?.move; i--)
          if (rows[i].key === key) old = rows[i];
      if (old) {
        old.last = time;
        old.count++;
        old.prevented += prevented;
        old.text = describe(event);
      } else
        rows.push({
          key,
          move,
          first: time,
          last: time,
          count: 1,
          prevented,
          text: describe(event),
        });
      if (rows.length > limit) rows = rows.slice(-limit);
    },
    clear() {
      rows = [];
      start = undefined;
    },
    lines: () => rows.map((row) => format(row, start!)),
  };
}

export function showTouchLog() {
  const log = createLog();
  let waiting: Seen[] = [],
    timer = 0;

  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, css: string) => {
    const el = document.createElement(tag);
    el.style.cssText = css;
    return el;
  };
  const panel = make(
    "div",
    "position:fixed;inset:0 0 auto;z-index:2147483647;box-sizing:border-box;" +
      "display:flex;flex-direction:column;overflow:hidden;padding:4px 8px;" +
      "pointer-events:none;background:#101018d9;color:#fff;" +
      "font:10px/13px ui-monospace,Menlo,monospace",
  );
  panel.id = "touchLog";
  const bar = make("div", "display:flex;flex:none;gap:8px;align-items:center");
  const button = (text: string, act: () => void) => {
    const el = make(
      "button",
      "pointer-events:auto;flex:none;min-width:64px;min-height:36px;" +
        "border:1px solid #fff;border-radius:6px;background:#333;color:#fff;" +
        "font:600 13px system-ui",
    );
    el.type = "button";
    el.textContent = text;
    el.onclick = act;
    bar.append(el);
    return el;
  };
  const about = make("span", "overflow-wrap:anywhere");
  const list = make(
    "div",
    "flex:1;min-height:0;display:flex;flex-direction:column;" +
      "justify-content:flex-end;overflow:hidden;white-space:pre-wrap;" +
      "overflow-wrap:anywhere",
  );
  const manual = make(
    "textarea",
    "display:none;pointer-events:auto;flex:none;height:120px;font:16px monospace;" +
      "user-select:text;-webkit-user-select:text;color:#000;background:#fff;" +
      "-webkit-text-fill-color:#000",
  );
  manual.readOnly = true;
  manual.setAttribute("aria-label", "Touch log text");

  const device = () =>
    `${navigator.userAgent} | window ${innerWidth}x${innerHeight}`;
  function draw() {
    timer = 0;
    // Only now, after the page's own listeners, is defaultPrevented final.
    for (const seen of waiting) log.add(seen);
    waiting = [];
    about.textContent = device();
    list.replaceChildren(
      ...log
        .lines()
        .slice(-30)
        .map((line) => {
          const el = make("div", "flex:none");
          el.textContent = line;
          return el;
        }),
    );
    // Ends above the stage and its label.
    const top = document.getElementById("stage")?.getBoundingClientRect().top;
    panel.style.maxHeight = `${Math.min(280, Math.max(96, (top || 300) - 36))}px`;
  }
  const later = () => (timer ||= window.setTimeout(draw, 100));

  const copy = button("Copy", () => {
    draw();
    const text = [device(), ...log.lines()].join("\n");
    const select = () => {
      manual.value = text;
      manual.style.display = "block";
      panel.style.maxHeight = "none";
      manual.focus();
      manual.setSelectionRange(0, text.length);
    };
    if (!navigator.clipboard) return select();
    navigator.clipboard.writeText(text).then(() => {
      copy.textContent = "Copied";
      setTimeout(() => (copy.textContent = "Copy"), 1500);
    }, select);
  });
  button("Clear", () => {
    waiting = [];
    log.clear();
    manual.style.display = "none";
    draw();
  });
  bar.append(about);
  panel.append(bar, manual, list);
  document.body.append(panel);
  for (const type of types)
    window.addEventListener(
      type,
      (event) => {
        if (event.target instanceof Node && panel.contains(event.target))
          return;
        waiting.push({ event, label: targetLabel(event.target) });
        later();
      },
      { capture: true, passive: true },
    );
  window.addEventListener("resize", later, { passive: true });
  draw();
}
