import { language, tr, quantity } from "./i18n";
import { useLayoutEffect, useState } from "react";
import { useEditor } from "./editor";
import { Modal } from "./Modal";
import { Button } from "./shared";
import type { VersionInfo } from "./storage";
import { useVersions, type VersionWork } from "./useVersions";
import "./versions.css";

const count = quantity;
export function savedAt(created: number, now = new Date()) {
  const date = new Date(created);
  return date.toLocaleString(language, {
    month: "short",
    day: "numeric",
    ...(date.getFullYear() !== now.getFullYear() && { year: "numeric" }),
    hour: "2-digit",
    minute: "2-digit",
  });
}

function Problem({ id, text }: { id?: string; text?: string | null }) {
  return text ? (
    <p className="versionProblem" id={id} role="alert">
      {text}
    </p>
  ) : null;
}

/** Opens the versions from the list of projects. */
export function VersionsButton({
  title,
  onOpen,
}: {
  title: string;
  onOpen: () => void;
}) {
  return (
    <Button id="versions" symbol="history" onClick={onOpen}>
      <span>
        <b>{tr("Versions")}</b>
        <em>
          {tr("Save or restore “")}
          {title}”
        </em>
      </span>
    </Button>
  );
}

export function VersionEntry({
  version,
  confirming,
  working,
  failure,
  onConfirm,
  onRestore,
  onDelete,
}: {
  version: VersionInfo;
  confirming: boolean;
  /** The change in progress, for this version or another one. */
  working: VersionWork | null;
  failure?: string;
  onConfirm: (open: boolean) => void;
  onRestore: () => void;
  onDelete: () => void;
}) {
  const { id, name, created, dancers, formations, music } = version,
    key = "version-" + id,
    own = working?.at === id ? working.kind : null;
  return (
    <li aria-labelledby={key + "-name"} aria-busy={!!own}>
      <div className="versionInfo">
        <b id={key + "-name"}>{name}</b>
        <span id={key + "-info"}>
          <time dateTime={new Date(created).toISOString()}>
            {savedAt(created)}
          </time>
          {` · ${count(dancers, "dancer")} · ${count(formations, "formation")}`}
        </span>
        <span>{music ? tr("Music: {0}", music) : tr("No music")}</span>
      </div>
      {confirming ? (
        <div
          role="group"
          className="versionConfirm"
          aria-labelledby={key + "-question"}
          aria-describedby={key + "-effect"}
          onKeyDown={(e) => {
            // Step back first. The next Escape closes the dialog.
            if (e.key !== "Escape") return;
            e.preventDefault();
            e.stopPropagation();
            if (!working) onConfirm(false);
          }}
        >
          <b id={key + "-question"}>
            {tr("Delete “")}
            {name}”?
          </b>
          <p id={key + "-effect"}>
            {tr(
              "This removes the saved version from this device and can’t be undone. The project itself stays as it is.",
            )}
          </p>
          <Problem text={failure} />
          <div className="versionActions">
            <Button
              id={key + "-cancel"}
              aria-disabled={!!working}
              onClick={() => !working && onConfirm(false)}
            >
              {tr("Cancel")}
            </Button>
            <Button
              id={key + "-confirm"}
              className="danger"
              symbol="trash-2"
              aria-disabled={!!working}
              onClick={() => !working && onDelete()}
            >
              {own === "delete" ? tr("Deleting…") : tr("Delete version")}
            </Button>
          </div>
        </div>
      ) : (
        <>
          <Problem text={failure} />
          <div className="versionActions">
            <Button
              id={key + "-restore"}
              symbol="history"
              aria-describedby={`${key}-name ${key}-info`}
              aria-disabled={!!working}
              onClick={() => !working && onRestore()}
            >
              {own === "restore" ? tr("Restoring…") : tr("Restore as copy")}
            </Button>
            <Button
              id={key + "-delete"}
              className="danger"
              symbol="trash-2"
              aria-describedby={`${key}-name ${key}-info`}
              aria-disabled={!!working}
              onClick={() => !working && onConfirm(true)}
            >
              {tr("Delete")}
            </Button>
          </div>
        </>
      )}
    </li>
  );
}

