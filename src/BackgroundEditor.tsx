import { tr } from "./i18n";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { edit, get, set, useEditor } from "./editor";
import { stageSettings } from "./formations";
import type { StageBackground } from "./model";
import { ObstacleLayer } from "./ObstacleLayer";
import { Button } from "./shared";
import { BackdropImage, StageGrid } from "./StageBackdrop";
import { importBackground } from "./stageBackground";
import "./obstacle-editor.css";
import "./background-editor.css";

const fits = () =>
  [
    [
      "contain",
      tr("Show all"),
      tr(
        "Shows the whole image. Bands stay empty if its shape differs from the stage.",
      ),
    ],
    [
      "cover",
      tr("Fill"),
      tr(
        "Covers the whole stage. Edges are cropped if the image’s shape differs.",
      ),
    ],
    [
      "fill",
      tr("Stretch"),
      tr("Stretches the image to the exact shape of the stage."),
    ],
  ] as const;

export function sameBackground(a?: StageBackground, b?: StageBackground) {
  return (
    a === b ||
    (!!a &&
      !!b &&
      a.opacity === b.opacity &&
      a.fit === b.fit &&
      a.src === b.src)
  );
}
/** Saves as one undo step. An unchanged background adds none. */
export function saveBackground(background?: StageBackground) {
  const { data, panel } = get();
  if (sameBackground(background, data.background)) return;
  edit((d) => {
    if (background) d.background = { ...background };
    else delete d.background;
  });
  // An edit closes the open panel. Stage dimensions stays, with what was typed.
  set({ panel });
}
export function backgroundFailure(error: unknown) {
  // Browser errors have their own names and technical messages.
  return error instanceof Error && error.name === "Error"
    ? error.message
    : tr("Could not read this image. Try again or choose another file.");
}

export function BackgroundButton({
  id,
  onOpen,
}: {
  id: string;
  onOpen: (from: HTMLButtonElement) => void;
}) {
  const present = useEditor((s) => !!s.data.background);
  return (
    <Button
      id={id}
      symbol="image"
      title={tr("Add or edit the stage background image")}
      aria-label={tr("Stage background") + (present ? tr(", image added") : "")}
      aria-haspopup="dialog"
      onClick={(e) => onOpen(e.currentTarget)}
    >
      <span>{tr("Background")}</span>
    </Button>
  );
}

