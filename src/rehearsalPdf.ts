import { language, tr } from "./i18n";
import { routineRevision } from "./routineRevision";
import { countAt } from "./counts";
import { pathMoves } from "./paths";
import { ink, setDirection, setFont, wrapText } from "./canvasText";
import { cueLabel } from "./cues";
import { drawFormation } from "./formationImage";
import type { PdfLayout } from "./exportFiles";
import type { Formation, Routine } from "./model";
import { PdfPages } from "./pdfPages";
import { personalCues } from "./personalCues";
import { staysOff } from "./selection";
import { loadBackground } from "./stageBackground";

type Options = {
  revision?: string;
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
      return tr(
        "Stay offstage · {0} wing now, {1} wing at {2}",
        tr(from),
        tr(to),
        clock(end),
      );
    return tr(
      "{0} until {1}",
      from
        ? tr("Wait in the") +
            " " +
            tr(from) +
            (language === "de" ? "" : " wing")
        : tr("Hold onstage"),
      clock(end),
    );
  }
  if (
    !from &&
    !to &&
    !pathMoves(form.points[who], next.points[who], form.controls?.[who])
  )
    return tr("Hold position until {0}", clock(end));
  const [a, b] = form.timings?.[who] ?? [0, 1];
  const at = (fraction: number) => clock(end - form.travel * (1 - fraction));
  const move = from
    ? tr("Enter from the {0} wing", tr(from))
    : to
      ? tr("Exit to the {0} wing", tr(to))
      : tr("Onstage");
  if (!form.travel) return tr("{0}    ·    Change at {1}", move, clock(end));
  return tr("{0}    ·    Depart {1}    ·    Arrive {2}", move, at(a), at(b));
}

const accent = "#5537bd",
  muted = "#53566e";
const width = 595,
  height = 842,
  margin = 36,
  body = width - 2 * margin,
  // The lowest baseline above the footer, and the first on a continuation page.
  bottom = 774,
  top = 171,
  // Step cues have their times on the left and the instruction beside them.
  stepX = margin + 135,
  stepWidth = width - margin - stepX;

