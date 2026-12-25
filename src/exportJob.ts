import { createExport, type ExportOptions } from "./exportFiles";
import type { Routine } from "./model";

export type ExportJob = { data: Routine; options: ExportOptions };
export type ExportResult = { file: File } | { error: string };

/**
 * Creates the file after a delay. Returns a function that cancels the job, after
 * which nothing is reported, even if the file was too far along to stop.
 */
export function startExport(
  { data, options }: ExportJob,
  delay: number,
  onFinish: (result: ExportResult) => void,
  onProgress: (completed: number, total: number) => void,
) {
  const controller = new AbortController(),
    { signal } = controller;
  const finish = (result: ExportResult) => {
    if (!signal.aborted) onFinish(result);
  };
  const wait = setTimeout(
    () =>
      createExport(
        data,
        options.format === "batch"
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
          console.error("Export failed", error);
          finish({ error: error instanceof Error ? error.message : "" });
        },
      ),
    delay,
  );
  return () => {
    clearTimeout(wait);
    controller.abort();
  };
}
