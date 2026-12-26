import { tr } from "./i18n";
import {
  useLayoutEffect,
  useRef,
  type ComponentProps,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { open } from "./editor";
import { Button } from "./shared";
export function close() {
  open(null);
}
/** The way out at the left, the title, and what the dialog is for at the right. */
export function SheetBar({
  id,
  title,
  out,
  children,
}: {
  id: string;
  title: ReactNode;
  out?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="sheetBar">
      <div>{out}</div>
      <h2 id={id} tabIndex={-1}>
        {title}
      </h2>
      <div>{children}</div>
    </div>
  );
}
/** Leaves a dialog, or with `back` only its current page. */
export function Leave({
  back,
  ...props
}: Parameters<typeof Button>[0] & { back?: boolean }) {
  return (
    <Button
      className="leave"
      symbol={back ? "chevron-left" : undefined}
      {...props}
    />
  );
}
/** What a dialog is for. The bar has room for a word, `full` says it all. */
export function MainAction({
  full,
  ...props
}: ComponentProps<"button"> & { full?: string }) {
  return (
    <button className="primary" title={full} aria-label={full} {...props} />
  );
}
/** A sheet opened from the toolbar. It belongs to the page instead, because the
    toolbar's styles would reach its buttons. */
export function Sheet({
  id,
  title,
  onClose,
  children,
}: {
  id: string;
  title: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return createPortal(
    <dialog
      id={id}
      ref={ref}
      aria-labelledby={id + "Heading"}
      onKeyDown={(e) => e.stopPropagation()}
      onClose={onClose}
    >
      <SheetBar
        id={id + "Heading"}
        title={title}
        out={<Leave onClick={onClose}>{tr("Cancel")}</Leave>}
      />
      <div className="sheetBody">{children}</div>
    </dialog>,
    document.body,
  );
}
export function Modal({
  title,
  label,
  fullLabel,
  out,
  foot,
  children,
  submit = close,
  wide = false,
  disabled = false,
}: {
  title: string;
  /** What submitting does. Without it, changes count at once and the dialog is
      only done. Null leaves the closing to the content. */
  label?: string | null;
  /** Says it in full where the bar only has room for a word. */
  fullLabel?: string;
  /** Replaces the way out, or only its text. */
  out?: ReactNode;
  /** Stays in view below what scrolls. */
  foot?: ReactNode;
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
  const way =
    out ||
    (label === undefined ? null : label === null ? tr("Close") : tr("Cancel"));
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
        className="sheetForm"
        onSubmit={(e) => {
          e.preventDefault();
          if (!disabled) submit(new FormData(e.currentTarget));
        }}
      >
        <SheetBar
          id="heading"
          title={title}
          out={
            typeof way === "string" ? (
              <Leave id="close" onClick={close}>
                {way}
              </Leave>
            ) : (
              way
            )
          }
        >
          {label !== null && (
            <MainAction id="submit" disabled={disabled} full={fullLabel}>
              {label ?? tr("Done")}
            </MainAction>
          )}
        </SheetBar>
        <div id="fields" className="sheetBody">
          {children}
        </div>
        {foot}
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
    <label className="field text">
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
