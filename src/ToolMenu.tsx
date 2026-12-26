import {
  useCallback,
  useRef,
  type ComponentProps,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Button, type SymbolName } from "./shared";
import "./tool-menu.css";

/** Something a menu switches on and off. The menu stays open meanwhile. */
export function ToolToggle({
  on,
  children,
  className = "",
  ...props
}: ComponentProps<typeof Button> & { on: boolean }) {
  return (
    <Button
      {...props}
      className={("toolToggle " + className).trim()}
      role="switch"
      aria-checked={on}
    >
      <span>{children}</span>
      <i aria-hidden />
    </Button>
  );
}

/** One choice out of a few, side by side. */
export function Segments({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="choices" role="group" aria-label={label}>
      {children}
    </div>
  );
}

/** Up and down move through a menu. Left and right still change formations. */
function browse(e: KeyboardEvent<HTMLDivElement>) {
  const { key, target } = e;
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(key)) return;
  // Fields and sliders need these keys themselves.
  if (!(target instanceof HTMLButtonElement)) return;
  const items = [
      ...e.currentTarget.querySelectorAll<HTMLElement>(
        "button:enabled, input:enabled, select:enabled",
      ),
    ].filter((item) => item.getClientRects().length),
    at = items.indexOf(target),
    to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: -1 }[key]!;
  e.preventDefault();
  items.at(to % items.length)?.focus();
}

/** Puts related tools behind one button, which stays next to its open menu. */
export function ToolMenu({
  id,
  symbol,
  label,
  title = label,
  badge,
  status = typeof badge === "object" || typeof badge === "boolean"
    ? undefined
    : badge,
  active,
  className = "",
  up: upwards = false,
  stay,
  children,
}: {
  id: string;
  symbol?: SymbolName;
  label: string;
  title?: string;
  /** A short state or number shown on the button. */
  badge?: ReactNode;
  /** The state in words, read out after the title. A plain badge is as well. */
  status?: string | number | bigint;
  /** Something in the menu is switched on. */
  active?: boolean;
  className?: string;
  /** Opens above the button even with room below, to keep that in sight. */
  up?: boolean;
  /** Taps on elements that match leave the menu open, except on other menus. */
  stay?: string;
  /** Call close before opening a dialog. Focus returns to the button. */
  children: ReactNode | ((close: () => void) => ReactNode);
}) {
  const button = useRef<HTMLButtonElement>(null),
    menu = useRef<HTMLDivElement>(null);
  // The same function every time, so that the listener below can be removed.
  const close = useCallback(() => {
    menu.current?.hidePopover();
    button.current?.focus({ preventScroll: true });
  }, []);
  // Browsers only count taps, so a drag on the timeline would leave it open.
  const leave = useCallback(
    (e: globalThis.PointerEvent) => {
      const target = e.target as Element;
      if (menu.current?.contains(target) || button.current?.contains(target))
        return;
      if (stay && target.closest(stay) && !target.closest("[popovertarget]"))
        return;
      menu.current?.hidePopover();
    },
    [stay],
  );
  /** Browsers only do this for menus that a tap elsewhere closes. */
  function escape(e: KeyboardEvent) {
    if (!stay || e.key !== "Escape" || !menu.current?.matches(":popover-open"))
      return;
    // Escape would also leave the selection or path tools.
    e.stopPropagation();
    close();
  }
  function place() {
    const box = menu.current,
      opener = button.current?.getBoundingClientRect();
    if (!box || !opener) return;
    box.style.maxHeight = "";
    const gap = 8,
      edge = 8,
      below = innerHeight - opener.bottom - gap - edge,
      above = opener.top - gap - edge,
      up = (upwards || below < box.offsetHeight) && above > below;
    box.style.maxHeight = Math.max(up ? above : below, 120) + "px";
    const { width } = box.getBoundingClientRect();
    // Held at the side of the button, so that it can grow while it is open.
    box.style.top = up ? "auto" : opener.bottom + gap + "px";
    box.style.bottom = up ? innerHeight - opener.top + gap + "px" : "auto";
    box.style.left =
      Math.max(edge, Math.min(opener.left, innerWidth - width - edge)) + "px";
    box.style.opacity = "";
  }
  const named = title + (status || status === 0 ? ", " + status : "");
  return (
    <>
      <Button
        ref={button}
        id={id}
        className={["toolMenuButton", className, active && "active"]
          .filter(Boolean)
          .join(" ")}
        symbol={symbol}
        title={named}
        aria-label={named}
        popoverTarget={id + "Menu"}
        onKeyDown={escape}
      >
        <span>{label}</span>
        {badge !== undefined && badge !== null && <b>{badge}</b>}
      </Button>
      <div
        ref={menu}
        id={id + "Menu"}
        className="toolMenu"
        popover={stay ? "manual" : "auto"}
        role="group"
        aria-label={title}
        onKeyDown={(e) => {
          browse(e);
          escape(e);
        }}
        onBeforeToggle={(e) => {
          // It would flash in the corner before it has its place.
          if (e.newState === "open") e.currentTarget.style.opacity = "0";
        }}
        onToggle={(e) => {
          if (e.newState !== "open") {
            removeEventListener("resize", close);
            removeEventListener("pointerdown", leave, true);
            return;
          }
          place();
          addEventListener("pointerdown", leave, true);
          // Its button has moved, and may not even be there any more.
          addEventListener("resize", close, { once: true });
        }}
      >
        {typeof children === "function" ? children(close) : children}
      </div>
    </>
  );
}
