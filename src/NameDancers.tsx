import { useEffect, useRef } from "react";
import { edit, open, useEditor } from "./editor";
import { nameless } from "./guide";
import { tr } from "./i18n";
import { Modal } from "./Modal";
import "./guide.css";

/** All names in one form. New routines number their dancers. */
export function NameDancers() {
  const dancers = useEditor((s) => s.data.dancers),
    list = useRef<HTMLOListElement>(null);
  // Start typing right away, at the first dancer without a name.
  useEffect(() => {
    const fields = [...list.current!.querySelectorAll("input")];
    (fields.find((field) => !field.value) ?? fields[0]).focus();
  }, []);
  return (
    <Modal
      title={tr("Dancers’ names")}
      label={tr("Save names")}
      submit={(fields) => {
        const names = fields.getAll("name").map((name) => String(name).trim());
        if (names.every((name, i) => !name || name === dancers[i].name))
          return open(null);
        edit((d) => {
          names.forEach((name, i) => {
            if (name) d.dancers[i].name = name;
          });
        });
      }}
    >
      <p className="hint">{tr("Leave a field empty to keep the number.")}</p>
      <ol className="nameList" ref={list}>
        {dancers.map(({ name, color }, i) => (
          <li key={i}>
            <i style={{ backgroundColor: color }} aria-hidden>
              {name[0]}
            </i>
            <input
              name="name"
              aria-label={tr("Name of dancer {0}", i + 1)}
              autoComplete="off"
              autoCapitalize="words"
              enterKeyHint={i < dancers.length - 1 ? "next" : "done"}
              maxLength={45}
              placeholder={nameless(name) ? tr("Name") : name}
              defaultValue={nameless(name) ? "" : name}
              onKeyDown={(e) => {
                if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
                const next = e.currentTarget
                  .closest("li")
                  ?.nextElementSibling?.querySelector("input");
                // The last field submits, as usual.
                if (!next) return;
                e.preventDefault();
                next.focus();
              }}
            />
          </li>
        ))}
      </ol>
    </Modal>
  );
}
