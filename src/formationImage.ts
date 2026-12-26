import { tr } from "./i18n";
import {
  graphemes,
  ink,
  mix,
  printable,
  setDirection,
  setFont,
  textOn,
  widestWord,
  wrapText,
} from "./canvasText";
import { clock, fineClock, start } from "./editor";
import { stageSettings } from "./formations";
import { fitMarkers } from "./markerFit";
import type {
  Facing,
  Obstacle,
  Point,
  Routine,
  StageBackground,
} from "./model";
import { pathPoint } from "./paths";
import { staysOff } from "./selection";
import { loadBackground } from "./stageBackground";
import { wingPoint } from "./wings";

type Context = CanvasRenderingContext2D;
type Box = { x: number; y: number; width: number; height: number };
export type DiagramOptions = { focus: number | null; paths: boolean };

const muted = "#565870",
  accent = "#5a35d6",
  zone = "#a3243b",
  white = "#ffffff";
const clamp = (n: number, min: number, max: number) =>
  Math.max(min, Math.min(max, n));

// A name beside a marker. x and y are its center.
type Label = { x: number; y: number; w: number; h: number; lines: string[] };
type Bounds = { left: number; top: number; right: number; bottom: number };

function text(
  ctx: Context,
  value: string,
  x: number,
  y: number,
  color: string,
  align: CanvasTextAlign = "center",
) {
  setDirection(ctx, value);
  ctx.textAlign = align;
  ctx.fillStyle = color;
  ctx.fillText(value, x, y);
}

function circle(ctx: Context, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 2 * Math.PI);
}

function polygon(ctx: Context, points: Point[]) {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
}

// Names stay next to their marker while avoiding the others.
function placeLabels(
  ctx: Context,
  names: string[],
  centers: Point[],
  r: number,
  fontSize: number,
  weight: (i: number) => number,
  obstacles: [number, number, number][],
  routes: Point[],
  bounds: Bounds,
  spacing = 0.2, // Around a name, relative to its font size.
) {
  const room = bounds.right - bounds.left;
  let best: { cost: number; size: number; labels: Label[] } | undefined;
  for (const [scale, share] of [
    [1, 0.24],
    [1, 0.16],
    [0.85, 0.16],
    [0.72, 0.13],
    [0.6, 0.1],
  ]) {
    const size = fontSize * scale,
      gap = size * spacing;
    const choices = names.map((name, i): Label[] => {
      setFont(ctx, size, weight(i));
      const widest = widestWord(ctx, name);
      const { lines } = wrapText(
        ctx,
        name,
        Math.max(
          room * share,
          // Narrow stages still need room for a whole first name.
          Math.min(widest + 1, Math.max(room * 0.3, size * 8), room),
        ),
        3,
      );
      const w = Math.max(...lines.map((line) => ctx.measureText(line).width)),
        h = lines.length * size * 1.15,
        [x, y] = centers[i];
      const at = (dx: number, dy: number): Label => ({
        x: clamp(x + dx, bounds.left + w / 2, bounds.right - w / 2),
        y: clamp(y + dy, bounds.top + h / 2, bounds.bottom - h / 2),
        w,
        h,
        lines,
      });
      // The farther distance clears a facing arrow.
      const near = r + gap,
        far = r * 1.55 + gap;
      return [near, far].flatMap((d) => [
        at(0, d + h / 2),
        at(0, -d - h / 2),
        at(d + w / 2, 0),
        at(-d - w / 2, 0),
        at(d * 0.75 + w / 2, d * 0.75 + h / 2),
        at(-d * 0.75 - w / 2, d * 0.75 + h / 2),
        at(d * 0.75 + w / 2, -d * 0.75 - h / 2),
        at(-d * 0.75 - w / 2, -d * 0.75 - h / 2),
      ]);
    });
    const preference = [0, 2, 4, 4, 5, 5, 6, 6, 1, 3, 6, 6, 7, 7, 8, 8];
    const covered = choices.map((options) =>
      options.map(({ x, y, w, h }) => {
        let cost = 0;
        for (const [cx, cy, cr] of obstacles) {
          const dx = Math.max(0, Math.abs(cx - x) - w / 2),
            dy = Math.max(0, Math.abs(cy - y) - h / 2),
            overlap = 1 - Math.hypot(dx, dy) / cr;
          if (overlap > 0.02) cost += 1 + 3 * overlap;
        }
        return cost;
      }),
    );
    // Prefer below, then above, then the sides, and leave paths visible.
    const bias = choices.map((options) =>
      options.map(
        ({ x, y, w, h }, choice) =>
          preference[choice] * 0.05 +
          0.08 *
            routes.filter(
              ([a, b]) => Math.abs(a - x) < w / 2 && Math.abs(b - y) < h / 2,
            ).length,
      ),
    );
    const picked = choices.map(() => 0);
    const overlaps = (i: number, choice: number) => {
      const a = choices[i][choice];
      let cost = covered[i][choice];
      picked.forEach((other, j) => {
        if (i === j) return;
        const b = choices[j][other],
          dx = (a.w + b.w) / 2 + gap - Math.abs(a.x - b.x),
          dy = (a.h + b.h) / 2 - Math.abs(a.y - b.y);
        if (dx > 0 && dy > 0) cost += 1 + (4 * dx * dy) / (size * size);
      });
      return cost;
    };
    for (let round = 0; round < 4; round++)
      picked.forEach((_, i) => {
        let lowest = Infinity;
        bias[i].forEach((extra, choice) => {
          const cost = overlaps(i, choice) + extra;
          if (cost < lowest) {
            lowest = cost;
            picked[i] = choice;
          }
        });
      });
    const cost = picked.reduce(
      (sum, choice, i) => sum + overlaps(i, choice),
      0,
    );
    if (!best || cost < best.cost - 0.01)
      best = { cost, size, labels: picked.map((c, i) => choices[i][c]) };
    if (cost < 0.01) break;
  }
  return best!;
}

