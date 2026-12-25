import { DamagedArchiveError } from "./archiveIntegrity";
import { useState, useEffect } from "react";
import {
  open,
  switchProject,
  deleteProject,
  listProjects,
  activeId,
  useEditor,
} from "./editor";
import { library, projectFiles, type ListedProject } from "./storage";
import { sample } from "./model";
import { Button, Mini } from "./shared";
import { Modal } from "./Modal";
import { Versions, VersionsButton } from "./Versions";
export { Export } from "./ExportDialog";
export function deleteWarning(title: string) {
  return `Permanently delete “${title}”, its local music and all its saved versions? This can’t be undone.`;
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
        if (!cancelled) alert("Cannot read the library.");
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
    <Modal title="My projects">
      <div className="row">
        <Button
          id="newProject"
          className="primary"
          symbol="plus"
          onClick={() => open("newProject")}
        >
          New project
        </Button>
        <Button
          id="load"
          symbol="upload"
          onClick={() => document.getElementById("projectFile")?.click()}
        >
          Import file
        </Button>
        <input
          hidden
          type="file"
          id="projectFile"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file)
              switchProject(async () => {
                const project = await projectFiles.open(file).catch((error) => {
                  if (error instanceof DamagedArchiveError) throw error;
                  throw Error(
                    "Choose a valid .tanzraum project or an earlier Tanzraum JSON export.",
                  );
                });
                return library.create(project);
              });
          }}
        />
      </div>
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
                    {data.dancers.length} dancers · {data.forms.length} formations
                  </em>
                  <em>
                    {new Date(updated).toLocaleString([], {
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                    {music ? " · Music" : ""}
                    {row.versionIds.length > 0 &&
                      ` · ${row.versionIds.length} ${row.versionIds.length === 1 ? "version" : "versions"}`}
                  </em>
                </span>
              </Button>
              <Button
                symbol="copy"
                data-copy={id}
                title={"Duplicate " + data.title}
                onClick={() => switchProject(() => library.duplicate(id))}
              />
              <Button
                symbol="trash-2"
                data-delete={id}
                title={"Delete " + data.title}
                disabled={rows.length === 1}
                onClick={() => {
                  if (confirm(deleteWarning(data.title)))
                    deleteProject(row).catch((error) => {
                      load([]);
                      reload((value) => value + 1);
                      alert(
                        error instanceof Error
                          ? error.message
                          : "Cannot delete project.",
                      );
                    });
                }}
              />
            </div>
          );
        })}
      </div>
      <VersionsButton title={title} onOpen={() => show("versions")} />
      <Button id="rename" symbol="pencil" onClick={() => open("rename")}>
        Rename current project
      </Button>
      <Button
        id="reset"
        symbol="rotate-ccw"
        onClick={() => switchProject(() => library.create({ data: sample() }))}
      >
        Add sample project
      </Button>
    </Modal>
  );
}
