import { createRoot } from "react-dom/client";
import { App } from "./App";
import { init } from "./editor";
import "./style.css";

createRoot(document.getElementById("root")!).render(<App />);
void init();
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker
    .register(import.meta.env.BASE_URL + "sw.js")
    .catch((error) => console.warn("Offline launch unavailable", error));
}
