import { tr } from "./i18n";
import { createExport, type ExportOptions } from "./exportFiles";
import type { Routine } from "./model";
import { holdUpdates } from "./updates";

export type ExportJob = { data: Routine; options: ExportOptions };
export type ExportResult = { file: File } | { error: string };

/**
 * Creates the file after a delay. A video starts at once instead, since browsers
 * only allow its sound during the tap that asks for it. Returns a function that cancels the job, after
 * which nothing is reported, even if the file was too far along to stop.
 */
export function startExport(
  { data, options }: ExportJob,
  delay: number,
  onFinish: (result: ExportResult) => void,
  onProgress: (completed: number, total: number) => void,
) {
  const controller = new AbortController(),
    { signal } = controller,
    release = holdUpdates();
  const finish = (result: ExportResult) => {
    release();
    if (!signal.aborted) onFinish(result);
  };
  const create = () =>
    createExport(
      data,
      options.format === "batch" || options.format === "video"
        ? {
            ...options,
            signal,
            onProgress: (completed, total) => {
              if (!signal.aborted) onProgress(completed, total);
            },
          }
        : options,
    ).then(
      (file) => finish({ file }),
      (error) => {
        if (signal.aborted) return;
        console.error(tr("Export failed"), error);
        finish({ error: error instanceof Error ? error.message : "" });
      },
    );
  let wait: ReturnType<typeof setTimeout> | undefined;
  if (options.format === "video") void create();
  else wait = setTimeout(create, delay);
  return () => {
    release();
    clearTimeout(wait);
    controller.abort();
  };
}
