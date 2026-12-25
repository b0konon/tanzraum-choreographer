import { tr } from "./i18n";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { open } from "./editor";
import { Button } from "./shared";
export function close() {
  open(null);
}
export function Modal({
  title,
  label = tr("Done"),
  children,
  submit = close,
  wide = false,
  disabled = false,
}: {
  title: string;
  label?: string | null; // Null leaves the closing to the content.
  children: ReactNode;
  submit?: (fields: FormData) => void;
  wide?: boolean;
  disabled?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const opener = document.activeElement;
    dialog.showModal();
    return () => {
      // Let the browser return focus before React detaches the dialog.
      dialog.close();
      if (
        document.activeElement === document.body &&
        opener instanceof HTMLElement
      )
        opener.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      id="modal"
      aria-labelledby="heading"
      className={wide ? "wide" : ""}
      ref={ref}
      onCancel={close}
    >
      <form
        id="form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!disabled) submit(new FormData(e.currentTarget));
        }}
      >
        <div className="heading">
          <span id="heading">{title}</span>
          <div className="space" />
          <Button id="close" title={tr("Close")} symbol="x" onClick={close} />
        </div>
        <div id="fields">{children}</div>
        {label !== null && (
          <button id="submit" className="primary" disabled={disabled}>
            {label}
          </button>
        )}
      </form>
    </dialog>
  );
}
export function Name({
  value,
  label = "Name",
}: {
  value: string;
  label?: string;
}) {
  return (
    <label>
      {label}
      <input
        required
        maxLength={45}
        id="nameField"
        name="name"
        defaultValue={value}
        pattern={".*\\S.*"}
      />
    </label>
  );
}
export const nameOf = (f: FormData) => String(f.get("name")).trim();
export const num = (f: FormData, key: string) => Number(f.get(key));