export function Versions({ onBack }: { onBack: () => void }) {
  const title = useEditor((s) => s.data.title);
  const {
    versions,
    unread,
    working,
    failure,
    notice,
    refresh,
    clear,
    save,
    restore,
    remove,
  } = useVersions();
  const [name, setName] = useState(""),
    [confirming, confirm] = useState<number | null>(null),
    [focus, focusOn] = useState({ id: "versionsBack" });
  // Changes make the page inert and replace buttons, so focus has to be put
  // back. Each request is a new object, even for the same control.
  useLayoutEffect(() => {
    (
      document.getElementById(focus.id) ??
      document.getElementById("versionsHeading")
    )?.focus();
  }, [focus]);
  const saving = working?.kind === "save",
    problem = failure?.at === "new" ? failure.text : null,
    listed = versions?.some(({ id }) => id === failure?.at);
  async function submit() {
    if (working) return;
    const from = document.activeElement?.id || "saveVersion";
    const saved = await save(name);
    if (saved) setName("");
    focusOn({ id: saved ? from : "versionName" });
  }
  function ask(id: number, open: boolean) {
    clear();
    confirm(open ? id : null);
    focusOn({ id: `version-${id}-${open ? "cancel" : "delete"}` });
  }
  return (
    <Modal title={tr("Versions")} wide>
      <div className="versions">
        <Button id="versionsBack" symbol="arrow-left" onClick={onBack}>
          {tr("My projects")}
        </Button>
        <p>
          {tr("Save a restore point of") + " "}
          <b>“{title}”</b>
          {" " +
            tr(
              "before a big change. It keeps the whole routine and its music track.",
            )}
        </p>
        <div className="versionSave">
          {/* This sits inside the dialog's form, so Enter must save here
              instead of submitting the dialog. */}
          <div>
            <label htmlFor="versionName">{tr("Version name")}</label>
            <input
              id="versionName"
              autoComplete="off"
              enterKeyHint="done"
              value={name}
              readOnly={saving}
              aria-invalid={problem ? true : undefined}
              aria-describedby={problem ? "versionNameProblem" : undefined}
              onChange={(e) => {
                setName(e.target.value);
                if (problem) clear();
              }}
              onKeyDown={(e) => {
                if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
                e.preventDefault();
                if (!e.repeat) void submit();
              }}
            />
            <Problem id="versionNameProblem" text={problem} />
          </div>
          <Button
            id="saveVersion"
            className="primary"
            symbol="plus"
            aria-disabled={!!working}
            onClick={() => void submit()}
          >
            {saving ? tr("Saving…") : tr("Save version")}
          </Button>
        </div>
        <p className="versionNotice" role="status">
          {notice}
        </p>
        <h3 id="versionsHeading" tabIndex={-1}>
          {tr("Saved versions")}
        </h3>
        {/* The version this was about is gone, so its own place is too. */}
        {typeof failure?.at === "number" && !listed && (
          <Problem text={failure.text} />
        )}
        {unread && (
          <div className="versionUnread">
            <Problem
              text={tr("Could not read the saved versions on this device.")}
            />
            <Button symbol="rotate-ccw" onClick={() => void refresh()}>
              {tr("Try again")}
            </Button>
          </div>
        )}
        {!versions ? (
          !unread && <p className="hint">{tr("Loading versions…")}</p>
        ) : versions.length ? (
          <>
            <p className="hint">
              {tr(
                "Restoring opens the version as a new project named “… restored”.",
              )}{" "}
              “{title}
              {tr("” stays unchanged and keeps its versions.")}
            </p>
            <ol
              className="versionList"
              aria-label={tr("Saved versions, newest first")}
            >
              {versions.map((version) => (
                <VersionEntry
                  key={version.id}
                  version={version}
                  confirming={confirming === version.id}
                  working={working}
                  failure={
                    failure?.at === version.id ? failure.text : undefined
                  }
                  onConfirm={(open) => ask(version.id, open)}
                  onRestore={async () => {
                    confirm(null);
                    if (!(await restore(version)))
                      focusOn({ id: `version-${version.id}-restore` });
                  }}
                  onDelete={async () => {
                    const deleted = await remove(version);
                    if (deleted) confirm(null);
                    focusOn({
                      id: deleted
                        ? "versionsHeading"
                        : `version-${version.id}-confirm`,
                    });
                  }}
                />
              ))}
            </ol>
          </>
        ) : (
          !unread && (
            <p className="versionEmpty">
              {tr(
                "No versions saved yet. Name the routine as it is now to be able to come back to it.",
              )}
            </p>
          )
        )}
        <p className="versionLocal" id="versionsLocal">
          <b>
            {tr(
              "Versions stay in this browser on this device, music included.",
            )}
          </b>{" "}
          {tr(
            "Exported files don’t contain them. Deleting the project or clearing site data removes them for good, so export a file as a backup.",
          )}
        </p>
      </div>
    </Modal>
  );
}
