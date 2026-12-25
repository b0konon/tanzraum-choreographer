import { language, tr, setLanguage } from "./i18n";
import { DamagedArchiveError } from "./archiveIntegrity";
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
import { Button, Mini } from "./shared";
import { ThemeToggle } from "./ThemeToggle";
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
          <span role="status">{updateMessage(outdated, updating, problem)}</span>
          <UpdateButton id="updateProjects" />
        </>
      )}
    </div>
  );
}
/** Opens a file as a new project. Resolves to whether that worked. */
export const importProject = (file: File) =>
  addProject(() =>
    projectFiles.open(file).catch((error) => {
      if (error instanceof DamagedArchiveError) throw error;
      throw Error(
        tr(
          "Choose a valid .tanzraum project or an earlier Tanzraum JSON export.",
        ),
      );
    }),
  );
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
      <div className="appSettings">
      <label className="languagePicker">
        {tr("Language")}
        <select
          id="language"
          value={language}
          onChange={(event) =>
            setLanguage(event.target.value === "de" ? "de" : "en")
          }
        >
          <option value="de" lang="de">
            Deutsch
          </option>
          <option value="en" lang="en">
            English
          </option>
        </select>
      </label>
        <ThemeToggle />
      </div>
      <div className="row">
        <Button
          id="newProject"
          className="primary"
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
          {tr("Import file")}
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
      {/* Above the list, which can get long. */}
      <VersionsButton title={title} onOpen={() => show("versions")} />
      <div className="projects">
        {rows.map((row) => {
          const { id, data, music, updated } = row;
          return (
            <div
              key={id}
              className={"projectRow" + (id === activeId() ? " chosen" : "")}
            >
              <Button
                className="openProject"
                data-open={id}
                onClick={() => switchProject(() => library.open(id))}
              >
                <Mini
                  data={data}
                  points={data.forms[0].points}
                  wings={data.forms[0].wings}
                />
                <span>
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
      <Button id="rename" symbol="pencil" onClick={() => open("rename")}>
        {tr("Rename current project")}
      </Button>
      <Button
        id="reset"
        symbol="rotate-ccw"
        onClick={() => switchProject(() => library.create({ data: example() }))}
      >
        {tr("Add sample project")}
      </Button>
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
      <AppVersion />
    </Modal>
  );
}
