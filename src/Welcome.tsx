import { useEffect, useRef } from "react";
import { open, useEditor } from "./editor";
import { tr } from "./i18n";
import { close, Modal } from "./Modal";
import { Logo } from "./Logo";
import { importProject } from "./Projects";
import { Button, Icon, type SymbolName } from "./shared";
import "./guide.css";

function Choice({
  id,
  symbol,
  title,
  text,
  onClick,
}: {
  id: string;
  symbol: SymbolName;
  title: string;
  text: string;
  onClick: () => void;
}) {
  return (
    <Button id={id} className="more" symbol={symbol} onClick={onClick}>
      <span>
        {title}
        <em>{text}</em>
      </span>
      <Icon name="chevron-right" />
    </Button>
  );
}

/** Greets someone whose library was just created. */
export function Welcome() {
  const intro = useRef<HTMLParagraphElement>(null),
    file = useRef<HTMLInputElement>(null),
    unsaved = useEditor((s) => !!s.saveError);
  // Reading starts at the top instead of on the button that closes this.
  useEffect(() => intro.current?.focus(), []);
  return (
    <Modal title={tr("Welcome to Tanzraum")} label={null}>
      <Logo />
      <p className="hint intro" ref={intro} tabIndex={-1}>
        {tr(
          "Plan where everyone in your dance group stands and how you get from one formation to the next.",
        )}
      </p>
      <div className="rows">
        <Choice
          id="welcomeNew"
          symbol="plus"
          title={tr("Start a new choreography")}
          text={tr("With your own group, step by step")}
          onClick={() => open("newProject")}
        />
        <Choice
          id="welcomeExample"
          symbol="play"
          title={tr("Look at the example")}
          text={tr("A short routine to play and try things out")}
          onClick={close}
        />
        <Choice
          id="welcomeImport"
          symbol="upload"
          title={tr("Open a file from someone")}
          text={tr("A .tanzraum file you were sent")}
          onClick={() => file.current?.click()}
        />
      </div>
      <input
        ref={file}
        id="welcomeFile"
        type="file"
        hidden
        onChange={(e) => {
          const chosen = e.target.files?.[0];
          e.target.value = "";
          // Opening it closes the welcome. If it fails, the choice stays open.
          if (chosen) void importProject(chosen);
        }}
      />
      <p className="hint">
        {unsaved
          ? tr(
              "This browser can’t save projects right now. Use Export before you close the page to keep your work.",
            )
          : tr(
              "Your projects are saved only on this device. Export makes a backup you can keep somewhere else or send.",
            )}
      </p>
    </Modal>
  );
}
