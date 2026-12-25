import { useState, useEffect } from "react";
import {
  open,
  switchProject,
  listProjects,
  activeId,
} from "./editor";
import { library, projectFiles } from "./storage";
import { sample, type Row } from "./model";
import { Button, Mini } from "./shared";
import { Modal } from "./Modal";
export { Export } from "./ExportDialog";
export function Projects() {
  const [rows, load] = useState<Row[]>([]);
  useEffect(() => {
    listProjects()
      .then(load)
      .catch(() => alert("Cannot read the library."));
  }, []);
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
                const project = await projectFiles.open(file).catch(() => {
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
        {rows.map(({ id, data, music, updated }) => (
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
                if (
                  confirm(
                    "Permanently delete “" +
                      data.title +
                      "” and its local music?",
                  )
                )
                  switchProject(() => library.remove(id, activeId()!));
              }}
            />
          </div>
        ))}
      </div>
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
