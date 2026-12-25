import { pathMoves } from "./paths";
import { ink, setDirection, setFont, wrapText } from "./canvasText";
import { drawFormation } from "./formationImage";
import type { PdfLayout } from "./exportFiles";
import type { Formation, Routine } from "./model";
import { PdfPages } from "./pdfPages";
import { staysOff } from "./selection";
import { loadBackground } from "./stageBackground";

type Options = {
  layout: PdfLayout;
  focus: number | null;
  paths: boolean;
};

function clock(seconds: number) {
  const ticks = Math.round(seconds * 100);
  return `${Math.floor(ticks / 6000)}:${((ticks % 6000) / 100).toFixed(2).padStart(5, "0")}`;
}

function cue(
  form: Formation,
  next: Formation | undefined,
  who: number,
  end: number,
) {
  const from = form.wings?.[who],
    to = next?.wings?.[who];
  if (!next || staysOff(form, next, who)) {
    if (from && to && from !== to)
      return `Stay offstage · ${from} wing now, ${to} wing at ${clock(end)}`;
    return `${from ? "Wait in the " + from + " wing" : "Hold onstage"} until ${clock(end)}`;
  }
  if (
    !from &&
    !to &&
    !pathMoves(form.points[who], next.points[who], form.controls?.[who])
  )
    return `Hold position until ${clock(end)}`;
  const [a, b] = form.timings?.[who] ?? [0, 1];
  const at = (fraction: number) => clock(end - form.travel * (1 - fraction));
  const move = from
    ? `Enter from the ${from} wing`
    : to
      ? `Exit to the ${to} wing`
      : "Onstage";
  if (!form.travel) return `${move}    ·    Change at ${clock(end)}`;
  return `${move}    ·    Depart ${at(a)}    ·    Arrive ${at(b)}`;
}

const accent = "#5537bd",
  muted = "#53566e";
const width = 595,
  height = 842,
  margin = 36,
  body = width - 2 * margin;

export async function rehearsalPdf(
  data: Routine,
  options: Options,
): Promise<Blob> {
  const { layout, paths } = options;
  const focus = layout === "personal" ? options.focus : null;
  if (layout === "personal" && (focus === null || !data.dancers[focus]))
    throw new Error("Choose a dancer for the personal PDF.");
  if (!data.forms.length) throw new Error("Add a formation before exporting.");
  await document.fonts.ready;
  // Decoded once, for the diagrams on every page.
  const image = data.background && (await loadBackground(data.background));
  const pdf = new PdfPages(),
    canvas = document.createElement("canvas");
  // Work in points, rasterized at 216 dpi using the browser's font fallback.
  canvas.width = width * 3;
  canvas.height = height * 3;
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) throw new Error("Could not create the PDF canvas.");
  const ctx = context;
  ctx.scale(3, 3);
  function text(
    value: string,
    x: number,
    y: number,
    size: number,
    max = body,
    color = ink,
    weight = 500,
  ) {
    ctx.fillStyle = color;
    setFont(ctx, size, weight);
    setDirection(ctx, value);
    ctx.fillText(value, x, y, max);
  }
  function rule(y: number) {
    ctx.fillStyle = "#d4d4e2";
    ctx.fillRect(margin, y, body, 0.75);
  }
  let page = 0;
  function header() {
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, width, height);
    text("TANZRAUM", margin, 45, 10, 90, accent, 800);
    ctx.textAlign = "right";
    text(
      focus === null
        ? layout === "overview"
          ? "OVERVIEW"
          : "FORMATION DETAILS"
        : "PERSONAL   /   " + data.dancers[focus].name,
      width - margin,
      45,
      11,
      body - 100,
      accent,
      700,
    );
    text(`Page ${++page}`, width - margin, 809, 10, 90, muted);
    ctx.textAlign = "left";
    text(data.title, margin, 75, 22, body, ink, 750);
    rule(89);
    rule(788);
    text(data.title, margin, 809, 10, body - 100, muted);
  }
  function diagram(index: number, x: number, y: number, w: number, h: number) {
    ctx.save();
    drawFormation(
      ctx,
      data,
      index,
      { x, y, width: w, height: h },
      { focus, paths },
      image,
    );
    ctx.restore();
  }

  let start = 0;
  try {
    for (const [i, form] of data.forms.entries()) {
      const next = data.forms[i + 1],
        end = start + form.duration;
      const title = `${String(i + 1).padStart(2, "0")}    ${form.name}`;
      const span = clock(start) + " – " + clock(end);
      const travel = next ? form.travel : 0;
      const timing = `Hold ${+(form.duration - travel).toFixed(2)} s    ·    Travel ${+travel.toFixed(2)} s`;
      if (layout === "overview") {
        if (i % 4 === 0) header();
        const w = (body - 19) / 2,
          x = margin + (i % 2) * (w + 19),
          y = 119 + (i % 4 >= 2 ? 342 : 0);
        text(title, x, y, 14, w, ink, 700);
        text(span, x, y + 19, 10, w, accent, 650);
        text(timing, x, y + 35, 10, w, muted);
        diagram(i, x, y + 44, w, 243);
        if (i % 4 === 2) rule(428);
        if (i % 4 === 3 || !next) await pdf.add(canvas);
      } else {
        header();
        text(title, margin, 122, 19, body, ink, 700);
        text(span, margin, 146, 12, 175, accent, 700);
        text(timing, margin + 185, 146, 11, body - 185, muted);
        diagram(i, margin, 164, body, 397);
        text(
          next ? "Next   /   " + next.name : "Final formation",
          margin,
          589,
          12,
          body,
          ink,
          700,
        );
        let y = 603;
        if (focus !== null) {
          ctx.fillStyle = "#f0edff";
          ctx.fillRect(margin, y, body, 34);
          text(
            cue(form, next, focus, end),
            margin + 10,
            y + 21,
            11,
            body - 20,
            accent,
            700,
          );
          y += 46;
        }
        text("REHEARSAL NOTES", margin, y + 18, 10, body, accent, 750);
        y += 41;
        setFont(ctx, 12, 500);
        for (const line of wrapText(ctx, form.note, body).lines) {
          if (y > 774) {
            await pdf.add(canvas);
            header();
            text(title, margin, 122, 19, body, ink, 700);
            text(
              "REHEARSAL NOTES   /   CONTINUED",
              margin,
              146,
              10,
              body,
              accent,
              750,
            );
            y = 171;
          }
          text(line, margin, y, 12);
          y += 18;
        }
        await pdf.add(canvas);
      }
      start = end;
    }
    return pdf.finish();
  } finally {
    canvas.width = canvas.height = 0;
  }
}