export function BackgroundDialog({
  opener,
  onClose,
}: {
  opener: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
}) {
  const data = useEditor((s) => s.data),
    form = useEditor((s) => s.data.forms[s.index]);
  const stage = stageSettings(data);
  const [draft, write] = useState(data.background),
    [reading, read] = useState(false),
    [problem, fail] = useState(""),
    [notice, notify] = useState("");
  const dialog = useRef<HTMLDialogElement>(null),
    picker = useRef<HTMLInputElement>(null),
    choose = useRef<HTMLButtonElement>(null),
    request = useRef(0);
  const changed = !sameBackground(draft, data.background);

  useLayoutEffect(() => {
    set({ playing: false });
    dialog.current?.showModal();
  }, []);
  // An image that finishes loading after closing goes nowhere.
  useEffect(
    () => () => {
      request.current++;
    },
    [],
  );

  async function load(file: File) {
    const current = ++request.current;
    read(true);
    fail("");
    notify(tr("Reading image…"));
    try {
      const next = await importBackground(file);
      if (current !== request.current) return;
      // A replacement keeps the opacity and fit already chosen.
      write((old) => (old ? { ...old, src: next.src } : next));
      notify(draft ? tr("Image replaced.") : tr("Image added."));
    } catch (error) {
      if (current !== request.current) return;
      fail(backgroundFailure(error));
      notify("");
    }
    read(false);
  }
  function remove() {
    write(undefined);
    fail("");
    notify(tr("Image removed."));
    choose.current?.focus();
  }
  const close = () => dialog.current?.close();

  return (
    <dialog
      id="backgroundDialog"
      ref={dialog}
      aria-labelledby="backgroundHeading"
      onKeyDown={(e) => e.stopPropagation()}
      onClose={() => {
        onClose();
        opener.current?.focus();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (reading) return;
          saveBackground(draft);
          close();
        }}
      >
        <div className="heading">
          <span id="backgroundHeading">{tr("Stage background")}</span>
          <div className="space" />
          <Button
            id="closeBackground"
            title={tr("Close")}
            aria-label={tr("Close")}
            symbol="x"
            onClick={close}
          />
        </div>
        <div className="backgroundEditor">
          <div className="backgroundView">
            <div
              className="obstacleStage"
              id="backgroundPreview"
              role="img"
              aria-label={tr(
                "Preview of {0} {1} a background image",
                form.name,
                draft ? tr("with") : tr("without"),
              )}
              style={{
                width: `min(100cqw, ${(100 * stage.width) / stage.depth}cqh)`,
                aspectRatio: `${stage.width} / ${stage.depth}`,
              }}
            >
              <BackdropImage background={draft} />
              <StageGrid stage={stage} />
              <ObstacleLayer obstacles={data.obstacles} />
              {form.points.map(([x, y], i) =>
                form.wings?.[i] ? null : (
                  <i
                    key={i}
                    className="obstacleDancer"
                    style={{
                      left: x + "%",
                      top: y + "%",
                      background: data.dancers[i].color,
                    }}
                  />
                ),
              )}
            </div>
          </div>
          <div className="backgroundPanel">
            <div className="backgroundFile">
              <Button
                id="chooseBackground"
                ref={choose}
                symbol="upload"
                aria-describedby={problem ? "backgroundProblem" : undefined}
                onClick={() => picker.current?.click()}
              >
                {draft ? tr("Replace image") : tr("Choose image")}
              </Button>
              {draft && (
                <Button
                  id="removeBackground"
                  className="danger"
                  symbol="trash-2"
                  disabled={reading}
                  onClick={remove}
                >
                  {tr("Remove")}
                </Button>
              )}
              <input
                ref={picker}
                id="backgroundFile"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                aria-label={tr("Background image file")}
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  // Choosing the same file again has to count as a change.
                  e.target.value = "";
                  if (file) void load(file);
                }}
              />
            </div>
            {problem && (
              <p id="backgroundProblem" role="alert">
                {problem}
              </p>
            )}
            {draft && (
              <>
                <div>
                  <label htmlFor="backgroundOpacity">{tr("Opacity")}</label>
                  <div className="backgroundOpacity">
                    <input
                      id="backgroundOpacity"
                      type="range"
                      min="0"
                      max="100"
                      step="1"
                      value={Math.round(draft.opacity * 100)}
                      aria-valuetext={Math.round(draft.opacity * 100) + "%"}
                      onChange={(e) =>
                        write({
                          ...draft,
                          opacity: e.target.valueAsNumber / 100,
                        })
                      }
                    />
                    <output htmlFor="backgroundOpacity">
                      {Math.round(draft.opacity * 100)}%
                    </output>
                  </div>
                </div>
                <div>
                  <div
                    className="backgroundFit"
                    role="group"
                    aria-label={tr("Image fit")}
                    aria-describedby="backgroundFitHint"
                  >
                    {fits().map(([fit, text]) => (
                      <Button
                        key={fit}
                        data-fit={fit}
                        aria-pressed={draft.fit === fit}
                        onClick={() => write({ ...draft, fit })}
                      >
                        {text}
                      </Button>
                    ))}
                  </div>
                  <p id="backgroundFitHint" className="hint">
                    {fits().find(([fit]) => fit === draft.fit)?.[2]}
                  </p>
                </div>
              </>
            )}
            <p className="hint">
              {!draft &&
                tr(
                  "Use a PNG, JPEG or WebP, such as a floor plan or a photo of the stage.",
                ) + " "}
              {tr(
                "The image belongs to the whole project, shows in every formation and is included in exports. It’s only a picture. To get warnings about furniture or areas to avoid, add them under Props & zones.",
              )}
            </p>
          </div>
        </div>
        <div className="backgroundFoot">
          <p role="status">{notice}</p>
          <Button id="cancelBackground" onClick={close}>
            {tr("Cancel")}
          </Button>
          <button
            id="saveBackground"
            className="primary"
            disabled={!changed || reading}
          >
            {tr("Save")}
          </button>
        </div>
      </form>
    </dialog>
  );
}
