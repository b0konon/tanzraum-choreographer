import { cancelImport, useMusicImport } from "./musicImport";
import { tr } from "./i18n";
import { Button } from "./shared";
import "./import-status.css";

/** The status region stays in the page so that its text is read out. */
export function ImportStatus() {
  const { name, slow } = useMusicImport();
  return (
    <div className={"importStatus" + (name === null ? "" : " shown")}>
      <span role="status">
        {name !== null &&
          (slow
            ? tr(
                "Still importing “{0}”. It may be downloading from the cloud.",
                name,
              )
            : tr("Importing “{0}”…", name))}
      </span>
      {name !== null && (
        <Button
          id="cancelImport"
          title={tr("Cancel import")}
          aria-label={tr("Cancel import")}
          symbol="x"
          onClick={cancelImport}
        />
      )}
    </div>
  );
}
