import { language, tr, quantity } from "./i18n";
import {
  Fragment,
  useEffect,
  useId,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  batchIndices,
  BatchProgress,
  BatchRoster,
  batchStatus,
  type BatchPhase,
} from "./BatchExport";
import { useEditor } from "./editor";
import {
  videoSupported,
  type ExportOptions,
  type PdfLayout,
} from "./exportFiles";
import { startExport, type ExportJob, type ExportResult } from "./exportJob";
import type { Routine } from "./model";
import { Modal, close } from "./Modal";
import { personalCues } from "./personalCues";
import { Button, Icon, type SymbolName } from "./shared";
import { outdatedFailure, useUpdates } from "./updates";
import { useScreenWakeLock } from "./useRehearsalSession";
import {
  LengthNote,
  MusicChoice,
  videoLength,
  VideoProgress,
  videoStatus,
} from "./VideoFields";
import "./export.css";

export type ExportChoice = {
  format: ExportOptions["format"];
  include: boolean; // The original file, in a project.
  music: boolean; // Sound, in a video.
  layout: PdfLayout;
  focus: number | null;
  paths: boolean;
  skipped: number[]; // Roster positions left out of the batch.
};
export const defaultChoice: ExportChoice = {
  format: "project",
  include: false,
  music: false,
  layout: "overview",
  focus: null,
  paths: true,
  skipped: [],
};
type Source = {
  data: Routine;
  index: number;
  track: File | null;
  duration?: number; // Of the track, once it is known.
};
type Choice<T> = {
  value: T;
  symbol?: SymbolName;
  name: string;
  about: string;
};
const formats = (): Choice<ExportChoice["format"]>[] => [
  {
    value: "project",
    symbol: "package",
    name: tr("Tanzraum project"),
    about: tr("An editable copy to back up or open on another device."),
  },
  {
    value: "pdf",
    symbol: "file-text",
    name: "PDF",
    about: tr(
      "To print or read, not to edit. Only the Personal layout has step cues and counts.",
    ),
  },
  {
    value: "batch",
    symbol: "users-round",
    name: tr("Personal PDFs (ZIP)"),
    about: tr(
      "A cue sheet for each dancer you pick, with notes, step cues and counts.",
    ),
  },
  {
    value: "png",
    symbol: "image",
    name: tr("PNG image"),
    about: tr(
      "The current formation with its times and note. No step cues or counts.",
    ),
  },
  {
    value: "video",
    symbol: "monitor-play",
    name: "Video",
    about: tr(
      "Formations in motion with marked counts. No step cues or rehearsal notes. Ends with the final formation.",
    ),
  },
];
const layouts = (): Choice<PdfLayout>[] => [
  {
    value: "overview",
    name: tr("Overview"),
    about: tr("Four formations on each page. No notes, step cues or counts."),
  },
  {
    value: "detailed",
    name: tr("Detailed"),
    about: tr(
      "One formation on each page, with its notes. No step cues or counts.",
    ),
  },
  {
    value: "personal",
    name: tr("Personal"),
    about: tr(
      "A cue sheet for one dancer, with diagrams, travel, notes, their step cues and counts.",
    ),
  },
];

/** Whether the export would have any outgoing paths to draw. */
export function hasPaths({ data, index }: Source, { format }: ExportChoice) {
  const moves = data.forms.slice(0, -1).map((form) => form.travel > 0);
  return format === "png" ? !!moves[index] : moves.includes(true);
}
/** Says how many timed instructions the chosen dancer's PDF will contain. */
export function cueSummary(data: Routine, focus: number) {
  // The last page also takes cues after the final formation.
  const count = personalCues(data, focus, 0, Infinity).length,
    { name } = data.dancers[focus];
  if (!count) return tr("No step cues for {0}.", name);
  return tr(
    "Includes {0} for {1}, their groups or everyone.",
    quantity(count, "step cue"),
    name,
  );
}
/** Null while a required choice is missing. */
export function exportOptions(
  source: Source,
  choice: ExportChoice,
): ExportOptions | null {
  const { format, include, layout, focus } = choice;
  if (format === "project")
    return { format, track: include ? source.track : null };
  if (format === "video")
    return { format, track: choice.music ? source.track : null };
  const paths = choice.paths && hasPaths(source, choice);
  if (format === "batch") {
    const indices = batchIndices(source.data, choice.skipped);
    return indices.length ? { format, paths, indices } : null;
  }
  if (format === "png") return { format, index: source.index, focus, paths };
  if (layout !== "personal") return { format, layout, focus: null, paths };
  return focus === null ? null : { format, layout, focus, paths };
}

