import { create } from "zustand";
import {
  decode,
  decodeLimit,
  formats,
  identify,
  isSilentVideo,
  withType,
  type Kind,
} from "./audioFile";
import { activeId, changeTrack, get as editor } from "./editor";
import { tr } from "./i18n";
import { touching } from "./updates";

type Import = {
  /** The file being imported, once it takes long enough to mention. */
  name: string | null;
  slow: boolean;
};
export const useMusicImport = create<Import>(() => ({
  name: null,
  slow: false,
}));
const { setState: set } = useMusicImport;

type Failure = "empty" | "unreadable" | "silent" | "unsupported";
export function failureMessage(why: Failure, name: string, kind: Kind | null) {
  if (why === "empty")
    return tr(
      "“{0}” is empty. The download may not have finished. Try another copy.",
      name,
    );
  if (why === "unreadable")
    return tr(
      "“{0}” can’t be read. If it’s stored in iCloud or another cloud, download it in the Files app first, then import it again.",
      name,
    );
  if (why === "silent")
    return tr("“{0}” is a video without sound. Choose a file with music.", name);
  return kind
    ? tr(
        "This device can’t play “{0}” ({1}). It may be damaged or copy-protected. Try another copy or convert it to MP3 or M4A.",
        name,
        formats[kind].name,
      )
    : tr(
        "“{0}” isn’t a music file this device can play. Choose an MP3, M4A or WAV file, or convert it to one.",
        name,
      );
}

const patience = 8000;
/** Asks a media element. It may stay silent, as iOS can hold back loading. */
function probe(source: Blob, signal: AbortSignal) {
  return new Promise<"plays" | "fails" | "silent">((resolve) => {
    const audio = new Audio(),
      url = URL.createObjectURL(source);
    const finish = (result: "plays" | "fails" | "silent") => {
      clearTimeout(timer);
      signal.removeEventListener("abort", stop);
      audio.onloadedmetadata = audio.onerror = null;
      audio.removeAttribute("src");
      audio.load();
      URL.revokeObjectURL(url);
      resolve(result);
    };
    const stop = () => finish("silent");
    const timer = setTimeout(stop, patience);
    signal.addEventListener("abort", stop);
    audio.onloadedmetadata = () => finish("plays");
    audio.onerror = () => finish("fails");
    audio.preload = "metadata";
    audio.src = url;
    audio.load();
  });
}

type Check = { why: Failure; kind: Kind | null } | { converted: boolean };
async function check(file: File, signal: AbortSignal): Promise<Check> {
  if (!file.size) return { why: "empty", kind: null };
  let kind: Kind | null = null;
  try {
    kind = await identify(file);
    if (await isSilentVideo(file, kind)) return { why: "silent", kind };
  } catch {
    return { why: "unreadable", kind };
  }
  const answer = await probe(withType(file, kind), signal);
  if (answer === "plays" || signal.aborted) return { converted: false };
  try {
    await decode(file);
    return { converted: answer === "fails" };
  } catch (error) {
    // Reading fails with NotReadableError or NotFoundError, decoding with
    // EncodingError.
    const lost =
      error instanceof DOMException && /^Not(Readable|Found)/.test(error.name);
    return { why: lost ? "unreadable" : "unsupported", kind };
  }
}

/** Replacing the track closes dialogs and rewinds, so it waits its turn. */
async function quiet(signal: AbortSignal) {
  // iOS can lose the end of a touch, which must not hold up the import.
  const until = Date.now() + 5000;
  while (
    !signal.aborted &&
    (editor().busy ||
      editor().panel !== null ||
      (touching() && Date.now() < until))
  )
    await new Promise((resolve) => setTimeout(resolve, 100));
}

let current: AbortController | undefined;
export function cancelImport() {
  current?.abort();
  set({ name: null, slow: false });
}

/** Imports a track or says why it can't. A later import replaces this one. */
export async function importMusic(file: File) {
  cancelImport();
  const { signal } = (current = new AbortController()),
    project = activeId();
  const timers = [
    setTimeout(() => set({ name: file.name }), 400),
    setTimeout(() => set({ slow: true }), 10_000),
  ];
  const done = () => timers.forEach(clearTimeout);
  signal.addEventListener("abort", done);
  let message = "";
  try {
    const result = await check(file, signal);
    if ("why" in result)
      message = failureMessage(result.why, file.name, result.kind);
    else {
      await quiet(signal);
      if (signal.aborted) return;
      if (project !== activeId())
        message = tr(
          "“{0}” wasn’t imported because another project was opened. Import it again here.",
          file.name,
        );
      else {
        changeTrack(file);
        if (result.converted)
          message = tr(
            "This device can’t play “{0}” directly, so Tanzraum plays a converted copy. The project keeps the original file.",
            file.name,
          );
      }
    }
  } catch {
    message = failureMessage("unsupported", file.name, null);
  }
  if (signal.aborted) return;
  cancelImport();
  if (message) alert(message);
}
