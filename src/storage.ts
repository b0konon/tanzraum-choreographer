import { tr } from "./i18n";
import { ImportError, unzipVerified } from "./archiveIntegrity";
import { countError, normalizeCount } from "./counts";
import { cueError } from "./cues";
import { loadBackground, validateBackground } from "./stageBackground";
import { validTiming } from "./timing";
import Dexie from "dexie";
import * as zip from "fflate";
import {
  directions,
  groupError,
  markerError,
  normalizePlan,
  type DancerGroup,
  type Loaded,
  type Routine,
  type Row,
  type Project,
} from "./model";

export type ListedProject = Row & { versionIds: number[] };

export type VersionInfo = {
  id: number;
  projectId: number;
  name: string;
  created: number;
  dancers: number;
  formations: number;
  music: string;
};

export type Crew = {
  id: number;
  name: string;
  dancers: Routine["dancers"];
  updated: number;
};

function trimmedName(value: unknown, label: string) {
  const name = typeof value === "string" ? value.trim() : "";
  if (!name || name.length > 80)
    throw Error(tr("Enter a {0} name between 1 and 80 characters.", label));
  return name;
}

function snapshotDancers(dancers: Routine["dancers"]) {
  if (!Array.isArray(dancers) || dancers.length < 1 || dancers.length > 60)
    throw Error(tr("A crew needs between 1 and 60 dancers."));
  return Array.from(dancers, (dancer) => {
    const name = trimmedName(dancer?.name, "dancer");
    const color = dancer.color;
    if (typeof color !== "string" || !/^#[0-9a-f]{6}$/i.test(color))
      throw Error(
        tr("Use a six-digit hex color for each dancer, such as #123456."),
      );
    return { name, color };
  });
}

// Providers exchange { data, track } with an optional original audio File.
// Local IDs and revision counters never travel with an exported project.
export function createLibrary(name: string) {
  const db = new Dexie(name);
  db.version(1).stores({
    projects: "++id,updated",
    tracks: "",
    preferences: "",
  });
  db.version(2).stores({ crews: "++id,updated" });
  db.version(3).stores({ versions: "++id,projectId", snapshots: "" });
  // Browsing history only needs metadata, even for projects with large media.
  const versions = db.table<VersionInfo, number, Omit<VersionInfo, "id">>(
    "versions",
  );
  const snapshots = db.table<{ data: Routine; track: Blob | null }, number>(
    "snapshots",
  );
  const crews = db.table<Crew, number, Omit<Crew, "id">>("crews");
  const projects = db.table<Row, number, Omit<Row, "id"> & { id?: number }>(
    "projects",
  );
  const tracks = db.table<File, number>("tracks");
  const preferences = db.table<number, string>("preferences");
  const write = <T>(fn: () => Promise<T>) =>
    db.transaction("rw", projects, tracks, preferences, fn);
  const writeHistory = <T>(fn: () => Promise<T>) =>
    db.transaction(
      "rw",
      [projects, tracks, preferences, versions, snapshots],
      fn,
    );
  const history = (projectId: number) =>
    versions.where("projectId").equals(projectId);
  const list = () => projects.orderBy("updated").reverse().toArray();

  async function requireCrew(id: number) {
    if (!Number.isSafeInteger(id) || id < 1 || !(await crews.get(id)))
      throw Error(tr("The crew no longer exists."));
  }

  async function saveCrew(
    input: string,
    dancers: Routine["dancers"],
    id?: number,
  ): Promise<Crew> {
    const name = trimmedName(input, "crew");
    const snapshot = snapshotDancers(dancers);
    return db.transaction("rw", crews, async () => {
      if (id !== undefined) await requireCrew(id);
      const key = name.normalize().toLowerCase();
      const duplicate = await crews
        .filter(
          (crew) =>
            crew.id !== id && crew.name.normalize().toLowerCase() === key,
        )
        .first();
      if (duplicate) throw Error(tr("A crew with that name already exists."));
      const row = { name, dancers: snapshot, updated: Date.now() };
      if (id === undefined) return { ...row, id: await crews.add(row) };
      await crews.update(id, row);
      return { ...row, id };
    });
  }

  function asFile(media: Blob | null | undefined, name: string) {
    if (!media) return null;
    return media instanceof File
      ? media
      : new File([media], name, { type: media.type });
  }

  async function requireRevision(id: number, revision: number) {
    const row = await projects.get(id);
    if (!row || row.revision !== revision)
      throw Error(
        tr(
          "This project changed in another tab. Export a copy before reloading.",
        ),
      );
    return row;
  }

  async function requireVersion(projectId: number, id: number) {
    const version = await versions.get(id);
    if (!version || version.projectId !== projectId)
      throw Error(tr("The version no longer exists."));
    return version;
  }

  async function read(id: number) {
    const row = await projects.get(id);
    if (!row) throw Error(tr("The project no longer exists."));
    const media: Blob | undefined = await tracks.get(id);
    const track = asFile(media, row.music);
    return { ...row, track };
  }
  async function create({ data, track = null }: Project) {
    const row = {
      data,
      revision: 1,
      updated: Date.now(),
      music: track?.name || "",
    };
    const id = await projects.add(row);
    if (track) await tracks.put(track, id);
    await preferences.put(id, "active");
    return { ...row, id, track };
  }
  return {
    close: () => db.close(),
    // Versions are immutable and can be added without advancing the project
    // revision. Read their keys alongside the displayed rows in one snapshot.
    list: () =>
      db.transaction("r", projects, versions, async () =>
        Promise.all(
          (await list()).map(async (row): Promise<ListedProject> => ({
            ...row,
            versionIds: await history(row.id).primaryKeys(),
          })),
        ),
      ),
    listVersions: (projectId: number) => history(projectId).reverse().toArray(),
    saveVersion: (projectId: number, revision: number, input: string) =>
      db.transaction("rw", projects, tracks, versions, snapshots, async () => {
        const name = trimmedName(input, "version");
        const { data, music } = await requireRevision(projectId, revision);
        const track = (await tracks.get(projectId)) ?? null;
        const info = {
          projectId,
          name,
          created: Date.now(),
          dancers: data.dancers.length,
          formations: data.forms.length,
          music,
        };
        const id = await versions.add(info);
        await snapshots.add({ data, track }, id);
        return { ...info, id };
      }),
    deleteVersion: (projectId: number, id: number) =>
      db.transaction("rw", versions, snapshots, async () => {
        await requireVersion(projectId, id);
        await snapshots.delete(id);
        await versions.delete(id);
      }),
    restoreVersion: (projectId: number, id: number) =>
      writeHistory(async () => {
        const { music } = await requireVersion(projectId, id);
        const snapshot = await snapshots.get(id);
        if (!snapshot) throw Error(tr("The version no longer exists."));
        const { data, track } = snapshot;
        const titles = new Set((await list()).map((row) => row.data.title));
        const original = data.title.trim();
        let number = 1;
        do {
          const suffix =
            number === 1
              ? " " + tr("restored")
              : " " + tr("restored {0}", number);
          data.title = original.slice(0, 45 - suffix.length).trimEnd() + suffix;
          number++;
        } while (data.title === original || titles.has(data.title));
        return create({ data, track: asFile(track, music) });
      }),
    listCrews: () => crews.orderBy("updated").reverse().toArray(),
    saveCrew,
    deleteCrew: (id: number) =>
      db.transaction("rw", crews, async () => {
        await requireCrew(id);
        await crews.delete(id);
      }),
    initialize: (initial: Routine): Promise<Loaded & { created?: true }> =>
      write(async () => {
        const active = await preferences.get("active");
        if (active) return read(active);
        // Someone's very first project.
        return { ...(await create({ data: initial })), created: true };
      }),
    open: (id: number) =>
      write(async () => {
        const row = await read(id);
        await preferences.put(id, "active");
        return row;
      }),
    create: (project: Project) => write(() => create(project)),
    duplicate: (id: number) =>
      write(async () => {
        const project = await read(id);
        project.data.title =
          project.data.title.slice(0, 44 - tr("copy").length) +
          " " +
          tr("copy");
        return create(project);
      }),
    remove: ({ id, revision, versionIds }: ListedProject, currentId: number) =>
      writeHistory(async () => {
        const rows = await list();
        const target = rows.find((row) => row.id === id);
        const ids = await history(id).primaryKeys();
        if (
          !target ||
          target.revision !== revision ||
          ids.length !== versionIds.length ||
          ids.some((key, i) => key !== versionIds[i])
        )
          throw Error(
            tr(
              "The project or its saved versions changed. Review the refreshed list before deleting.",
            ),
          );
        const remaining = rows.filter((row) => row.id !== id);
        if (!remaining.length) throw Error(tr("Keep at least one project."));
        await snapshots.bulkDelete(ids);
        await versions.bulkDelete(ids);
        await projects.delete(id);
        await tracks.delete(id);
        const next = currentId === id ? remaining[0].id : currentId;
        await preferences.put(next, "active");
        return read(next);
      }),
    save: (
      id: number,
      revision: number,
      { data, track }: Project,
      trackChanged: boolean,
    ) =>
      write(async () => {
        await requireRevision(id, revision);
        if (trackChanged) {
          if (track) await tracks.put(track, id);
          else await tracks.delete(id);
        }
        await projects.put({
          id,
          revision: revision + 1,
          data,
          updated: Date.now(),
          music: track?.name || "",
        });
        return revision + 1;
      }),
  };
}
export const library = createLibrary("tanzraum-library");

export function validateRoutine(p: Routine) {
  const validPoint = (pt: unknown) =>
    Array.isArray(pt) &&
    pt.length === 2 &&
    pt.every((v) => Number.isFinite(v) && v >= 0 && v <= 100);
  const named = (o: { name: string }) =>
    typeof o.name === "string" && o.name.trim();
  if (
    typeof p.title !== "string" ||
    !p.title.trim() ||
    !Array.isArray(p.dancers) ||
    !p.dancers.length ||
    !Array.isArray(p.forms) ||
    !p.forms.length ||
    !p.dancers.every(
      (d) =>
        named(d) &&
        typeof d.color === "string" &&
        /^#[0-9a-f]{6}$/i.test(d.color),
    ) ||
    !p.forms.every(
      (f) =>
        named(f) &&
        typeof f.note === "string" &&
        Number.isFinite(f.duration) &&
        f.duration >= 0.1 &&
        f.duration <= 3600 &&
        Number.isFinite(f.travel) &&
        f.travel >= 0 &&
        f.travel <= f.duration &&
        Array.isArray(f.points) &&
        f.points.length === p.dancers.length &&
        (f.locked === undefined ||
          (Array.isArray(f.locked) &&
            f.locked.length === f.points.length &&
            f.locked.every((value) => typeof value === "boolean"))) &&
        (f.wings === undefined ||
          (Array.isArray(f.wings) &&
            f.wings.length === f.points.length &&
            f.wings.every(
              (v) => v === null || v === "left" || v === "right",
            ))) &&
        (f.facing === undefined ||
          (Array.isArray(f.facing) &&
            f.facing.length === f.points.length &&
            f.facing.every((v) => v === null || directions.includes(v)))) &&
        (f.timings === undefined ||
          (Array.isArray(f.timings) &&
            f.timings.length === f.points.length &&
            f.timings.every((v) => v === null || validTiming(v)))) &&
        (f.controls === undefined ||
          (Array.isArray(f.controls) &&
            f.controls.length === f.points.length &&
            f.controls.every(
              (v) =>
                v === null ||
                validPoint(v) ||
                (Array.isArray(v) &&
                  v.length === 2 &&
                  validPoint(v[0]) &&
                  validPoint(v[1])),
            ))) &&
        f.points.every(validPoint),
    )
  )
    throw Error(tr("Invalid choreography."));
  if (p.background !== undefined) validateBackground(p.background);
  if (p.obstacles !== undefined) {
    if (!Array.isArray(p.obstacles) || p.obstacles.length > 100)
      throw Error(tr("Invalid stage obstacles."));
    const ids = new Set<string>();
    for (const obstacle of p.obstacles) {
      if (
        typeof obstacle?.id !== "string" ||
        !obstacle.id.trim() ||
        ids.has(obstacle.id) ||
        (obstacle.kind !== "prop" && obstacle.kind !== "zone") ||
        (obstacle.shape !== "rect" && obstacle.shape !== "ellipse")
      )
        throw Error(tr("Invalid stage obstacle."));
      const { x, y, width, height } = obstacle;
      if (
        ![x, y, width, height].every(Number.isFinite) ||
        width <= 0 ||
        height <= 0 ||
        x < width / 2 ||
        x > 100 - width / 2 ||
        y < height / 2 ||
        y > 100 - height / 2
      )
        throw Error(tr("Stage obstacles must fit entirely onstage."));
      obstacle.name = trimmedName(obstacle.name, tr("stage obstacle"));
      ids.add(obstacle.id);
    }
  }
  if (p.markers !== undefined) {
    // A shortened routine or unloaded track may leave markers beyond its end.
    if (!Array.isArray(p.markers)) throw Error(tr("Invalid song markers."));
    const ids = new Set<string>();
    for (const marker of p.markers) {
      if (
        typeof marker?.id !== "string" ||
        !marker.id.trim() ||
        ids.has(marker.id) ||
        markerError(marker)
      )
        throw Error(tr("Invalid song marker."));
      ids.add(marker.id);
      marker.name = marker.name.trim();
    }
    p.markers.sort((a, b) => a.start - b.start);
  }
  if (p.counts !== undefined) {
    if (!Array.isArray(p.counts)) throw Error(tr("Invalid count markers."));
    const ids = new Set<string>();
    const times = new Set<number>();
    for (const marker of p.counts) {
      if (
        typeof marker?.id !== "string" ||
        !marker.id.trim() ||
        ids.has(marker.id) ||
        times.has(marker.time) ||
        countError(marker)
      )
        throw Error(tr("Invalid count marker."));
      ids.add(marker.id);
      times.add(marker.time);
    }
    p.counts = p.counts.map(normalizeCount).sort((a, b) => a.time - b.time);
  }
  if (p.groups !== undefined) {
    if (!Array.isArray(p.groups)) throw Error(tr("Invalid dancer groups."));
    const checked: DancerGroup[] = [];
    for (const group of p.groups) {
      if (
        typeof group?.id !== "string" ||
        !group.id.trim() ||
        checked.some(({ id }) => id === group.id) ||
        groupError(group, p.dancers.length, checked)
      )
        throw Error(tr("Invalid dancer group."));
      group.name = group.name.trim();
      checked.push(group);
    }
  }
  if (p.cues !== undefined) {
    if (!Array.isArray(p.cues)) throw Error(tr("Invalid step cues."));
    const ids = new Set<string>();
    for (const cue of p.cues) {
      if (
        typeof cue?.id !== "string" ||
        !cue.id.trim() ||
        ids.has(cue.id) ||
        cueError(p, cue)
      )
        throw Error(tr("Invalid step cue."));
      ids.add(cue.id);
      cue.text = cue.text.trim();
    }
    p.cues.sort((a, b) => a.start - b.start);
  }
  if (p.plans !== undefined) {
    if (!Array.isArray(p.plans)) throw Error(tr("Invalid rehearsal plans."));
    const ids = new Set<string>();
    p.plans = Array.from(p.plans, (plan) => {
      if (typeof plan?.id !== "string" || !plan.id.trim() || ids.has(plan.id))
        throw Error(tr("Invalid rehearsal plan ID."));
      ids.add(plan.id);
      const result = normalizePlan(plan);
      if (typeof result === "string")
        throw Error(tr("Invalid rehearsal plan.") + " " + result);
      return result;
    });
  }
  return p;
}

export const projectFiles = (() => {
  const encode = (value: unknown) => zip.strToU8(JSON.stringify(value));
  const decode = (bytes: Uint8Array) => JSON.parse(zip.strFromU8(bytes));
  async function readRoutine(bytes: Uint8Array) {
    const data = validateRoutine(decode(bytes));
    // Check that the browser can actually decode the embedded raster before saving.
    if (data.background && typeof Image !== "undefined")
      await loadBackground(data.background);
    return data;
  }
  return {
    async save({ data, track }: Project) {
      const music = track
        ? { name: track.name, type: track.type, size: track.size }
        : null;
      const entries: Record<string, Uint8Array> = {
        "manifest.json": encode({ format: "tanzraum", version: 1, music }),
        "choreography.json": encode(data),
      };
      if (track)
        entries["audio/original"] = new Uint8Array(await track.arrayBuffer());
      // Media is already compressed. Store it directly to avoid recompressing on tablets.
      const bytes = zip.zipSync(entries, { level: 0 });
      const filename = data.title.replace(/[\\/:*?"<>|]/g, "_") + ".tanzraum";
      return new File([new Uint8Array(bytes)], filename, {
        type: "application/zip",
      });
    },
    /** `untimed` marks an import whose formation times are only made up. */
    async open(
      file: Blob,
    ): Promise<{ data: Routine; track: File | null; untimed?: boolean }> {
      const bytes = new Uint8Array(await file.arrayBuffer()),
        name = file instanceof File ? file.name : "";
      if (zip.strFromU8(bytes.subarray(0, 4), true) === "%PDF") {
        const { readArrangeUs } = await import("./arrangeUs");
        const data = validateRoutine(readArrangeUs(bytes, name));
        return { data, track: null, untimed: true };
      }
      // These are encrypted from the first byte on, so only the name tells.
      if (/\.arrus$/i.test(name))
        throw new ImportError(
          tr(
            "ArrangeUs encrypts its .arrus files, so Tanzraum can’t read them. Export the project from ArrangeUs as a PDF and import that instead.",
          ),
        );
      if (bytes[0] !== 80 || bytes[1] !== 75)
        return { data: await readRoutine(bytes), track: null };
      const allowed = new Set([
        "manifest.json",
        "choreography.json",
        "audio/original",
      ]);
      const entries = unzipVerified(bytes, (entry) => {
        if (!allowed.delete(entry.name)) return false;
        if (
          entry.compression !== 0 ||
          entry.size !== entry.originalSize ||
          entry.size > bytes.length
        )
          throw Error(tr("Invalid archive entry."));
        return true;
      });
      for (const name of ["manifest.json", "choreography.json"])
        if (!entries[name])
          throw Error(
            tr(
              "This is not a complete Tanzraum project: {0} is missing.",
              name,
            ),
          );
      const manifest = decode(entries["manifest.json"]);
      if (manifest.format !== "tanzraum" || manifest.version !== 1)
        throw Error(tr("Unsupported archive."));
      const data = await readRoutine(entries["choreography.json"]);
      const music = manifest.music;
      if (!music) return { data, track: null };
      const original = entries["audio/original"];
      if (
        !original ||
        original.length !== music.size ||
        typeof music.name !== "string" ||
        typeof music.type !== "string"
      )
        throw Error(tr("Invalid audio."));
      const track = new File([new Uint8Array(original)], music.name, {
        type: music.type,
      });
      return { data, track };
    },
  };
})();
