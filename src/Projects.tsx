import { language, tr, setLanguage } from "./i18n";
import { ImportError } from "./archiveIntegrity";
import { useState, useEffect } from "react";
import {
  open,
  addProject,
  switchProject,
  deleteProject,
  listProjects,
  activeId,
  useEditor,
} from "./editor";
import { library, projectFiles, type ListedProject } from "./storage";
import { example } from "./example";
import { showGuide } from "./guide";
import { Logo } from "./Logo";
import { Button, Icon, Mini } from "./shared";
import { ThemeChoice } from "./ThemeChoice";
import { Segments } from "./ToolMenu";
import "./dialogs.css";
import { Modal } from "./Modal";
import { Versions, VersionsButton } from "./Versions";
import { buildLabel } from "./build";
import { UpdateButton, updateMessage } from "./UpdateNotice";
import { useUpdates } from "./updates";
export { Export } from "./ExportDialog";
export function deleteWarning(title: string) {
  return tr(
    "Permanently delete “{0}”, its local music and all its saved versions? This can’t be undone.",
    title,
  );
}
/** Says which build is running. An update stays on offer here once dismissed. */
export function AppVersion() {
  const { waiting, outdated, updating, problem } = useUpdates(),
    offered = waiting || outdated;
  return (
    <div className="appVersion">
      <span id="appVersion">{buildLabel()}</span>
      {offered && (
        <>
          <span role="status">
            {updateMessage(outdated, updating, problem)}
          </span>
          <UpdateButton id="updateProjects" />
        </>
      )}
    </div>
  );
}
/** Opens a file as a new project. Resolves to whether that worked. */
export async function importProject(file: File) {
  let untimed = false;
  const opened = await addProject(async () => {
    try {
      const project = await projectFiles.open(file);
      untimed = !!project.untimed;
      return project;
    } catch (error) {
      if (error instanceof ImportError) throw error;
      throw Error(
        tr(
          "Choose a .tanzraum project, a PDF from ArrangeUs or an earlier Tanzraum JSON export.",
        ),
      );
    }
  });
  if (opened && untimed)
    alert(
      tr(
        "Imported from ArrangeUs. The PDF contains no times, so every formation lasts 8 seconds for now.",
      ),
    );
  return opened;
}
export function Projects() {
  const title = useEditor((s) => s.data.title);
  const [rows, load] = useState<ListedProject[]>([]),
    [refresh, reload] = useState(0),
    [view, show] = useState<"list" | "versions" | "back">("list");
  useEffect(() => {
    if (view === "versions") return;
    let cancelled = false;
    listProjects()
      .then((projects) => {
        if (!cancelled) load(projects);
      })
      .catch(() => {
        if (!cancelled) alert(tr("Cannot read the library."));
      });
    return () => {
      cancelled = true;
    };
  }, [view, refresh]);
  useEffect(() => {
    if (view === "back") document.getElementById("versions")?.focus();
  }, [view]);
  if (view === "versions") return <Versions onBack={() => show("back")} />;
  return (
    <Modal title={tr("My projects")}>
      <Logo />
      <div className="part">
        <h3>{tr("Language")}</h3>
        <Segments label={tr("Language")}>
          {(["de", "en"] as const).map((code) => (
            <Button
              key={code}
              id={"language-" + code}
              lang={code}
              aria-pressed={language === code}
              onClick={() => setLanguage(code)}
            >
              {code === "de" ? "Deutsch" : "English"}
            </Button>
          ))}
        </Segments>
        <h3>{tr("Appearance")}</h3>
        <ThemeChoice />
      </div>
      <div className="part">
        <h3>{tr("Current project")}</h3>
        <div className="rows">
          <Button
            id="rename"
            className="more"
            symbol="pencil"
            onClick={() => open("rename")}
          >
            <span>
              {title}
              <em>{tr("Rename current project")}</em>
            </span>
            <Icon name="chevron-right" />
          </Button>
          <VersionsButton title={title} onOpen={() => show("versions")} />
          <Button
            id="backup"
            className="more"
            symbol="download"
            onClick={() => open("export")}
          >
            <span>
              {tr("Back up this project")}
              <em>{tr("Saves a file you can move to another device")}</em>
            </span>
            <Icon name="chevron-right" />
          </Button>
        </div>
      </div>
      <div className="part">
        <h3>{tr("Projects on this device")}</h3>
        <div className="rows projects">
          <div className="row">
            <Button
              id="newProject"
              symbol="plus"
              onClick={() => open("newProject")}
            >
              {tr("New project")}
            </Button>
            <Button
              id="load"
              symbol="upload"
              onClick={() => document.getElementById("projectFile")?.click()}
            >
              <span>
                {tr("Import file")}
                <em>{tr("or ArrangeUs PDF")}</em>
              </span>
            </Button>
            <input
              hidden
              type="file"
              id="projectFile"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void importProject(file);
              }}
            />
          </div>
          {rows.map((row) => {
            const { id, data, music, updated } = row,
              current = id === activeId();
            return (
              <div
                key={id}
                className={"projectRow" + (current ? " chosen" : "")}
              >
                <Button
                  className="openProject"
                  data-open={id}
                  aria-current={current || undefined}
                  onClick={() => switchProject(() => library.open(id))}
                >
                  <Mini
                    data={data}
                    points={data.forms[0].points}
                    wings={data.forms[0].wings}
                  />
                  <span>
                    {current && <small>{tr("Open now")}</small>}
                    <b>{data.title}</b>
                    <em>
                      {data.dancers.length}
                      {" " + tr("dancers ·") + " "}
                      {data.forms.length}
                      {" " + tr("formations")}
                    </em>
                    <em>
                      {new Date(updated).toLocaleString(language, {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                      {music ? " " + tr("· Music") : ""}
                      {row.versionIds.length > 0 &&
                        ` · ${row.versionIds.length} ${row.versionIds.length === 1 ? tr("version") : tr("versions")}`}
                    </em>
                  </span>
                </Button>
                <Button
                  symbol="copy"
                  data-copy={id}
                  title={tr("Duplicate") + " " + data.title}
                  onClick={() => switchProject(() => library.duplicate(id))}
                />
                <Button
                  symbol="trash-2"
                  data-delete={id}
                  title={tr("Delete") + " " + data.title}
                  disabled={rows.length === 1}
                  onClick={() => {
                    if (confirm(deleteWarning(data.title)))
                      deleteProject(row).catch((error) => {
                        load([]);
                        reload((value) => value + 1);
                        alert(
                          error instanceof Error
                            ? error.message
                            : tr("Cannot delete project."),
                        );
                      });
                  }}
                />
              </div>
            );
          })}
        </div>
      </div>
      <div className="part">
        <h3>{tr("Help")}</h3>
        <div className="rows">
          <Button
            id="showGuide"
            symbol="list-ordered"
            onClick={() => {
              showGuide();
              open(null);
            }}
          >
            {tr("Show getting started")}
          </Button>
          <Button
            id="reset"
            symbol="rotate-ccw"
            onClick={() =>
              switchProject(() => library.create({ data: example() }))
            }
          >
            {tr("Add sample project")}
          </Button>
        </div>
      </div>
      <AppVersion />
    </Modal>
  );
}