function Choices<T extends string>({
  legend,
  name,
  value,
  choices,
  detail,
  onChange,
}: {
  legend: string;
  name: string;
  value: T;
  choices: Choice<T>[];
  detail?: ReactNode; // Belongs to the selected choice and follows it.
  onChange: (value: T) => void;
}) {
  const id = useId();
  return (
    <fieldset>
      <legend>{legend}</legend>
      <div className="rows">
        {choices.map((choice) => (
          <Fragment key={choice.value}>
            <label className="pick">
              <input
                type="radio"
                name={name}
                value={choice.value}
                checked={value === choice.value}
                aria-labelledby={id + choice.value}
                aria-describedby={id + choice.value + "About"}
                onChange={() => onChange(choice.value)}
              />
              {choice.symbol && <Icon name={choice.symbol} />}
              <span>
                <span id={id + choice.value}>{choice.name}</span>
                <em id={id + choice.value + "About"}>{choice.about}</em>
              </span>
            </label>
            {value === choice.value && detail}
          </Fragment>
        ))}
      </div>
    </fieldset>
  );
}
export function ExportFields({
  source,
  choice,
  onChange,
}: {
  source: Source;
  choice: ExportChoice;
  onChange: (change: Partial<ExportChoice>) => void;
}) {
  const { data, index, track, duration = 0 } = source,
    { format, include, music, layout, focus, paths, skipped } = choice;
  const personal = format === "pdf" && layout === "personal",
    drawable = hasPaths(source, choice),
    summary = personal && focus !== null ? cueSummary(data, focus) : null;
  return (
    <>
      <Choices
        legend="Format"
        name="exportFormat"
        value={format}
        choices={formats()}
        // Next to its format, so that it is seen without scrolling to the end.
        detail={
          format === "project"
            ? track && (
                <MusicChoice
                  id="include"
                  name={tr("Include original file")}
                  about={tr(
                    "Without it, this backup has no music. Keep your own copy of the file.",
                  )}
                  track={track}
                  checked={include}
                  onChange={(include) => onChange({ include })}
                />
              )
            : format === "video" && (
                <>
                  <MusicChoice
                    id="videoMusic"
                    name={tr("Include music")}
                    about={tr("Without it, the video is silent.")}
                    track={track}
                    checked={music}
                    onChange={(music) => onChange({ music })}
                  />
                  {track && music && (
                    <LengthNote song={duration} total={videoLength(data)} />
                  )}
                </>
              )
        }
        onChange={(format) => onChange({ format })}
      />
      {format === "pdf" && (
        <Choices
          legend="Layout"
          name="exportLayout"
          value={layout}
          choices={layouts()}
          onChange={(layout) => onChange({ layout })}
        />
      )}
      {format === "png" && (
        <p className="nothing rows">
          {tr("Formation") + " "}
          {index + 1}
          {" " + tr("of") + " "}
          {data.forms.length} · <b>{data.forms[index].name}</b>
        </p>
      )}
      {(personal || format === "png") && (
        <div className="part">
          <div className="rows field">
            <label htmlFor="exportDancer">
              {personal
                ? tr("Cue sheet for")
                : tr("Highlight a dancer (optional)")}
            </label>
            <select
              id="exportDancer"
              required={personal}
              aria-describedby={summary ? "exportCues" : undefined}
              value={focus ?? ""}
              onChange={({ target: { value } }) =>
                onChange({ focus: value === "" ? null : Number(value) })
              }
            >
              <option value="">
                {personal ? tr("Choose a dancer") : tr("No one")}
              </option>
              {data.dancers.map((dancer, i) => (
                <option key={i} value={i}>
                  {dancer.name}
                </option>
              ))}
            </select>
          </div>
          {summary && (
            <p id="exportCues" className="hint">
              {summary}
            </p>
          )}
        </div>
      )}
      {format !== "project" && format !== "video" && (
        <label className="rows field">
          <span className="name">
            {drawable
              ? tr("Show paths to the next formation")
              : format === "png"
                ? tr("No paths to show from this formation")
                : tr("No paths to show in this routine")}
          </span>
          <input
            type="checkbox"
            id="exportPaths"
            className="switch"
            checked={paths && drawable}
            disabled={!drawable}
            onChange={(e) => onChange({ paths: e.target.checked })}
          />
        </label>
      )}
      {/* Last, so that a long roster doesn't push other options out of view. */}
      {format === "batch" && (
        <BatchRoster
          data={data}
          skipped={skipped}
          onChange={(skipped) => onChange({ skipped })}
        />
      )}
    </>
  );
}

