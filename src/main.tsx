import { useLayoutEffect, useSyncExternalStore } from "react";
import { language, subscribeLanguage, updateDocumentLanguage } from "./i18n";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { SaveRecovery } from "./SaveRecovery";
import { init, warnBeforeUnload } from "./editor";
import "./style.css";

window.addEventListener("beforeunload", warnBeforeUnload);
function Studio() {
  const locale = useSyncExternalStore(subscribeLanguage, () => language);
  useLayoutEffect(() => updateDocumentLanguage(locale), [locale]);
  return (
    <>
      <SaveRecovery />
      <App />
    </>
  );
}
createRoot(document.getElementById("root")!).render(<Studio />);
void init();
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker
    .register(import.meta.env.BASE_URL + "sw.js")
    .catch((error) => console.warn("Offline launch unavailable", error));
}
