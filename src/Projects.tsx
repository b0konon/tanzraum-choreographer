import { useState, useEffect } from "react";
import {
  useEditor,
  open,
  switchProject,
  listProjects,
  activeId,
} from "./editor";
import { library, projectFiles } from "./storage";
import { sample, type Row } from "./model";
import { Button, Mini } from "./shared";
import { Modal, close } from "./Modal";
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
export function Export() {
  const { data, track } = useEditor();
  const [include, toggle] = useState(false),
    [file, prepare] = useState<File | null>(null),
    [failed, fail] = useState(false);
  useEffect(() => {
    let live = true;
    fail(false);
    projectFiles
      .save({ data, track: include ? track : null })
      .then((result) => {
        if (live) prepare(result);
      })
      .catch(() => {
        if (live) fail(true);
      });
    return () => {
      live = false;
    };
  }, [data, track, include]);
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
      <strong>{data.title}.tanzraum</strong>
      {track && (
        <label className="include">
          <input
            type="checkbox"
            id="include"
            checked={include}
            onChange={(e) => {
              prepare(null);
              toggle(e.target.checked);
            }}
          />
          Include original file · {track.name}
        </label>
      )}
      <small id="exportStatus">
        {failed
          ? "Could not prepare file. Try without music."
          : file
            ? (include
                ? "Includes the entire original file. Share only if you have permission."
                : "Choreography only. Music is excluded.") +
              " · " +
              Math.ceil(file.size / 1024).toLocaleString() +
              " KB"
            : "Preparing file…"}
      </small>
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
