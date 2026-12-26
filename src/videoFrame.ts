import { tr } from "./i18n";
import { routineRevision } from "./routineRevision";
import {
  mix,
  setDirection,
  setFont,
  textOn,
  wrapText,
} from "./canvasText";
import { countAt } from "./counts";
import { stageSettings } from "./formations";
import type {
  Facing,
  Formation,
  MoveTiming,
  Obstacle,
  PathControl,
  Point,
  Routine,
  StageBackground,
} from "./model";
import { pathPoint } from "./paths";
import { staysOff } from "./selection";
import { crowdedName, fitMarkers, markerInitials } from "./markerFit";
import { loadBackground } from "./stageBackground";
import { moveProgress } from "./timing";
import { wingPoint } from "./wings";

type Context = CanvasRenderingContext2D;
type Box = { x: number; y: number; width: number; height: number };

const videoWidth = 1280;
const videoHeight = 720;

// A lit floor in a dark house, whatever theme the app is in.
const house = "#15162b",
  glow = "#2a2850",
  panel = "#1c1c1e",
  panelEdge = "#48484f",
  dim = "#b8b8c0",
  lilac = "#f8b4d2",
  primary = "#83154f",
  white = "#ffffff",
  floorColor = "#f7f8fc",
  gridColor = "#dcdde9",
  axis = "#b4b9d0",
  nameColor = "#2b2b43",
  propColor = "#696c84",
  danger = "#c33850",
  arrow = "#24253b";

const side = 40, // Margin beside the header and footer texts.
  headerHeight = 104,
  wingGap = 46,
  wingWidth = 136,
  wingTitle = 30;

const clamp = (n: number, min: number, max: number) =>
  Math.min(max, Math.max(min, n));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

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
  ctx.textBaseline = "middle";
  ctx.fillStyle = color;
  ctx.fillText(value, x, y);
}

/** Shrinks a line towards the smallest size before shortening it. */
function fitLine(
  ctx: Context,
  value: string,
  size: number,
  weight: number,
  width: number,
  smallest = size * 0.7,
) {
  const line = value.trim().replace(/\s+/g, " ");
  setFont(ctx, size, weight);
  const fitted =
    size *
    clamp(
      (width * 0.99) / (ctx.measureText(line).width || 1),
      Math.min(1, smallest / size),
      1,
    );
  setFont(ctx, fitted, weight);
  const shown = wrapText(ctx, line, width, 1).lines[0];
  return { value: shown, size: fitted, width: ctx.measureText(shown).width };
}

function roundRect(ctx: Context, { x, y, width, height }: Box, radius: number) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function layer(width: number, height: number, scale = 1) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error(tr("Unable to draw the video."));
  ctx.scale(scale, scale);
  return { canvas, ctx };
}

