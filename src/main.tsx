import "./sheets.css";
import { useLayoutEffect, useSyncExternalStore } from "react";
import { language, subscribeLanguage, updateDocumentLanguage } from "./i18n";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { SaveRecovery } from "./SaveRecovery";
import { UpdateNotice } from "./UpdateNotice";
import { startUpdates } from "./updates";
import { init, warnBeforeUnload } from "./editor";
import { greet } from "./guide";
import { followKeyboard } from "./visibleArea";
import "./style.css";

window.addEventListener("beforeunload", warnBeforeUnload);
followKeyboard();
function Studio() {
  const locale = useSyncExternalStore(subscribeLanguage, () => language);
  useLayoutEffect(() => updateDocumentLanguage(locale), [locale]);
  return (
    <>
      <UpdateNotice />
      <SaveRecovery />
      <App />
    </>
  );
}
createRoot(document.getElementById("root")!).render(<Studio />);
void init().then(greet);
if (new URLSearchParams(location.search).has("touchlog"))
  void import("./touchLog").then((log) => log.showTouchLog());
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  void startUpdates(import.meta.env.BASE_URL + "sw.js");
}