const kinds = {
  project: "file",
  pdf: "PDF",
  batch: "ZIP",
  png: "image",
  video: "video",
};
export function exportStatus(
  choice: ExportChoice,
  size: number | null,
  failed: boolean,
  ready: boolean,
) {
  const { format, include } = choice,
    kind =
      language === "de"
        ? {
            project: "Datei",
            png: "Bild",
            video: "Video",
            batch: "ZIP",
            pdf: "PDF",
          }[format]
        : kinds[format];
  if (!ready) return tr("Choose a dancer to create their cue sheet.");
  if (failed)
    return format === "project"
      ? tr("Could not prepare file.") +
          (include ? " " + tr("Try without music.") : "")
      : tr(
          "Could not create the {0}. If this keeps happening, close Tanzraum and open it again.",
          kind,
        );
  if (size === null)
    return format === "project"
      ? tr("Preparing file…")
      : tr("Creating {0}…", kind);
  return (
    (format !== "project"
      ? tr("Music is never included.")
      : include
        ? tr(
            "Includes the entire original file. Share only if you have permission.",
          )
        : tr("Choreography only. Music is excluded.")) +
    " · " +
    Math.ceil(size / 1024).toLocaleString(language) +
    " KB"
  );
}
/** Batches and videos are only created on request. Every run is a job of its own, so a
    cancelled or failed one can't finish a later one. */
type Run = { wanted: ExportJob; job: ExportJob; cancelled: boolean };

