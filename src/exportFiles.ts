import { tr } from "./i18n";
import type { Routine } from "./model";
import { projectFiles } from "./storage";
import { recordVideo } from "./videoExport";

export { videoSupported } from "./videoExport";

export type PdfLayout = "overview" | "detailed" | "personal";
export type ExportOptions =
  | {
      format: "video";
      track: File | null;
      signal?: AbortSignal;
      onProgress?: (elapsed: number, total: number) => void;
    }
  | { format: "project"; track: File | null }
  | { format: "pdf"; layout: PdfLayout; focus: number | null; paths: boolean }
  | {
      format: "batch";
      paths: boolean;
      indices: number[];
      signal?: AbortSignal;
      onProgress?: (completed: number, total: number) => void;
    }
  | { format: "png"; index: number; focus: number | null; paths: boolean };

/** Joins the parts into a filename that every common file system accepts. */
export function exportName(parts: string[], extension: string) {
  const clean = (text: string) =>
    text
      .replace(/[\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]/gu, " ")
      .replace(/[\\/:*?"<>|]/g, "_")
      .replace(/\s+/g, " ")
      .trim();
  // Imported names have no length limit. File systems stop at 255 bytes.
  const short = (text: string) => {
    let kept = "";
    for (const character of clean(text)) {
      if (new TextEncoder().encode(kept + character).length > 72) break;
      kept += character;
    }
    return kept.trim();
  };
  const base = parts
    .map(short)
    .filter(Boolean)
    .join(" - ")
    .replace(/^[. ]+|[. ]+$/g, "");
  // Windows can't open files named after devices, such as CON or LPT1.
  const reserved = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(base);
  return (reserved ? "_" + base : base || "Tanzraum") + "." + extension;
}

/** Builds the chosen file. PDF and PNG code loads on first use. */
export async function createExport(
  data: Routine,
  options: ExportOptions,
): Promise<File> {
  if (options.format === "video") {
    const video = await recordVideo(data, options);
    const extension = video.type === "video/mp4" ? "mp4" : "webm";
    return new File([video], exportName([data.title], extension), {
      type: video.type,
    });
  }
  if (options.format === "project")
    return projectFiles.save({ data, track: options.track });
  if (options.format === "batch") {
    const { batchPdf } = await import("./batchPdf");
    return batchPdf(data, options);
  }
  const { focus, paths } = options,
    dancer = focus === null ? [] : [data.dancers[focus].name];
  if (options.format === "png") {
    const { index } = options,
      { formationPng } = await import("./formationImage");
    const image = await formationPng(data, index, { focus, paths });
    return new File(
      [image],
      exportName(
        [data.title, index + 1 + " " + data.forms[index].name, ...dancer],
        "png",
      ),
      { type: "image/png" },
    );
  }
  const { layout } = options;
  if (layout === "personal" && focus === null)
    throw Error(tr("Choose a dancer for a personal PDF."));
  const { rehearsalPdf } = await import("./rehearsalPdf");
  const pdf = await rehearsalPdf(data, { layout, focus, paths });
  return new File([pdf], exportName([data.title, layout, ...dancer], "pdf"), {
    type: "application/pdf",
  });
}