export async function rehearsalPdf(
  data: Routine,
  options: Options,
): Promise<Blob> {
  const { layout, paths, revision = routineRevision(data) } = options;
  const focus = layout === "personal" ? options.focus : null;
  if (layout === "personal" && (focus === null || !data.dancers[focus]))
    throw new Error(tr("Choose a dancer for the personal PDF."));
  if (!data.forms.length)
    throw new Error(tr("Add a formation before exporting."));
  await document.fonts.ready;
  // Decoded once, for the diagrams on every page.
  const image = data.background && (await loadBackground(data.background));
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
          ? tr("OVERVIEW")
          : tr("FORMATION DETAILS")
        : tr("PERSONAL   /") + "   " + data.dancers[focus].name,
      width - margin,
      45,
      11,
      body - 100,
      accent,
      700,
    );
    text(tr("Page {0}", ++page), width - margin, 809, 10, 90, muted);
    ctx.textAlign = "left";
    text(data.title, margin, 75, 22, body, ink, 750);
    rule(89);
    rule(788);
    text(data.title, margin, 809, 10, body - 190, muted);
    text(revision, width - margin - 165, 809, 10, 95, muted);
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

  const counts = focus === null ? [] : (data.counts ?? []);
  let countIndex = 0;
  let start = 0;
  try {
    for (const [i, form] of data.forms.entries()) {
      const next = data.forms[i + 1],
        end = start + form.duration;
      const title = `${String(i + 1).padStart(2, "0")}    ${form.name}`;
      const span = clock(start) + " – " + clock(end);
      const travel = next ? form.travel : 0;
      const timing = tr(
        "Hold {0} s    ·    Travel {1} s",
        +(form.duration - travel).toFixed(2),
        +travel.toFixed(2),
      );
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
          next ? tr("Next   /") + "   " + next.name : tr("Final formation"),
          margin,
          589,
          12,
          body,
          ink,
          700,
        );
        let y = 603;
        if (focus !== null) {
          ctx.fillStyle = "#f6e3ec";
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
        const turnPage = async (heading: string) => {
          await pdf.add(canvas);
          header();
          text(title, margin, 122, 19, body, ink, 700);
          text(heading, margin, 146, 10, body, accent, 750);
          y = top;
        };
        // The song may run on after the last formation, and so may its cues.
        const steps =
          focus === null
            ? []
            : personalCues(data, focus, start, next ? end : Infinity);
        for (const [n, step] of steps.entries()) {
          setFont(ctx, 11, 700);
          const names = wrapText(ctx, cueLabel(data, step), stepWidth).lines;
          setFont(ctx, 12, 500);
          const rows = [
            ...names.map((line) => ({ line, name: true })),
            ...wrapText(ctx, step.text, stepWidth).lines.map((line) => ({
              line,
              name: false,
            })),
          ];
          // Tolerates boundaries that are sums of decimal durations.
          const status =
            step.start < start - 1e-9
              ? tr("From previous formation")
              : step.start > end - 1e-9
                ? tr("After final formation")
                : "";
          const mark = countAt(data, step.start);
          const details = [
            status,
            mark
              ? tr("Last mark: {0} at {1}", mark.count, clock(mark.time))
              : "",
          ].filter(Boolean);
          const tall = Math.max(rows.length - 1, details.length) * 16;
          if (!n) y += 41;
          // Whole cues move to the next page. Only one that is taller than a
          // page is split, and it starts at the top.
          if (y + tall > bottom && y > top)
            await turnPage(
              tr("STEP CUES") + (n ? "   " + tr("/   CONTINUED") : ""),
            );
          else if (!n)
            text(tr("STEP CUES"), margin, y - 23, 10, body, accent, 750);
          let last = y;
          const times = () => {
            const span = clock(step.start) + " – " + clock(step.end);
            text(span, margin, y, 11, 125, accent, 700);
            last = y;
            for (const detail of details) {
              last += 16;
              text(detail, margin, last, 10, 125, muted, 600);
            }
          };
          times();
          for (const [k, { line, name }] of rows.entries()) {
            if (y > bottom) {
              await turnPage(tr("STEP CUES   /   CONTINUED"));
              times();
            }
            if (name) text(line, stepX, y, 11, stepWidth, accent, 700);
            else text(line, stepX, y, 12, stepWidth);
            if (k < rows.length - 1) y += 16;
          }
          y = Math.max(y, last) + 26;
        }
        // Each recorded mark belongs to one formation, including song tails.
        const firstCount = countIndex;
        while (countIndex < counts.length) {
          const mark = counts[countIndex];
          if (next && mark.time >= end - 1e-9) break;
          setFont(ctx, 12, 500);
          const lines = mark.note
            ? wrapText(ctx, mark.note, stepWidth).lines
            : [];
          const first = countIndex === firstCount;
          if (first) y += 41;
          if (y + Math.max(0, lines.length - 1) * 16 > bottom)
            await turnPage(
              first ? tr("MARKED COUNTS") : tr("MARKED COUNTS   /   CONTINUED"),
            );
          else if (first)
            text(tr("MARKED COUNTS"), margin, y - 23, 10, body, accent, 750);
          const label = tr("{0} · Count {1}", clock(mark.time), mark.count);
          text(label, margin, y, 11, 125, accent, 700);
          for (const [k, line] of lines.entries()) {
            if (k) y += 16;
            if (y > bottom) {
              await turnPage(tr("MARKED COUNTS   /   CONTINUED"));
              text(label, margin, y, 11, 125, accent, 700);
            }
            text(line, stepX, y, 12, stepWidth);
          }
          y += 22;
          countIndex++;
        }
        const hasEntries = steps.length > 0 || countIndex > firstCount;
        const note = form.note.trim();
        if (!hasEntries || note) {
          setFont(ctx, 12, 500);
          const lines = wrapText(ctx, form.note, body).lines;
          y += 41;
          // After cues, the heading needs room for the first lines of the note.
          if (hasEntries && y + (Math.min(lines.length, 2) - 1) * 18 > bottom)
            await turnPage(tr("REHEARSAL NOTES"));
          else
            text(tr("REHEARSAL NOTES"), margin, y - 23, 10, body, accent, 750);
          for (const line of lines) {
            if (y > bottom)
              await turnPage(tr("REHEARSAL NOTES   /   CONTINUED"));
            text(line, margin, y, 12);
            y += 18;
          }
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
