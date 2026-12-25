import { createRoot } from "react-dom/client";
import { App } from "./App";
import { SaveRecovery } from "./SaveRecovery";
import { init, warnBeforeUnload } from "./editor";
import "./style.css";

window.addEventListener("beforeunload", warnBeforeUnload);
createRoot(document.getElementById("root")!).render(
  <>
    <SaveRecovery />
    <App />
  </>,
);
void init();
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker
    .register(import.meta.env.BASE_URL + "sw.js")
    .catch((error) => console.warn("Offline launch unavailable", error));
}
