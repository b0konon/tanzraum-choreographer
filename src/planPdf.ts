import { language, tr } from "./i18n";
import { ink, setDirection, setFont, wrapText } from "./canvasText";
import { exportName } from "./exportFiles";
import type { RehearsalPlan, Routine } from "./model";
import { PdfPages } from "./pdfPages";

const accent = "#5537bd",
  muted = "#53566e";
const width = 595,
  height = 842,
  margin = 36,
  body = width - 2 * margin,
  // The lowest baseline above the footer, and the first on a continuation page.
  bottom = 774,
  top = 146,
  // Checklist text starts to the right of its box.
  itemX = margin + 26,
  itemWidth = width - margin - itemX;

const day = () =>
  new Intl.DateTimeFormat(language === "de" ? "de-DE" : "en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    // Plan dates have no time zone, so the printed day must not depend on one.
    timeZone: "UTC",
  });

function clock(seconds: number) {
  const ticks = Math.round(seconds * 100);
  return `${Math.floor(ticks / 6000)}:${((ticks % 6000) / 100).toFixed(2).padStart(5, "0")}`;
}

/** Prints one saved rehearsal plan as an A4 checklist. */
export async function planPdf(
  data: Routine,
  plan: RehearsalPlan,
): Promise<File> {
  const date = day().format(new Date(plan.date));
  await document.fonts.ready;
  const pdf = new PdfPages(),
    canvas = document.createElement("canvas");
  // Work in points, rasterized at 216 dpi using the browser's font fallback.
  canvas.width = width * 3;
  canvas.height = height * 3;
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) throw new Error(tr("Could not create the PDF canvas."));
  const ctx = context;
  ctx.scale(3, 3);
  function text(
    value: string,
    x: number,
    y: number,
    size: number,
    color = ink,
    weight = 500,
  ) {
    ctx.fillStyle = color;
    setFont(ctx, size, weight);
    setDirection(ctx, value);
    ctx.fillText(value, x, y);
  }
  function wrap(
    value: string,
    size: number,
    weight = 500,
    max = body,
    lines?: number,
  ) {
    setFont(ctx, size, weight);
    return wrapText(ctx, value, max, lines).lines;
  }
  function rule(y: number) {
    ctx.fillStyle = "#d4d4e2";
    ctx.fillRect(margin, y, body, 0.75);
  }
  function checkbox(y: number, done: boolean) {
    ctx.fillStyle = done ? accent : muted;
    ctx.fillRect(margin, y - 11, 14, 14);
    if (!done) {
      ctx.fillStyle = "white";
      ctx.fillRect(margin + 1.25, y - 9.75, 11.5, 11.5);
      return;
    }
    ctx.strokeStyle = "white";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(margin + 3, y - 4);
    ctx.lineTo(margin + 6, y - 1);
    ctx.lineTo(margin + 11, y - 7.5);
    ctx.stroke();
  }
  let page = 0,
    y = 75;
  function sheet() {
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, width, height);
    text("TANZRAUM", margin, 45, 10, accent, 800);
    ctx.textAlign = "right";
    text(tr("REHEARSAL PLAN"), width - margin, 45, 11, accent, 700);
    text(tr("Page {0}", ++page), width - margin, 809, 10, muted);
    ctx.textAlign = "left";
    rule(788);
    // Only these repeated lines are shortened. Page 1 has the full titles.
    const [footer] = wrap(
      `${date}    ·    ${data.title}`,
      10,
      500,
      body - 100,
      1,
    );
    text(footer, margin, 809, 10, muted);
  }
  async function turnPage(heading: string) {
    await pdf.add(canvas);
    sheet();
    text(wrap(plan.title, 22, 750, body, 1)[0], margin, 75, 22, ink, 750);
    rule(89);
    text(heading, margin, top - 23, 10, accent, 750);
    y = top;
  }
  // Leaves room for a heading, unless the content below it belongs on a new page.
  async function section(heading: string, tall: number) {
    y += 41;
    if (y + tall > bottom) await turnPage(heading);
    else text(heading, margin, y - 23, 10, accent, 750);
  }

  try {
    const { items } = plan,
      done = items.filter((item) => item.done).length;
    sheet();
    for (const line of wrap(plan.title, 22, 750)) {
      text(line, margin, y, 22, ink, 750);
      y += 28;
    }
    text(date, margin, y - 3, 13, accent, 700);
    y += 17;
    for (const line of wrap(data.title, 12)) {
      // Imported routine titles have no length limit.
      if (y > bottom) await turnPage(tr("ROUTINE   /   CONTINUED"));
      text(line, margin, y, 12, muted);
      y += 16;
    }
    rule(y - 4);
    y += 22;
    if (y > bottom) await turnPage(tr("PROGRESS"));
    const progress = items.length
      ? tr("{0} of {1} done", done, items.length)
      : tr("No checklist items");
    text(progress, margin, y, 12, ink, 700);
    if (items.length) {
      const x = margin + 120,
        track = width - margin - x;
      ctx.fillStyle = "#e4e4ee";
      ctx.fillRect(x, y - 7, track, 5);
      ctx.fillStyle = accent;
      ctx.fillRect(x, y - 7, (track * done) / items.length, 5);
    }
    y += 12;

    for (const [n, item] of items.entries()) {
      const { start, end } = item;
      const rows = wrap(item.text, 12, 500, itemWidth).map((line) => ({
        line,
        time: false,
      }));
      if (start !== undefined && end !== undefined)
        rows.push({
          line: tr("Song {0} – {1}", clock(start), clock(end)),
          time: true,
        });
      const tall = (rows.length - 1) * 16;
      // Whole items move to the next page. Only one that is taller than a page
      // is split, and it starts at the top.
      if (!n) await section(tr("CHECKLIST"), tall);
      else if (y + tall > bottom && y > top)
        await turnPage(tr("CHECKLIST   /   CONTINUED"));
      checkbox(y, item.done);
      for (const [k, { line, time }] of rows.entries()) {
        if (y > bottom) await turnPage(tr("CHECKLIST   /   CONTINUED"));
        if (time) text(line, itemX, y, 11, accent, 700);
        else text(line, itemX, y, 12, item.done ? muted : ink);
        if (k < rows.length - 1) y += 16;
      }
      y += 26;
    }

    if (plan.notes.trim()) {
      const lines = wrap(plan.notes, 12);
      // The heading needs room for the first lines of the notes.
      await section(tr("NOTES"), (Math.min(lines.length, 2) - 1) * 18);
      for (const line of lines) {
        if (y > bottom) await turnPage(tr("NOTES   /   CONTINUED"));
        text(line, margin, y, 12);
        y += 18;
      }
    }
    await pdf.add(canvas);
    return new File(
      [pdf.finish()],
      exportName([plan.date, plan.title, data.title], "pdf"),
      { type: "application/pdf" },
    );
  } finally {
    canvas.width = canvas.height = 0;
  }
}
