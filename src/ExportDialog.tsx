import { useEffect, useId, useMemo, useState } from "react";
import { useEditor } from "./editor";
import {
  createExport,
  type ExportOptions,
  type PdfLayout,
} from "./exportFiles";
import type { Routine } from "./model";
import { Modal, close } from "./Modal";
import { personalCues } from "./personalCues";
import { Button, Icon, type SymbolName } from "./shared";
import "./export.css";

export type ExportChoice = {
  format: ExportOptions["format"];
  include: boolean;
  layout: PdfLayout;
  focus: number | null;
  paths: boolean;
};
export const defaultChoice: ExportChoice = {
  format: "project",
  include: false,
  layout: "overview",
  focus: null,
  paths: true,
};
type Source = { data: Routine; index: number; track: File | null };
type Choice<T> = {
  value: T;
  symbol?: SymbolName;
  name: string;
  about: string;
};
const formats: Choice<ExportChoice["format"]>[] = [
  {
    value: "project",
    symbol: "package",
    name: "Tanzraum project",
    about: "An editable copy to back up or open on another device.",
  },
  {
    value: "pdf",
    symbol: "file-text",
    name: "PDF",
    about: "The whole routine to print or read. Can't be edited.",
  },
  {
    value: "png",
    symbol: "image",
    name: "PNG image",
    about: "The current formation with its times and note.",
  },
];
const layouts: Choice<PdfLayout>[] = [
  {
    value: "overview",
    name: "Overview",
    about: "Four formations on each page, without notes.",
  },
  {
    value: "detailed",
    name: "Detailed",
    about: "One formation on each page, with its notes.",
  },
  {
    value: "personal",
    name: "Personal",
    about: "A cue sheet for one dancer, with diagrams, travel, notes and their step cues.",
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
  if (!count) return `No step cues for ${name}.`;
  return `Includes ${count} step cue${count > 1 ? "s" : ""} for ${name}, their groups or everyone.`;
}
/** Null while a required choice is missing. */
export function exportOptions(
  source: Source,
  choice: ExportChoice,
): ExportOptions | null {
  const { format, include, layout, focus } = choice;
  if (format === "project")
    return { format, track: include ? source.track : null };
  const paths = choice.paths && hasPaths(source, choice);
  if (format === "png") return { format, index: source.index, focus, paths };
  if (layout !== "personal") return { format, layout, focus: null, paths };
  return focus === null ? null : { format, layout, focus, paths };
}

function Choices<T extends string>({
  legend,
  name,
  value,
  choices,
  onChange,
}: {
  legend: string;
  name: string;
  value: T;
  choices: Choice<T>[];
  onChange: (value: T) => void;
}) {
  const id = useId();
  return (
    <fieldset className="exportChoices">
      <legend>{legend}</legend>
      {choices.map((choice) => (
        <label key={choice.value}>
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
            <b id={id + choice.value}>{choice.name}</b>
            <span id={id + choice.value + "About"}>{choice.about}</span>
          </span>
        </label>
      ))}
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
  const { data, index, track } = source,
    { format, include, layout, focus, paths } = choice;
  const personal = format === "pdf" && layout === "personal",
    drawable = hasPaths(source, choice),
    summary = personal && focus !== null ? cueSummary(data, focus) : null;
  return (
    <>
      <Choices
        legend="Format"
        name="exportFormat"
        value={format}
        choices={formats}
        onChange={(format) => onChange({ format })}
      />
      {format === "project" && track && (
        <label className="include">
          <input
            type="checkbox"
            id="include"
            checked={include}
            onChange={(e) => onChange({ include: e.target.checked })}
          />
          Include original file · {track.name}
        </label>
      )}
      {format === "pdf" && (
        <Choices
          legend="Layout"
          name="exportLayout"
          value={layout}
          choices={layouts}
          onChange={(layout) => onChange({ layout })}
        />
      )}
      {format === "png" && (
        <p className="exportFormation">
          Formation {index + 1} of {data.forms.length} ·{" "}
          <b>{data.forms[index].name}</b>
        </p>
      )}
      {(personal || format === "png") && (
        <div className="exportDancer">
          <label htmlFor="exportDancer">
            {personal ? "Cue sheet for" : "Highlight a dancer (optional)"}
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
            <option value="">{personal ? "Choose a dancer" : "No one"}</option>
            {data.dancers.map((dancer, i) => (
              <option key={i} value={i}>
                {dancer.name}
              </option>
            ))}
          </select>
          {summary && (
            <p id="exportCues" className="hint">
              {summary}
            </p>
          )}
        </div>
      )}
      {format !== "project" && (
        <label className="include">
          <input
            type="checkbox"
            id="exportPaths"
            checked={paths && drawable}
            disabled={!drawable}
            onChange={(e) => onChange({ paths: e.target.checked })}
          />
          {drawable
            ? "Show paths to the next formation"
            : format === "png"
              ? "No paths to show from this formation"
              : "No paths to show in this routine"}
        </label>
      )}
    </>
  );
}

const kinds = { project: "file", pdf: "PDF", png: "image" };
export function exportStatus(
  choice: ExportChoice,
  size: number | null,
  failed: boolean,
  ready: boolean,
) {
  const { format, include } = choice,
    kind = kinds[format];
  if (!ready) return "Choose a dancer to create their cue sheet.";
  if (failed)
    return format === "project"
      ? "Could not prepare file." + (include ? " Try without music." : "")
      : `Could not create the ${kind}. If this keeps happening, close Tanzraum and open it again.`;
  if (size === null)
    return format === "project" ? "Preparing file…" : `Creating ${kind}…`;
  return (
    (format !== "project"
      ? "Music is never included."
      : include
        ? "Includes the entire original file. Share only if you have permission."
        : "Choreography only. Music is excluded.") +
    " · " +
    Math.ceil(size / 1024).toLocaleString() +
    " KB"
  );
}
export function Export() {
  const data = useEditor((s) => s.data),
    index = useEditor((s) => s.index),
    track = useEditor((s) => s.track);
  const [choice, choose] = useState(defaultChoice),
    [attempt, retry] = useState(0),
    [result, finish] = useState<{ job: object; file: File | null }>();
  // Each change starts a new job. A file only counts for the job that made it,
  // so an outdated one can't be downloaded or shared.
  const job = useMemo(() => {
    const options = exportOptions({ data, index, track }, choice);
    return options && { data, options, attempt };
  }, [data, index, track, choice, attempt]);
  const done = job && result?.job === job ? result : null,
    file = done?.file ?? null,
    failed = !!done && !file;
  useEffect(() => {
    if (!job) return;
    let live = true;
    // Skip drawing files for choices that are only passed over.
    const wait = setTimeout(
      () =>
        createExport(job.data, job.options)
          .catch((error) => {
            console.error("Export failed", error);
            return null;
          })
          .then((file) => {
            if (live) finish({ job, file });
          }),
      job.options.format === "project" ? 0 : 150,
    );
    return () => {
      live = false;
      clearTimeout(wait);
    };
  }, [job]);
  return (
    <Modal
      title="Export project"
      label="Download"
      disabled={!file}
      submit={() => {
        if (!file) return;
        const link = document.createElement("a");
        link.href = URL.createObjectURL(file);
        link.download = file.name;
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 30000);
        close();
      }}
    >
      <ExportFields
        source={{ data, index, track }}
        choice={choice}
        onChange={(change) => choose((old) => ({ ...old, ...change }))}
      />
      <div className="exportResult" aria-busy={!!job && !done}>
        {file && <strong>{file.name}</strong>}
        <p id="exportStatus" role="status" className={failed ? "danger" : ""}>
          {exportStatus(choice, file && file.size, failed, !!job)}
        </p>
      </div>
      {failed && (
        <Button
          id="retryExport"
          symbol="rotate-cw"
          onClick={() => retry((n) => n + 1)}
        >
          Try again
        </Button>
      )}
      {file && navigator.canShare?.({ files: [file] }) && (
        <Button
          id="shareFile"
          symbol="upload"
          onClick={async () => {
            try {
              await navigator.share({ files: [file] });
              close();
            } catch (err) {
              if (!(err instanceof DOMException && err.name === "AbortError"))
                alert("Download the file to share it.");
            }
          }}
        >
          Share file
        </Button>
      )}
    </Modal>
  );
}
