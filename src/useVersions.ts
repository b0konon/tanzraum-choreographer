import { useEffect, useRef, useState } from "react";
import {
  deleteVersion,
  listVersions,
  restoreVersion,
  saveVersion,
} from "./editor";
import type { VersionInfo } from "./storage";

export type VersionWork = {
  at: "new" | number;
  kind: "save" | "restore" | "delete";
};
export type VersionFailure = { at: VersionWork["at"]; text: string };

export function versionNameProblem(name: string) {
  const length = name.trim().length;
  if (!length) return "Enter a name for the version.";
  if (length > 80) return `Use up to 80 characters. This name has ${length}.`;
  return null;
}
export function versionFailure(error: unknown, kind: VersionWork["kind"]) {
  // Browser and database errors have their own names and technical messages.
  return error instanceof Error && error.name === "Error" && error.message
    ? error.message
    : `Could not ${kind} the version. Check that this browser allows storage and has free space, then try again.`;
}
export const newestFirst = (versions: VersionInfo[]) =>
  [...versions].sort((a, b) => b.created - a.created || b.id - a.id);

/** The open project's versions, with one change running at a time. */
export function useVersions() {
  const [versions, show] = useState<VersionInfo[] | null>(null),
    [unread, setUnread] = useState(false),
    [working, work] = useState<VersionWork | null>(null),
    [failure, fail] = useState<VersionFailure | null>(null),
    [notice, notify] = useState("");
  const busy = useRef(false),
    mounted = useRef(false),
    request = useRef(0);
  async function refresh() {
    const current = ++request.current;
    try {
      const rows = await listVersions();
      // A slow earlier answer must not hide a version saved since.
      if (current !== request.current) return;
      show(newestFirst(rows));
      setUnread(false);
    } catch {
      if (current === request.current) setUnread(true);
    }
  }
  useEffect(() => {
    mounted.current = true;
    void refresh();
    return () => {
      mounted.current = false;
    };
  }, []);
  function clear() {
    fail(null);
    notify("");
  }
  /** Resolves to whether the change went through. */
  async function run(next: VersionWork, action: () => Promise<string>) {
    if (busy.current) return false;
    busy.current = true;
    clear();
    work(next);
    try {
      const text = await action();
      // Restoring opens another project, which closes this view.
      if (next.kind !== "restore") await refresh();
      notify(text);
      return true;
    } catch (error) {
      const text = versionFailure(error, next.kind);
      // The dialog may be closed by now, so nothing else would say it failed.
      if (!mounted.current) alert(text);
      else {
        await refresh();
        fail({ at: next.at, text });
      }
      return false;
    } finally {
      busy.current = false;
      work(null);
    }
  }
  return {
    versions,
    unread,
    working,
    failure,
    notice,
    refresh,
    clear,
    async save(input: string) {
      if (busy.current) return false;
      const name = input.trim(),
        text = versionNameProblem(name);
      if (text) {
        notify("");
        fail({ at: "new", text });
        return false;
      }
      return run({ at: "new", kind: "save" }, async () => {
        await saveVersion(name);
        return `Saved “${name}”.`;
      });
    },
    restore: ({ id, name }: VersionInfo) =>
      run({ at: id, kind: "restore" }, async () => {
        await restoreVersion(id);
        return `Opened a copy of “${name}”.`;
      }),
    remove: ({ id, name }: VersionInfo) =>
      run({ at: id, kind: "delete" }, async () => {
        await deleteVersion(id);
        return `Deleted “${name}”.`;
      }),
  };
}