function outline(ctx: Context, shape: Obstacle["shape"], b: Box) {
  ctx.beginPath();
  if (shape === "rect") ctx.rect(b.x, b.y, b.width, b.height);
  else
    ctx.ellipse(
      b.x + b.width / 2,
      b.y + b.height / 2,
      b.width / 2,
      b.height / 2,
      0,
      0,
      2 * Math.PI,
    );
}

// Places the image as CSS object-fit does, centered and cut off at the floor.
function drawBackground(
  ctx: Context,
  image: HTMLImageElement,
  { fit, opacity }: StageBackground,
  floor: Box,
) {
  const across = floor.width / image.naturalWidth,
    down = floor.height / image.naturalHeight,
    scale = fit === "cover" ? Math.max(across, down) : Math.min(across, down),
    width = fit === "fill" ? floor.width : image.naturalWidth * scale,
    height = fit === "fill" ? floor.height : image.naturalHeight * scale;
  ctx.save();
  outline(ctx, "rect", floor);
  ctx.clip();
  ctx.globalAlpha = opacity;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(
    image,
    floor.x + (floor.width - width) / 2,
    floor.y + (floor.height - height) / 2,
    width,
    height,
  );
  ctx.restore();
}

// Props are solid and zones hatched, so they differ without color too.
function drawObjects(
  ctx: Context,
  objects: (Obstacle & { box: Box })[],
  floor: Box,
  unit: number,
) {
  if (!objects.length) return;
  ctx.save();
  outline(ctx, "rect", floor);
  ctx.clip();
  for (const { kind, shape, box } of objects) {
    if (kind === "prop") {
      outline(ctx, shape, box);
      ctx.fillStyle = "#d3d5e0";
      ctx.fill();
    } else {
      ctx.save();
      outline(ctx, shape, box);
      ctx.clip();
      ctx.beginPath();
      for (let x = 0; x < box.width + box.height; x += unit * 1.1) {
        ctx.moveTo(box.x + x, box.y);
        ctx.lineTo(box.x + x - box.height, box.y + box.height);
      }
      ctx.strokeStyle = "#e2a3ae";
      ctx.lineWidth = unit * 0.16;
      ctx.stroke();
      ctx.restore();
    }
    outline(ctx, shape, box);
    ctx.strokeStyle = kind === "prop" ? muted : zone;
    ctx.lineWidth = unit * 0.24;
    ctx.setLineDash(kind === "prop" ? [] : [unit * 0.7, unit * 0.55]);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
}

// Names objects on the floor, away from the markers where there is room.
// Returns circles covering the names, for the dancers' own to avoid.
function nameObjects(
  ctx: Context,
  objects: (Obstacle & { box: Box })[],
  floor: Box,
  size: number,
  markers: [number, number, number][],
) {
  const taken: [number, number, number][] = [];
  setFont(ctx, size, 650);
  const pad = size * 0.3,
    room = floor.width - 2 * pad;
  for (const { name, kind, box } of objects) {
    const { lines } = wrapText(
      ctx,
      name,
      Math.min(
        room,
        Math.max(
          box.width - size * 0.5,
          room * 0.18,
          Math.min(widestWord(ctx, name) + 1, room * 0.3),
        ),
      ),
      2,
    );
    const w = Math.max(...lines.map((line) => ctx.measureText(line).width)),
      h = lines.length * size * 1.15,
      x = clamp(
        box.x + box.width / 2,
        floor.x + pad + w / 2,
        floor.x + floor.width - pad - w / 2,
      ),
      middle = box.y + box.height / 2,
      inner = box.height / 2 - h / 2 - pad,
      outer = box.height / 2 + h / 2 + pad,
      down = middle < floor.y + floor.height / 2 ? 1 : -1;
    const circles = (y: number) =>
      lines.flatMap((_, row) => {
        const count = Math.max(1, Math.ceil(w / size));
        return Array.from(
          { length: count },
          (_, k): [number, number, number] => [
            x - w / 2 + ((k + 0.5) * w) / count,
            y - h / 2 + (row + 0.5) * size * 1.15,
            size * 0.6,
          ],
        );
      });
    let best = { cost: Infinity, y: middle, spots: circles(middle) };
    for (const shift of [
      ...(inner >= 0 ? [0, -inner, inner] : []),
      down * outer,
      -down * outer,
    ]) {
      const y = clamp(
          middle + shift,
          floor.y + pad + h / 2,
          floor.y + floor.height - pad - h / 2,
        ),
        spots = circles(y);
      const cost = spots.filter(([a, b, c]) =>
        [...markers, ...taken].some(
          ([p, q, r]) => Math.hypot(a - p, b - q) < c + r,
        ),
      ).length;
      if (cost < best.cost) best = { cost, y, spots };
    }
    taken.push(...best.spots);
    ctx.strokeStyle = white;
    ctx.lineWidth = size * 0.4;
    ctx.textAlign = "center";
    lines.forEach((line, row) => {
      const y = best.y - h / 2 + (row + 0.5) * size * 1.15;
      setDirection(ctx, line);
      ctx.strokeText(line, x, y);
      text(ctx, line, x, y, kind === "prop" ? ink : zone);
    });
  }
  return taken;
}

/**
 * Draws the stage only, contained in the box. Leaves the context as it was.
 * The routine's background needs its decoded image, so that an export with
 * many diagrams decodes it once.
 */
export function drawFormation(
  ctx: CanvasRenderingContext2D,
  data: Routine,
  index: number,
  box: { x: number; y: number; width: number; height: number },
  options: DiagramOptions,
  image?: HTMLImageElement,
): void {
  if (!(box.width > 0 && box.height > 0)) return;
  ctx.save();
  try {
    ctx.beginPath();
    ctx.rect(box.x, box.y, box.width, box.height);
    ctx.clip();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.filter = "none";
    ctx.shadowColor = "transparent";
    ctx.setLineDash([]);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.textBaseline = "middle";
    ctx.fillStyle = white;
    ctx.fillRect(box.x, box.y, box.width, box.height);
    drawStage(ctx, data, index, box, options, image);
  } finally {
    ctx.restore();
  }
}

function drawStage(
  ctx: Context,
  { dancers, forms, stage, background, obstacles: objects = [] }: Routine,
  index: number,
  box: Box,
  options: DiagramOptions,
  image?: HTMLImageElement,
) {
  const form = forms[index],
    next = forms[index + 1],
    { width, depth } = stageSettings({ stage }),
    { width: w, height: h } = box;
  const chosen =
    options.focus !== null && dancers[options.focus] ? options.focus : null;
  const paths = options.paths && !!next;
  // Every page of a routine that uses the wings gets them, and room for paths
  // is kept throughout, so the floor keeps its size between formations.
  const winged = forms.some((f) => f.wings?.some(Boolean));

  // Sizes follow the box, so the diagram looks the same at any resolution.
  const unit = Math.min(w, h * 1.5) / 100,
    crowd = Math.min(1, Math.sqrt(10 / dancers.length)),
    largest = Math.min(w * 0.042, h * 0.055) * crowd,
    nameSize = Math.max(largest * 0.68, unit * 1.45),
    edgeSize = unit * 1.6;
  const top = edgeSize * 1.6 + largest * 1.6,
    bottom = edgeSize * 1.8 + largest * 1.55 + nameSize * 1.5,
    room = w * (winged ? 0.68 : 1),
    margin = Math.max(largest * 1.65, unit);
  const maxFloor = Math.min(
    room - 2 * margin,
    winged && options.paths ? room / 1.2 : Infinity,
  );
  const scale = Math.min(maxFloor / width, (h - top - bottom) / depth),
    floorW = width * scale,
    floorH = depth * scale,
    left = box.x + (w - floorW) / 2,
    floorY = box.y + top + (h - top - bottom - floorH) / 2,
    right = left + floorW,
    floorBottom = floorY + floorH;
  const px = ([x, y]: Point): Point => [
    left + (x / 100) * floorW,
    floorY + (y / 100) * floorH,
  ];
  const gutter = Math.max(margin, winged && options.paths ? floorW * 0.1 : 0),
    wingWidth = Math.min((w - floorW) / 2 - gutter - unit * 0.2, unit * 22);

  const floor = { x: left, y: floorY, width: floorW, height: floorH };
  if (background && image) drawBackground(ctx, image, background, floor);

  // Floor and grid. Squares are measured from the left and back edges.
  const longest = Math.max(width, depth),
    step = longest > 25 ? Math.ceil(longest / 20) : longest < 3 ? 0.25 : 1;
  ctx.strokeStyle = "#c3c5d4";
  ctx.lineWidth = unit * 0.09;
  ctx.beginPath();
  for (let x = step; x < width - 1e-6; x += step) {
    ctx.moveTo(left + x * scale, floorY);
    ctx.lineTo(left + x * scale, floorBottom);
  }
  for (let y = step; y < depth - 1e-6; y += step) {
    ctx.moveTo(left, floorY + y * scale);
    ctx.lineTo(right, floorY + y * scale);
  }
  ctx.stroke();
  const fixtures = objects.map((object) => {
    const [x, y] = px([
      object.x - object.width / 2,
      object.y - object.height / 2,
    ]);
    return {
      ...object,
      box: {
        x,
        y,
        width: (object.width / 100) * floorW,
        height: (object.height / 100) * floorH,
      },
    };
  });
  drawObjects(ctx, fixtures, floor, unit);
  ctx.strokeStyle = "#7d7f96";
  ctx.lineWidth = unit * 0.13;
  ctx.setLineDash([unit * 0.8, unit * 0.7]);
  ctx.beginPath();
  ctx.moveTo((left + right) / 2, floorY);
  ctx.lineTo((left + right) / 2, floorBottom);
  ctx.moveTo(left, (floorY + floorBottom) / 2);
  ctx.lineTo(right, (floorY + floorBottom) / 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = ink;
  ctx.lineWidth = unit * 0.24;
  ctx.strokeRect(left, floorY, floorW, floorH);

  // Orientation
  const middle = (left + right) / 2,
    backY = floorY - top + edgeSize * 0.8,
    frontY = floorBottom + bottom - edgeSize * 0.8;
  setFont(ctx, edgeSize, 700);
  text(ctx, tr("BACKSTAGE"), middle, backY, muted);
  text(ctx, tr("AUDIENCE"), middle, frontY, ink);
  const half = ctx.measureText(tr("AUDIENCE")).width / 2 + edgeSize;
  for (const x of [middle - half, middle + half]) {
    const s = edgeSize * 0.38;
    polygon(ctx, [
      [x - s, frontY - s * 0.8],
      [x + s, frontY - s * 0.8],
      [x, frontY + s * 0.8],
    ]);
    ctx.fill();
  }
  setFont(ctx, edgeSize * 0.85);
  const square = tr("1 square = {0} m", step),
    squareLeft = box.x + w - unit - ctx.measureText(square).width;
  if (squareLeft > middle + half + edgeSize)
    text(ctx, square, box.x + w - unit, frontY, muted, "right");

  // Marker size. Close dancers get smaller ones, down to a legible minimum.
  const home = form.points.map(px),
    onstage = dancers.flatMap((_, i) => (form.wings?.[i] ? [] : [i]));
  let nearest = Infinity;
  onstage.forEach((i, n) => {
    for (const j of onstage.slice(n + 1))
      nearest = Math.min(
        nearest,
        Math.hypot(home[i][0] - home[j][0], home[i][1] - home[j][1]),
      );
  });
  // Names can go beside a circle here. Only a real crowd leaves no room there,
  // and gets smaller circles with names between the rows. It is fitted at one
  // scale, because its limits for a screen don't apply to small drawings.
  setFont(ctx, 100, 600);
  const zoom = 1600 / floorW,
    { size: fitted, fonts } = fitMarkers(
      { forms, stage },
      1600,
      {
        size: 2 * largest * zoom,
        font: nameSize * zoom,
        line: 1.15,
        gap: nameSize * zoom * 0.05,
        pad: 0,
        widest: Infinity,
      },
      dancers.map(({ name }) => ctx.measureText(name).width / 100),
    );
  const crowded = fitted < 1.6 * largest * zoom,
    r = Math.min(
      clamp(nearest * 0.46, largest * 0.36, largest),
      crowded ? fitted / zoom / 2 : Infinity,
    ),
    labelSize = Math.min(
      nameSize,
      // A little less, to part the names of a row.
      ...((crowded && fonts) || []).map((font) =>
        font ? (font / zoom) * 0.96 : nameSize,
      ),
    );
  const captions = nameObjects(
    ctx,
    fixtures,
    floor,
    nameSize * 0.8,
    onstage.map((i) => [...home[i], r * 1.2]),
  );

  const faded = (i: number) => chosen !== null && chosen !== i;
  const byFocus = (a: number, b: number) =>
    Number(a === chosen) - Number(b === chosen);
  const drawDisc = (
    i: number,
    [x, y]: Point,
    radius: number,
    hollow = false,
  ) => {
    const color = dancers[i].color,
      fill = hollow ? white : faded(i) ? mix(color, white, 0.72) : color,
      line = faded(i) ? "#9a9caf" : hollow ? printable(color) : ink;
    if (chosen === i) {
      circle(ctx, x, y, radius * 1.3);
      ctx.fillStyle = accent;
      ctx.fill();
      circle(ctx, x, y, radius * 1.13);
      ctx.fillStyle = white;
      ctx.fill();
    }
    circle(ctx, x, y, radius);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = line;
    ctx.lineWidth = radius * (hollow ? 0.1 : 0.06);
    ctx.setLineDash(hollow ? [radius * 0.3, radius * 0.25] : []);
    ctx.stroke();
    ctx.setLineDash([]);
    const initial = graphemes(dancers[i].name.trim())[0] ?? "";
    setFont(ctx, radius * 1.05, 700);
    text(
      ctx,
      initial,
      x,
      y + radius * 0.06,
      faded(i) ? muted : hollow ? ink : textOn(fill),
    );
  };
  const drawFacing = (
    i: number,
    [x, y]: Point,
    radius: number,
    facing: Facing,
  ) => {
    if (facing === null) return;
    const angle = (facing * Math.PI) / 180,
      base = chosen === i ? 1.3 : 1.05,
      at = (forward: number, side: number): Point => [
        x + radius * (forward * Math.sin(angle) + side * Math.cos(angle)),
        y + radius * (side * Math.sin(angle) - forward * Math.cos(angle)),
      ];
    polygon(ctx, [
      at(base + 0.5, 0),
      at(base, 0.42),
      at(base + 0.12, 0),
      at(base, -0.42),
    ]);
    ctx.closePath();
    ctx.strokeStyle = white;
    ctx.lineWidth = radius * 0.14;
    ctx.stroke();
    ctx.fillStyle = faded(i) ? "#9a9caf" : ink;
    ctx.fill();
  };

  // Wings list who waits there now, and who leaves for them during the move.
  type WingRow = { i: number; y: number; hollow: boolean; caption: string };
  type Placed = WingRow & { center: Point; radius: number };
  const placed = new Map<string, Placed>();
  if (winged)
    for (const side of ["left", "right"] as const) {
      const rows: WingRow[] = dancers.flatMap((_, i) => {
        const now = form.wings?.[i],
          then = next?.wings?.[i];
        if (now === side)
          return {
            i,
            y: home[i][1],
            hollow: false,
            caption: !next
              ? ""
              : !staysOff(form, next, i)
                ? tr("enters")
                : then && then !== side
                  ? tr("to {0} wing", tr(then))
                  : "",
          };
        return !now && then === side
          ? {
              i,
              y: px(next.points[i])[1],
              hollow: true,
              caption: tr("exits"),
            }
          : [];
      });
      rows.sort((a, b) => a.y - b.y);
      const sign = side === "left" ? -1 : 1,
        inner = side === "left" ? left - gutter : right + gutter,
        outer = inner + sign * wingWidth,
        titleH = edgeSize * 2,
        lead = unit * (options.paths ? 1.8 : 0.9);
      const minY = box.y + unit * 0.2,
        maxY = box.y + h - unit * 0.2 - edgeSize * 2;
      const layout = (s: number) => {
        const radius = Math.min(largest * 0.8, unit * 1.8) * s,
          base = Math.min(nameSize, unit * 2) * s,
          space = wingWidth - lead - radius * 2.7 - unit * 1.2;
        const items = rows.map((row) => {
          const { name } = dancers[row.i];
          setFont(ctx, base, row.i === chosen ? 800 : 600);
          // A long word gets smaller letters before it is split.
          const size =
            base * clamp((space * 0.98) / widestWord(ctx, name), 0.6, 1);
          setFont(ctx, size, row.i === chosen ? 800 : 600);
          const { lines, clipped } = wrapText(ctx, name, space, 3);
          setFont(ctx, base * 0.78);
          const caption = row.caption
            ? wrapText(ctx, row.caption, space, 2).lines
            : [];
          return {
            row,
            lines,
            caption,
            clipped,
            size,
            text: lines.length * size * 1.15 + caption.length * base * 0.92,
            height: 0,
          };
        });
        for (const item of items)
          item.height = Math.max(radius * 3.2, item.text + base * 0.4);
        const total = items.reduce((sum, item) => sum + item.height, 0);
        return { s, radius, base, items, total };
      };
      let fit = layout(1);
      for (const s of [0.88, 0.76, 0.64, 0.52, 0.42]) {
        if (
          fit.total <= maxY - minY - titleH &&
          !fit.items.some((item) => item.clipped)
        )
          break;
        const smaller = layout(s);
        // Shrinking that doesn't bring back a clipped name is not worth it.
        if (
          fit.total > maxY - minY - titleH ||
          smaller.items.some((v) => !v.clipped)
        )
          fit = smaller;
      }
      if (fit.total > maxY - minY - titleH) {
        fit = layout((fit.s * (maxY - minY - titleH)) / fit.total);
      }
      // Use the floor's own height when it suffices.
      const roomy = fit.total <= floorH - titleH,
        first = roomy ? floorY + titleH : minY + titleH,
        last = roomy ? floorBottom : maxY;
      let edge = first;
      const tops = fit.items.map(({ row, height }) => {
        const y = Math.max(edge, row.y - height / 2);
        edge = y + height;
        return y;
      });
      edge = last;
      for (let n = tops.length - 1; n >= 0; n--) {
        tops[n] = Math.min(tops[n], edge - fit.items[n].height);
        edge = tops[n];
      }
      const panelTop = Math.min(
          floorY,
          tops.length ? tops[0] - titleH : floorY,
        ),
        lastItem = fit.items.length - 1,
        panelBottom = Math.max(
          floorBottom,
          panelTop + titleH,
          lastItem < 0 ? 0 : tops[lastItem] + fit.items[lastItem].height,
        );
      ctx.strokeStyle = "#7d7f96";
      ctx.lineWidth = unit * 0.13;
      ctx.strokeRect(
        Math.min(inner, outer),
        panelTop,
        wingWidth,
        panelBottom - panelTop,
      );
      const title = side === "left" ? tr("LEFT WING") : tr("RIGHT WING");
      setFont(ctx, edgeSize, 700);
      const titleSize =
        edgeSize *
        Math.min(1, (wingWidth - unit) / ctx.measureText(title).width);
      setFont(ctx, titleSize, 700);
      text(ctx, title, (inner + outer) / 2, panelTop + titleH / 2, muted);
      fit.items.forEach(({ row, lines, caption, size, ...item }, n) => {
        const { radius, base } = fit,
          y = tops[n] + item.height / 2,
          center: Point = [inner + sign * (lead + radius * 1.3), y],
          x = center[0] + sign * (radius * 1.4 + unit * 0.4),
          align = side === "left" ? "right" : "left";
        placed.set(row.i + (row.hollow ? "out" : "in"), {
          ...row,
          center,
          radius,
        });
        let lineY = y - item.text / 2 + size * 0.575;
        setFont(ctx, size, row.i === chosen ? 800 : 600);
        for (const line of lines) {
          const color = row.i === chosen ? accent : faded(row.i) ? muted : ink;
          text(ctx, line, x, lineY, color, align);
          lineY += size * 1.15;
        }
        setFont(ctx, base * 0.78);
        lineY += (base * 0.92 - size * 1.15) / 2;
        for (const line of caption) {
          text(ctx, line, x, lineY, muted, align);
          lineY += base * 0.92;
        }
      });
    }

  // Outgoing paths run below the markers and stop at their edges.
  const heads: { points: Point[]; color: string; i: number }[] = [];
  const headSize = clamp(largest * 0.5, unit * 0.9, unit * 1.5);
  const tips: Point[] = [],
    routes: Point[] = [];
  if (paths)
    for (const i of dancers.map((_, i) => i).sort(byFocus)) {
      if (staysOff(form, next, i)) continue;
      const from = wingPoint(form.points[i], form.wings?.[i]),
        to = wingPoint(next.points[i], next.wings?.[i]),
        control = form.controls?.[i],
        count = 160;
      const line = Array.from({ length: count + 1 }, (_, k) =>
        px(pathPoint(from, to, control, k / count)),
      );
      const reach = Math.max(
        ...line.map(([x, y]) => Math.hypot(x - line[0][0], y - line[0][1])),
      );
      if (reach < unit * 0.05) continue; // Holds the position.
      const within = ([x, y]: Point, [a, b]: Point, radius: number) =>
        Math.hypot(x - a, y - b) < radius;
      const out = placed.get(i + "out"),
        entering = placed.get(i + "in");
      // Rows in a wing can sit above or below the dancer's real spot. Bend
      // the path towards its row offstage only, so it stays exact onstage.
      const row = entering ?? out;
      if (row) {
        const shift = row.center[1] - line[entering ? 0 : count][1];
        for (const point of line) {
          const t = clamp(
            Math.max(left - point[0], point[0] - right) / (floorW * 0.1),
            0,
            1,
          );
          point[1] += shift * t * t * (3 - 2 * t);
        }
      }
      let points = line;
      const rim = r * (chosen === i ? 1.38 : 1.12);
      if (entering) {
        const { center, radius } = entering;
        points = [
          [
            center[0] + Math.sign(line[0][0] - center[0]) * radius * 1.15,
            center[1],
          ],
          ...points,
        ];
      } else {
        const leave = points.findIndex((p) => !within(p, home[i], rim));
        if (leave < 0) {
          // A shift within the marker's own footprint. Point the way beside it.
          const [x, y] = home[i],
            end = line.reduce((a, b) =>
              Math.hypot(b[0] - x, b[1] - y) > Math.hypot(a[0] - x, a[1] - y)
                ? b
                : a,
            ),
            angle = Math.atan2(end[1] - y, end[0] - x),
            at = (d: number): Point => [
              x + d * Math.cos(angle),
              y + d * Math.sin(angle),
            ];
          points = [at(rim), at(rim + headSize * 1.7)];
        } else points = points.slice(leave);
      }
      if (out) {
        const { center, radius } = out,
          toward = Math.sign(line[count][0] - center[0]);
        points = [...points, [center[0] + toward * radius * 1.2, center[1]]];
      } else {
        // An occupied destination would hide the arrowhead.
        let end = points.length;
        while (
          end > 2 &&
          onstage.some((j) =>
            within(points[end - 1], home[j], r * (chosen === j ? 1.38 : 1.12)),
          )
        )
          end--;
        points = points.slice(0, end);
      }
      if (points.length < 2) continue;
      const color = faded(i)
        ? mix(printable(dancers[i].color), white, 0.6)
        : printable(dancers[i].color);
      // The line ends inside its arrowhead, not at the tip.
      const tip = points[points.length - 1],
        neck = headSize * (chosen === i ? 1.35 : 1);
      let cut = points.length - 2;
      while (cut > 0 && within(points[cut], tip, neck)) cut--;
      const before = points[cut],
        after = points[cut + 1],
        outer = Math.hypot(before[0] - tip[0], before[1] - tip[1]),
        near = Math.hypot(after[0] - tip[0], after[1] - tip[1]),
        t = clamp((outer - neck) / (outer - near || 1), 0, 1),
        base: Point = [
          before[0] + t * (after[0] - before[0]),
          before[1] + t * (after[1] - before[1]),
        ];
      const shaft = [...points.slice(0, cut + 1), base];
      const thickness = unit * (chosen === i ? 0.5 : 0.28);
      polygon(ctx, shaft);
      ctx.strokeStyle = white;
      ctx.lineWidth = thickness + unit * 0.3;
      ctx.stroke();
      ctx.strokeStyle = color;
      ctx.lineWidth = thickness;
      ctx.stroke();
      heads.push({ points: [outer > neck ? base : before, tip], color, i });
      tips.push(tip);
      routes.push(...points.filter((_, k) => k % 5 === 0));
    }

  onstage.sort(byFocus);
  for (const i of onstage) {
    drawDisc(i, home[i], r);
    drawFacing(i, home[i], r, form.facing?.[i] ?? null);
  }
  for (const { i, center, radius, hollow } of placed.values()) {
    drawDisc(i, center, radius, hollow);
    if (!hollow) drawFacing(i, center, radius, form.facing?.[i] ?? null);
  }
  for (const { points, color, i } of heads) {
    const [[a, b], [x, y]] = points,
      angle = Math.atan2(y - b, x - a),
      size = headSize * (chosen === i ? 1.35 : 1),
      at = (back: number, side: number): Point => [
        x - size * (back * Math.cos(angle) + side * Math.sin(angle)),
        y - size * (back * Math.sin(angle) - side * Math.cos(angle)),
      ];
    polygon(ctx, [[x, y], at(1.25, 0.55), at(1.25, -0.55)]);
    ctx.closePath();
    ctx.strokeStyle = white;
    ctx.lineWidth = unit * 0.2;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.fill();
  }

  // Names go last, on top of any path they cross.
  if (!onstage.length) return;
  const side = winged ? gutter - unit * 0.4 : (w - floorW) / 2 - unit * 0.3;
  const obstacles = onstage.flatMap((i): [number, number, number][] => {
    const [x, y] = home[i],
      facing = form.facing?.[i] ?? null,
      ring = chosen === i ? 1.3 : 1,
      angle = ((facing ?? 0) * Math.PI) / 180,
      d = r * (ring + 0.28);
    return [
      [x, y, r * ring],
      ...(facing === null
        ? []
        : [
            [x + d * Math.sin(angle), y - d * Math.cos(angle), r * 0.35] as [
              number,
              number,
              number,
            ],
          ]),
    ];
  });
  for (const [x, y] of tips) obstacles.push([x, y, headSize * 0.7]);
  obstacles.push(...captions);
  const { size, labels } = placeLabels(
    ctx,
    onstage.map((i) => dancers[i].name),
    onstage.map((i) => home[i]),
    r,
    labelSize,
    (n) => (onstage[n] === chosen ? 800 : 600),
    obstacles,
    routes,
    {
      left: left - side,
      right: right + side,
      top: backY + edgeSize * 0.7,
      bottom: frontY - edgeSize * 0.7,
    },
    crowded ? 0.1 : undefined,
  );
  labels.forEach(({ x, y, h: height, lines }, n) => {
    const i = onstage[n];
    setFont(ctx, size, chosen === i ? 800 : 600);
    ctx.textAlign = "center";
    ctx.strokeStyle = white;
    ctx.lineWidth = size * 0.4;
    lines.forEach((line, k) => {
      const lineY = y - height / 2 + (k + 0.5) * size * 1.15;
      setDirection(ctx, line);
      ctx.strokeText(line, x, lineY);
      text(ctx, line, x, lineY, chosen === i ? accent : faded(i) ? muted : ink);
    });
  });
}

/** One formation as a high-resolution PNG with its title, timing and note. */
export async function formationPng(
  data: Routine,
  index: number,
  options: { focus: number | null; paths: boolean },
): Promise<Blob> {
  // The app's own font is already on its way when the page uses it.
  await document.fonts?.ready;
  const image = data.background && (await loadBackground(data.background));
  const canvas = document.createElement("canvas"),
    ctx = canvas.getContext("2d");
  if (!ctx) throw Error(tr("Unable to create the image."));
  const form = data.forms[index],
    last = index === data.forms.length - 1,
    from = start(index, data),
    whole = (t: number) => Math.abs(t - Math.round(t)) < 1e-6,
    exact = !whole(from) || !whole(from + form.duration),
    time = (t: number) =>
      exact ? fineClock(t, 2).replace(/0$/, "") : clock(Math.round(t)),
    seconds = (t: number) => Number(t.toFixed(2)) + " s";
  const travel = last ? 0 : form.travel;
  const details = [
    tr("Formation {0} of {1}", index + 1, data.forms.length),
    `${time(from)}–${time(from + form.duration)}`,
    travel
      ? tr(
          "Hold {0}, move {1}",
          seconds(form.duration - travel),
          seconds(travel),
        )
      : tr("Hold {0}", seconds(form.duration)),
  ];
  const focus =
    options.focus === null ? undefined : data.dancers[options.focus];
  if (focus) details.push(tr("Highlighted: {0}", focus.name.trim()));

  const width = 2400,
    margin = 100,
    inner = width - 2 * margin;
  const blocks = [
    { value: data.title, size: 44, weight: 600, color: muted, after: 14 },
    { value: form.name, size: 92, weight: 800, color: ink, after: 22 },
    {
      value: details.join("  ·  "),
      size: 44,
      weight: 500,
      color: muted,
      after: 34,
    },
    { value: form.note, size: 48, weight: 400, color: ink, after: 34 },
  ]
    .filter(({ value }) => value.trim())
    .map((block) => {
      setFont(ctx, block.size, block.weight);
      const { lines } = wrapText(ctx, block.value, inner);
      return { ...block, lines };
    });
  const header = blocks.reduce(
    (sum, { lines, size, after }) => sum + lines.length * size * 1.3 + after,
    0,
  );
  const stage = stageSettings(data),
    winged = data.forms.some((f) => f.wings?.some(Boolean)),
    // Enough height for the floor to use the available width.
    floor = inner * (winged ? 0.57 : 0.86),
    diagram = clamp((1.4 * floor * stage.depth) / stage.width, 1100, 2200),
    height = Math.ceil(margin * 1.6 + header + diagram);

  // Tablets refuse canvases beyond roughly 16 million pixels.
  const scale = Math.min(1, Math.sqrt(16e6 / (width * height)), 8000 / height);
  canvas.width = Math.max(1, Math.floor(width * scale));
  canvas.height = Math.max(1, Math.floor(height * scale));
  ctx.fillStyle = white;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(scale, scale);
  ctx.textBaseline = "middle";
  let y = margin * 0.8;
  for (const { lines, size, weight, color, after } of blocks) {
    setFont(ctx, size, weight);
    for (const line of lines) {
      setDirection(ctx, line);
      text(
        ctx,
        line,
        ctx.direction === "rtl" ? width - margin : margin,
        y + size * 0.65,
        color,
        ctx.direction === "rtl" ? "right" : "left",
      );
      y += size * 1.3;
    }
    y += after;
  }
  drawFormation(
    ctx,
    data,
    index,
    { x: margin, y, width: inner, height: diagram },
    options,
    image,
  );
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  // Safari holds on to canvas memory until the canvas shrinks.
  canvas.width = canvas.height = 0;
  if (!blob) throw Error(tr("Unable to create the image."));
  return blob;
}