export function Export() {
  const data = useEditor((s) => s.data),
    index = useEditor((s) => s.index),
    track = useEditor((s) => s.track),
    duration = useEditor((s) => s.duration);
  const [choice, choose] = useState(defaultChoice),
    [attempt, retry] = useState(0),
    [latest, start] = useState<Run>(),
    [progress, setProgress] = useState<{ job: ExportJob; completed: number }>(),
    [result, finish] = useState<{ job: ExportJob; result: ExportResult }>();
  // Each change starts a new job. A file only counts for the job that made it,
  // so an outdated one can't be downloaded or shared.
  const wanted = useMemo((): ExportJob | null => {
    const options = exportOptions({ data, index, track }, choice);
    return options && { data, options };
    // Each attempt repeats the choice as a new job.
  }, [data, index, track, choice, attempt]);
  const batched = choice.format === "batch",
    filming = choice.format === "video",
    onRequest = batched || filming,
    supported = !filming || videoSupported(),
    run = wanted && latest?.wanted === wanted ? latest : null,
    job = !onRequest ? wanted : run && !run.cancelled ? run.job : null;
  const done = job && result?.job === job ? result.result : null,
    file = done && "file" in done ? done.file : null,
    failed = !!done && !file;
  useEffect(() => {
    if (!job) return;
    return startExport(
      job,
      // Skip drawing files for choices that are only passed over.
      job.options.format === "pdf" || job.options.format === "png" ? 150 : 0,
      (result) => finish({ job, result }),
      // Videos report every frame. Whole seconds are enough to show.
      (completed) =>
        setProgress((old) =>
          old?.job === job &&
          Math.floor(old.completed) === Math.floor(completed)
            ? old
            : { job, completed },
        ),
    );
  }, [job]);

  const outdated = useUpdates((s) => s.outdated);
  const phase: BatchPhase = file
    ? "done"
    : failed
      ? "failed"
      : job
        ? "running"
        : run?.cancelled
          ? "cancelled"
          : "idle";
  const recording = filming && phase === "running";
  // A screen that turns off would end the recording.
  useScreenWakeLock(recording);
  // Create and Cancel go away or turn off once used. Focus moves on to what can
  // be done next, unless it is still on something else.
  useEffect(() => {
    const active = document.activeElement;
    if (
      onRequest &&
      (!active || active.matches("body, dialog, #submit, :disabled"))
    )
      document
        .querySelector<HTMLElement>(
          "#cancelExport, #retryExport, #submit:enabled",
        )
        ?.focus();
  }, [onRequest, phase]);
  const create = () => {
    if (wanted) start({ wanted, job: { ...wanted }, cancelled: false });
  };
  const cancel = () => run && start({ ...run, cancelled: true });
  const count = batchIndices(data, choice.skipped).length,
    total = videoLength(data),
    completed = job && progress?.job === job ? progress.completed : 0,
    error = done && "error" in done ? done.error : "";
  return (
    <Modal
      title={tr("Export project")}
      out={tr("Close")}
      label={
        onRequest && !job
          ? filming
            ? tr("Create video")
            : tr("Create ZIP")
          : tr("Download")
      }
      disabled={onRequest && !job ? !wanted || !supported : !file}
      submit={() => {
        if (onRequest && !job) return create();
        if (!file) return;
        const link = document.createElement("a");
        link.href = URL.createObjectURL(file);
        link.download = file.name;
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 30000);
        close();
      }}
      foot={
        <div className="exportResult" aria-busy={!!job && !done}>
          {file && <strong>{file.name}</strong>}
          <p id="exportStatus" role="status" className={failed ? "danger" : ""}>
            {failed && outdated
              ? outdatedFailure()
              : batched
                ? batchStatus(phase, count, file?.size, error)
                : filming
                  ? videoStatus(
                      phase,
                      { supported, music: choice.music && !!track, total },
                      file?.size,
                      error,
                    )
                  : exportStatus(choice, file && file.size, failed, !!job)}
          </p>
          {batched && phase === "running" && (
            <BatchProgress
              completed={completed}
              total={count}
              onCancel={cancel}
            />
          )}
          {recording && (
            <VideoProgress
              elapsed={completed}
              total={total}
              onCancel={cancel}
            />
          )}
          {failed && (
            <Button
              id="retryExport"
              className="soft"
              symbol="rotate-cw"
              onClick={() => (onRequest ? create() : retry((n) => n + 1))}
            >
              {tr("Try again")}
            </Button>
          )}
          {file && navigator.canShare?.({ files: [file] }) && (
            <Button
              id="shareFile"
              className="soft"
              symbol="upload"
              onClick={async () => {
                try {
                  await navigator.share({ files: [file] });
                  close();
                } catch (err) {
                  if (!(
                    err instanceof DOMException && err.name === "AbortError"
                  ))
                    alert(tr("Download the file to share it."));
                }
              }}
            >
              {tr("Share file")}
            </Button>
          )}
        </div>
      }
    >
      {/* A stray tap on an option shouldn't throw away a long recording. */}
      <fieldset className="exportFields part" disabled={recording}>
        <ExportFields
          source={{ data, index, track, duration }}
          choice={choice}
          onChange={(change) => choose((old) => ({ ...old, ...change }))}
        />
      </fieldset>
    </Modal>
  );
}
