import { tr } from "./i18n";
import { routineRevision } from "./routineRevision";
import { Zip, ZipPassThrough } from "fflate";
import { exportName, type ExportOptions } from "./exportFiles";
import type { Routine } from "./model";
import { rehearsalPdf } from "./rehearsalPdf";

export async function batchPdf(
  data: Routine,
  {
    indices,
    paths,
    signal,
    onProgress,
  }: Extract<ExportOptions, { format: "batch" }>,
): Promise<File> {
  signal?.throwIfAborted();
  const selected = new Set(indices);
  if (!selected.size) throw Error(tr("Choose at least one dancer to export."));
  if (selected.size !== indices.length)
    throw Error(tr("Choose each dancer only once."));
  for (const index of selected)
    if (!Number.isInteger(index) || index < 0 || index >= data.dancers.length)
      throw Error(tr("Choose dancers from the current roster."));

  // Pass-through entries emit synchronously. Keep the chunks as File parts
  // so we never allocate a second contiguous buffer for the whole archive.
  const parts: BlobPart[] = [];
  const archive = new Zip((error, chunk) => {
    if (error) throw error;
    parts.push(chunk);
  });
  const digits = Math.max(2, String(data.dancers.length).length);
  const revision = routineRevision(data);
  let completed = 0;
  for (const [focus, dancer] of data.dancers.entries()) {
    if (!selected.has(focus)) continue;
    signal?.throwIfAborted();
    const number = String(focus + 1).padStart(digits, "0");
    const name = exportName([number, dancer.name, data.title], "pdf");
    try {
      const pdf = await rehearsalPdf(data, {
        layout: "personal",
        revision,
        focus,
        paths,
      });
      signal?.throwIfAborted();
      const bytes = new Uint8Array(await pdf.arrayBuffer());
      signal?.throwIfAborted();
      const entry = new ZipPassThrough(name);
      archive.add(entry);
      entry.push(bytes, true);
    } catch (cause) {
      signal?.throwIfAborted();
      const detail = cause instanceof Error ? " " + cause.message : "";
      throw Error(tr("Could not export {0}.{1}", name, detail), { cause });
    }
    completed++;
    onProgress?.(completed, selected.size);
  }
  signal?.throwIfAborted();
  archive.end();
  return new File(parts, exportName([data.title, tr("personal PDFs")], "zip"), {
    type: "application/zip",
  });
}