// Whole tenths that have passed, as on the rehearsal clock.
function videoClock(time: number) {
  const tenths = Math.floor(time * 10 + 1e-6),
    seconds = Math.floor(tenths / 10),
    pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)}.${tenths % 10}`;
}

/** Everything that never moves: surroundings, title, floor and objects. */
function drawScenery(
  ctx: Context,
  data: Routine,
  floor: Box,
  wings: Box[],
  image: HTMLImageElement | undefined,
) {
  const { width, depth } = stageSettings(data),
    { background, obstacles = [] } = data,
    middle = floor.x + floor.width / 2,
    center = floor.y + floor.height / 2;
  ctx.fillStyle = house;
  ctx.fillRect(0, 0, videoWidth, videoHeight);
  const light = ctx.createRadialGradient(
    middle,
    center,
    0,
    middle,
    center,
    760,
  );
  light.addColorStop(0, glow);
  light.addColorStop(1, house);
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, videoWidth, videoHeight);

  wings.forEach((box, i) => {
    roundRect(ctx, box, 12);
    ctx.fillStyle = panel;
    ctx.fill();
    ctx.strokeStyle = panelEdge;
    ctx.lineWidth = 1;
    ctx.stroke();
    setFont(ctx, 14, 650);
    const name = i ? tr("Right wing") : tr("Left wing");
    text(ctx, name, box.x + box.width / 2, box.y + wingTitle / 2 + 2, dim);
  });

  ctx.save();
  ctx.shadowColor = "#00000066";
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = floorColor;
  ctx.fillRect(floor.x, floor.y, floor.width, floor.height);
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.rect(floor.x, floor.y, floor.width, floor.height);
  ctx.clip();
  if (background && image) drawBackground(ctx, image, background, floor);
  // Squares are measured from the left and back edges.
  const longest = Math.max(width, depth),
    step = longest > 25 ? Math.ceil(longest / 20) : longest < 3 ? 0.25 : 1,
    scale = floor.width / width;
  ctx.strokeStyle = gridColor;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = step; x < width - 1e-6; x += step) {
    const line = Math.round(floor.x + x * scale) + 0.5;
    ctx.moveTo(line, floor.y);
    ctx.lineTo(line, floor.y + floor.height);
  }
  for (let y = step; y < depth - 1e-6; y += step) {
    const line = Math.round(floor.y + y * scale) + 0.5;
    ctx.moveTo(floor.x, line);
    ctx.lineTo(floor.x + floor.width, line);
  }
  ctx.stroke();
  ctx.strokeStyle = axis;
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  ctx.moveTo(middle, floor.y);
  ctx.lineTo(middle, floor.y + floor.height);
  ctx.moveTo(floor.x, center);
  ctx.lineTo(floor.x + floor.width, center);
  ctx.stroke();
  ctx.setLineDash([]);
  for (const object of obstacles) drawObject(ctx, object, floor);
  // Names come last, so no other object covers them.
  for (const object of obstacles) nameObject(ctx, object, floor);
  ctx.restore();
  ctx.strokeStyle = axis;
  ctx.lineWidth = 2;
  ctx.strokeRect(floor.x - 1, floor.y - 1, floor.width + 2, floor.height + 2);
}

// Places the image as CSS object-fit does. The caller clips it to the floor.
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

function objectBox({ x, y, width, height }: Obstacle, floor: Box): Box {
  return {
    x: floor.x + ((x - width / 2) / 100) * floor.width,
    y: floor.y + ((y - height / 2) / 100) * floor.height,
    width: (width / 100) * floor.width,
    height: (height / 100) * floor.height,
  };
}

// Props are solid and zones hatched, so they differ without color too.
function drawObject(ctx: Context, object: Obstacle, floor: Box) {
  const { kind, shape } = object,
    box = objectBox(object, floor),
    outline = () => {
      if (shape === "rect") return roundRect(ctx, box, 4);
      ctx.beginPath();
      ctx.ellipse(
        box.x + box.width / 2,
        box.y + box.height / 2,
        box.width / 2,
        box.height / 2,
        0,
        0,
        2 * Math.PI,
      );
    };
  // The border stays inside the object's own area.
  ctx.save();
  outline();
  ctx.clip();
  if (kind === "prop") {
    ctx.fillStyle = mix(propColor, floorColor, 0.7);
    ctx.fill();
  } else {
    ctx.fillStyle = danger + "14";
    ctx.fill();
    ctx.beginPath();
    for (let x = 0; x < box.width + box.height; x += 11) {
      ctx.moveTo(box.x + x, box.y);
      ctx.lineTo(box.x + x - box.height, box.y + box.height);
    }
    ctx.strokeStyle = danger + "61";
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
  outline();
  ctx.strokeStyle = kind === "prop" ? propColor : danger;
  ctx.lineWidth = 4;
  ctx.setLineDash(kind === "prop" ? [] : [7, 5]);
  ctx.stroke();
  ctx.restore();
}

function nameObject(ctx: Context, object: Obstacle, floor: Box) {
  const box = objectBox(object, floor),
    size = clamp(floor.width * 0.02, 13, 18),
    room = Math.min(floor.width, Math.max(box.width, floor.width * 0.22, 80));
  setFont(ctx, size, 650);
  const { lines } = wrapText(ctx, object.name, room - 10, 2),
    width = Math.max(...lines.map((line) => ctx.measureText(line).width)) + 10,
    height = lines.length * size * 1.2 + 2,
    down = object.y > 50 ? -1 : 1,
    // A name that would hide a low object goes beside it, towards mid-stage.
    shift =
      height + 8 > box.height ? down * ((height + box.height) / 2 + 2) : 0,
    x = clamp(
      box.x + box.width / 2,
      floor.x + width / 2,
      floor.x + floor.width - width / 2,
    ),
    y = clamp(
      box.y + box.height / 2 + shift,
      floor.y + height / 2,
      floor.y + floor.height - height / 2,
    );
  roundRect(ctx, { x: x - width / 2, y: y - height / 2, width, height }, 5);
  ctx.fillStyle = floorColor + "db";
  ctx.fill();
  const color = object.kind === "zone" ? mix(danger, house, 0.22) : nameColor;
  lines.forEach((line, i) =>
    text(ctx, line, x, y + (i + 0.5 - lines.length / 2) * size * 1.2, color),
  );
}

// Dancers are drawn once at twice their size, so they glide between pixels
// without shimmering and frames need no text layout or shadows.
type Sprite = { canvas: HTMLCanvasElement; width: number; height: number };
const detail = 2;

function discSprite(
  color: string,
  initial: string,
  size: number,
): Sprite {
  const width = size + 16,
    { canvas, ctx } = layer(width, width, detail),
    middle = width / 2;
  ctx.beginPath();
  ctx.arc(middle, middle, size / 2, 0, 2 * Math.PI);
  ctx.save();
  ctx.shadowColor = "#23253e50";
  // Shadows ignore the scale.
  ctx.shadowBlur = 6 * detail;
  ctx.shadowOffsetY = 2 * detail;
  ctx.fillStyle = white;
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.arc(middle, middle, size / 2 - 2, 0, 2 * Math.PI);
  ctx.fillStyle = color;
  ctx.fill();
  setFont(ctx, size * 0.46, 700);
  text(ctx, initial, middle, middle + size * 0.025, textOn(color));
  return { canvas, width, height: width };
}

function nameSprite(
  measure: Context,
  name: string,
  size: number,
  room: number,
  { line: lines, pad } = { line: 1.25, pad: 8 },
): Sprite {
  const line = fitLine(
      measure,
      name,
      size,
      650,
      room - pad,
      Math.max(Math.min(13, size), size * 0.7),
    ),
    width = line.width + pad,
    height = size * lines,
    { canvas, ctx } = layer(width, height, detail);
  roundRect(ctx, { x: 0, y: 0, width, height }, 5);
  ctx.fillStyle = floorColor + "e6";
  ctx.fill();
  setFont(ctx, line.size, 650);
  text(ctx, line.value, width / 2, height / 2 + size * 0.03, nameColor);
  return { canvas, width, height };
}

function drawFacing(
  ctx: Context,
  x: number,
  y: number,
  size: number,
  facing: number,
) {
  const angle = (facing * Math.PI) / 180,
    sin = Math.sin(angle),
    cos = Math.cos(angle),
    em = size * 0.46,
    base = size / 2 - 2 - 0.12 * em,
    corner = (forward: number, across: number, first = false) => {
      const px = x + forward * sin + across * cos,
        py = y + across * sin - forward * cos;
      if (first) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    };
  ctx.beginPath();
  corner(base + 0.56 * em, 0, true);
  corner(base, 0.38 * em);
  corner(base + 0.11 * em, 0);
  corner(base, -0.38 * em);
  ctx.closePath();
  ctx.strokeStyle = white;
  ctx.lineWidth = Math.max(3.5, size * 0.075);
  ctx.stroke();
  ctx.fillStyle = arrow;
  ctx.fill();
}

type Slot = { x: number; y: number; scale: number };
type Move = {
  from: Point;
  to: Point;
  control?: PathControl | null;
  timing?: MoveTiming | null;
  waits: boolean; // Stays in the wing throughout.
  facing: Facing;
};

/** One place in the wing for each dancer who ever waits there, upstage first. */
function wingSlots(
  forms: Formation[],
  wing: "left" | "right",
  box: Box,
  size: number,
  cell: { width: number; height: number }, // A dancer at full size.
) {
  const depths = new Map<number, number[]>();
  for (const { wings, points } of forms)
    wings?.forEach((at, i) => {
      if (at === wing) depths.set(i, [...(depths.get(i) ?? []), points[i][1]]);
    });
  const mean = (i: number) => {
    const values = depths.get(i)!;
    return values.reduce((a, b) => a + b) / values.length;
  };
  const ids = [...depths.keys()].sort((a, b) => mean(a) - mean(b) || a - b),
    slots = new Map<number, Slot>();
  const height = box.height - wingTitle - 4;
  let columns = 1,
    scale = 0;
  for (let n = 1; n <= Math.max(1, ids.length); n++) {
    const fit = Math.min(
      1,
      48 / size,
      (box.width - 8) / n / cell.width,
      height / Math.ceil(ids.length / n) / cell.height,
    );
    if (fit > scale + 1e-9) [columns, scale] = [n, fit];
  }
  const rows = Math.ceil(ids.length / columns),
    rowHeight = Math.min(height / rows, cell.height * scale * 1.25);
  ids.forEach((i, n) => {
    const row = Math.floor(n / columns),
      inRow = Math.min(columns, ids.length - row * columns);
    slots.set(i, {
      x:
        box.x +
        box.width / 2 +
        ((n % columns) - (inRow - 1) / 2) * ((box.width - 8) / columns),
      // The name hangs below the marker.
      y:
        box.y +
        wingTitle +
        (row + 0.5) * rowHeight -
        (cell.height / 2 - size * 0.68) * scale,
      scale,
    });
  });
  return slots;
}

/** Widest name that stays clear of others in the same row on the floor. */
function nameRoom(forms: Formation[], count: number, floor: Box, size: number) {
  const room: number[] = Array(count).fill(170);
  for (const { points, wings } of forms)
    for (let i = 0; i < count; i++)
      for (let j = 0; j < i; j++) {
        if (wings?.[i] || wings?.[j]) continue;
        const dx = (Math.abs(points[i][0] - points[j][0]) * floor.width) / 100,
          dy = (Math.abs(points[i][1] - points[j][1]) * floor.height) / 100;
        if (dy > size * 0.4 || dx < size * 0.7) continue;
        room[i] = Math.min(room[i], dx - 4);
        room[j] = Math.min(room[j], dx - 4);
      }
  return room.map((width) => Math.max(width, 64));
}

/**
 * Prepares a routine for a 1280 × 720 video. The result draws the complete,
 * opaque frame for an absolute time in seconds, in any order, and leaves the
 * context's state as it was. Movement is that of rehearsal playback.
 */
export async function prepareVideoFrame(
  data: Routine,
): Promise<(ctx: CanvasRenderingContext2D, time: number) => void> {
  const fonts = globalThis.document?.fonts;
  const [image] = await Promise.all([
    data.background && loadBackground(data.background),
    // Without the app's font, for example offline, the system's will do.
    fonts?.load("700 40px Inter").catch(() => {}),
  ]);
  await fonts?.ready;

  const { dancers, forms, counts = [] } = data,
    { width, depth } = stageSettings(data),
    winged = forms.some((form) => form.wings?.some(Boolean));
  const scenery = layer(videoWidth, videoHeight),
    pen = scenery.ctx;

  // Count notes share one place below the stage, kept free from the start.
  const notes = new Map<string, string[]>();
  setFont(pen, 20, 500);
  for (const { note } of counts)
    if (note?.trim())
      notes.set(
        note,
        wrapText(pen, note.replace(/\s+/g, " "), videoWidth - 2 * side, 2)
          .lines,
      );
  const noteLines = Math.max(0, ...[...notes.values()].map((v) => v.length)),
    footer = noteLines ? noteLines * 26 + 14 : 0;

  // Leave room for markers, facing and names at the edges of the floor.
  const top = headerHeight + 46,
    bottom = videoHeight - footer - 92,
    beside = winged ? wingGap + wingWidth + 20 : 90,
    scale = Math.min((videoWidth - 2 * beside) / width, (bottom - top) / depth),
    floor: Box = {
      x: (videoWidth - width * scale) / 2,
      y: top + (bottom - top - depth * scale) / 2,
      width: width * scale,
      height: depth * scale,
    };
  const crowd = Math.min(1, Math.sqrt(10 / dancers.length)),
    usual = clamp(
      Math.min(floor.width * 0.095, floor.height * 0.14) * crowd,
      28,
      96,
    ),
    fontSize = clamp(usual * 0.34, 15, 26);
  setFont(pen, 100, 650);
  const { size, crowded, fonts: types, cuts } = fitMarkers(
      data,
      floor.width,
      { size: usual, font: fontSize, line: 1.25, gap: 3, pad: 8, widest: 170 },
      dancers.map(({ name }) => pen.measureText(name).width / 100),
    ),
    rooms = nameRoom(forms, dancers.length, floor, size),
    initials = markerInitials(
      dancers.map(({ name }) => name),
      !types,
    );
  const sprites = dancers.map(({ name, color }, i) => {
    // An arrow towards the audience would end up below the name.
    const lowered = forms.some((form) => form.facing?.[i] === 180),
      whole = crowded
        ? nameSprite(pen, name, types?.[i] ?? fontSize, 170, crowdedName)
        : nameSprite(pen, name, fontSize, rooms[i]);
    return {
      disc: discSprite(color, initials[i], size),
      name: whole,
      // In a crowd, names end where a neighbor is too close.
      names: forms.map((_, index) => {
        const room = crowded && cuts[index]?.[i];
        return room
          ? nameSprite(pen, name, types?.[i] ?? fontSize, room, crowdedName)
          : whole;
      }),
      below:
        size / 2 + (lowered ? size * 0.23 : crowded ? crowdedName.gap : 3),
    };
  });

  const tall = Math.max(floor.height, 330),
    wingBox = (x: number): Box => ({
      x,
      y: clamp(
        floor.y + (floor.height - tall) / 2,
        headerHeight + 8,
        videoHeight - footer - 20 - tall,
      ),
      width: wingWidth,
      height: tall,
    }),
    boxes = winged
      ? [
          wingBox(floor.x - wingGap - wingWidth),
          wingBox(floor.x + floor.width + wingGap),
        ]
      : [];
  const cell = {
    width: Math.max(size, ...sprites.map(({ name }) => name.width)) + 6,
    height: size * 1.2 + size * 0.23 + fontSize * 1.25,
  };
  const [left, right] = (["left", "right"] as const).map((wing, i) =>
    boxes[i]
      ? wingSlots(forms, wing, boxes[i], size, cell)
      : new Map<number, Slot>(),
  );

  drawScenery(pen, data, floor, boxes, image);
  const middle = videoWidth / 2;
  setFont(pen, 14, 700);
  text(pen, tr("BACKSTAGE"), middle, floor.y - 22, dim);
  text(pen, tr("AUDIENCE"), middle, floor.y + floor.height + 78, white);

  // Header texts. The title is the same throughout.
  const titleRoom = videoWidth - 2 * side - (counts.length ? 420 : 200),
    heading = (value: string, headingSize: number, weight: number) => ({
      ...fitLine(pen, value, headingSize, weight, titleRoom),
      weight,
    }),
    title = heading(data.title, 22, 650);
  setFont(pen, title.size, title.weight);
  text(pen, title.value, side, 24, lilac, "left");
  setFont(pen, 16, 600);
  text(pen, routineRevision(data), videoWidth - side, 90, dim, "right");
  setFont(pen, 40, 700);
  const digit = Math.max(
    ...Array.from("0123456789", (d) => pen.measureText(d).width),
  );
  if (counts.length) {
    setFont(pen, 14, 650);
    text(pen, tr("Last marked"), videoWidth - side - 250, 43, dim, "right");
    text(pen, tr("count"), videoWidth - side - 250, 62, dim, "right");
  }

  let edge = 0;
  const scenes = forms.map((form, index) => {
    const next: Formation | undefined = forms[index + 1],
      begin = edge;
    edge += form.duration;
    const place = tr("Formation {0} of {1}", index + 1, forms.length);
    return {
      end: edge,
      travel: next ? form.travel : 0,
      leaves: begin + form.duration - form.travel,
      name: heading(form.name, 34, 750),
      hold: heading(place, 18, 500),
      moving: heading(
        next ? tr("{0}  ·  Moving to {1}", place, next.name) : place,
        18,
        500,
      ),
      moves: dancers.map((_, i): Move => {
        const from = wingPoint(form.points[i], form.wings?.[i]);
        return {
          from,
          to: next ? wingPoint(next.points[i], next.wings?.[i]) : from,
          control: form.controls?.[i],
          timing: form.timings?.[i],
          waits: staysOff(form, next, i),
          facing: form.facing?.[i] ?? null,
        };
      }),
    };
  });

  function position(i: number, move: Move, progress: number): Slot {
    const t = move.waits ? 0 : moveProgress(progress, move.timing),
      [x, y] = pathPoint(move.from, move.to, move.control, t),
      spot = {
        x: floor.x + (x / 100) * floor.width,
        y: floor.y + (y / 100) * floor.height,
        scale: 1,
      },
      slot = x < 0 ? left.get(i) : x > 100 ? right.get(i) : undefined;
    if (!slot) return spot;
    // Exact on the floor. Offstage, the path bends to the dancer's own place,
    // which it reaches where the wing's position is, 10% beside the floor.
    const off = clamp(Math.max(-x, x - 100) / 10, 0, 1),
      bend = off * off * (3 - 2 * off);
    return {
      x: lerp(spot.x, slot.x, bend),
      y: lerp(spot.y, slot.y, bend),
      scale: lerp(1, slot.scale, bend),
    };
  }

  return (ctx, value) => {
    const time = Number.isFinite(value) ? Math.max(0, value) : 0;
    let index = 0;
    // The last formation holds for as long as the music lasts.
    while (index < scenes.length - 1 && time >= scenes[index].end - 1e-8)
      index++;
    const scene = scenes[index],
      progress = scene.travel
        ? clamp((time - scene.leaves) / scene.travel, 0, 1)
        : 0;
    ctx.save();
    try {
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
      ctx.filter = "none";
      ctx.shadowColor = "transparent";
      ctx.setLineDash([]);
      ctx.lineJoin = "round";
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(scenery.canvas, 0, 0);

      const moving = scene.travel > 0 && time >= scene.leaves,
        lines = [
          { ...scene.name, y: 57, color: white },
          { ...(moving ? scene.moving : scene.hold), y: 88, color: dim },
        ];
      for (const line of lines) {
        setFont(ctx, line.size, line.weight);
        text(ctx, line.value, side, line.y, line.color, "left");
      }

      // Digits keep their places while the time runs.
      setFont(ctx, 40, 700);
      let x = videoWidth - side;
      for (const char of Array.from(videoClock(time)).reverse()) {
        const cellWidth = /\d/.test(char) ? digit : digit * 0.5;
        text(ctx, char, x - cellWidth / 2, 54, white);
        x -= cellWidth;
      }

      if (counts.length) {
        const mark = countAt(data, time),
          box = { x: videoWidth - side - 238, y: 24, width: 58, height: 58 };
        roundRect(ctx, box, 12);
        ctx.fillStyle = mark ? primary : panel;
        ctx.fill();
        // A new count lights up briefly.
        const flash = mark ? 1 - (time - mark.time) / 0.3 : 0;
        if (flash > 0) {
          ctx.globalAlpha = 0.45 * Math.min(1, flash);
          ctx.fillStyle = white;
          ctx.fill();
          ctx.globalAlpha = 1;
        }
        setFont(ctx, 38, 800);
        text(
          ctx,
          mark ? String(mark.count) : "–",
          box.x + box.width / 2,
          box.y + box.height / 2 + 2,
          mark ? white : dim,
        );
        const note = mark?.note && notes.get(mark.note);
        if (note) {
          setFont(ctx, 20, 500);
          note.forEach((line, i) =>
            text(ctx, line, middle, videoHeight - footer + 13 + i * 26, white),
          );
        }
      }

      const places = scene.moves.map((move, i) => position(i, move, progress));
      places.forEach((at, i) => {
        const { disc } = sprites[i],
          { facing } = scene.moves[i],
          w = disc.width * at.scale;
        ctx.drawImage(disc.canvas, at.x - w / 2, at.y - w / 2, w, w);
        if (facing !== null)
          drawFacing(ctx, at.x, at.y, size * at.scale, facing);
      });
      // Names go last, so no other marker hides them.
      places.forEach((at, i) => {
        const { names, below } = sprites[i],
          name = names[index],
          w = name.width * at.scale;
        // They would be unreadable on the floor, but not in the wings.
        if (!types && Math.abs(at.x - middle) < floor.width / 2) return;
        ctx.drawImage(
          name.canvas,
          at.x - w / 2,
          at.y + below * at.scale,
          w,
          name.height * at.scale,
        );
      });
    } finally {
      ctx.restore();
    }
  };
}
