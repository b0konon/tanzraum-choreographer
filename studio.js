"use strict";
const $ = (id) => /** @type {any} */ (document.getElementById(id));
const icon = (name) =>
  '<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">' +
  icons[name] +
  "</svg>";
document
  .querySelectorAll("[data-i]")
  .forEach((el) => (el.innerHTML = icon(el.getAttribute("data-i"))));
function applyTheme(dark) {
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  $("theme").innerHTML = icon(dark ? "sun" : "moon");
  $("theme").title = dark ? "Switch to light mode" : "Switch to dark mode";
  $("theme").setAttribute("aria-pressed", String(dark));
}
applyTheme(document.documentElement.dataset.theme === "dark");
$("theme").onclick = () => {
  applyTheme(document.documentElement.dataset.theme !== "dark");
  preferredTheme = document.documentElement.dataset.theme;
  try {
    localStorage.setItem("tanzraum-theme", preferredTheme);
  } catch {
    /* The theme still works for this session. */
  }
};
deviceTheme.onchange = (event) => {
  if (!preferredTheme) applyTheme(event.matches);
};

const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll('"', "&quot;");
const colors = [
  "#875beb",
  "#f16b94",
  "#159e99",
  "#f19840",
  "#5685ee",
  "#db589f",
  "#538d68",
  "#ce6155",
];
const line = (n, y) =>
  Array.from({ length: n }, (_, i) => [
    n === 1 ? 50 : 9 + (i * 82) / (n - 1),
    y,
  ]);
function sample() {
  const layouts = [
    [
      [12, 13],
      [88, 13],
      [23, 36],
      [77, 36],
      [34, 59],
      [66, 59],
      [45, 82],
      [55, 82],
    ],
    [...line(4, 26), ...line(4, 74)],
    Array.from({ length: 8 }, (_, i) => [
      50 + 32 * Math.cos((i * Math.PI) / 4),
      50 + 41 * Math.sin((i * Math.PI) / 4),
    ]),
    line(8, 50),
    [
      [50, 6],
      [33, 28],
      [67, 28],
      [16, 50],
      [84, 50],
      [33, 72],
      [67, 72],
      [50, 94],
    ],
    [
      [45, 14],
      [55, 14],
      [34, 37],
      [66, 37],
      [23, 60],
      [77, 60],
      [12, 83],
      [88, 83],
    ],
  ];
  return {
    title: "Midnight Motion",
    dancers: ["Mia", "Leo", "Zoe", "Finn", "Ava", "Noah", "Ella", "Kai"].map(
      (name, i) => ({ name, color: colors[Math.floor(i / 2)] }),
    ),
    forms: [
      "Opening V",
      "Two Rows",
      "Circle",
      "Straight Line",
      "Diamond",
      "Final Pose",
    ].map((name, i) => ({
      name,
      points: layouts[i],
      duration: 8,
      travel: i === 5 ? 0 : 3,
      note: [
        "Face the audience. Hold for the first four counts.",
        "Front row turns, back row waits.",
        "Turn inward together.",
        "Step forward on one.",
        "Reach toward the center.",
        "Hold until the music ends.",
      ][i],
    })),
  };
}
const key = "tanzraum-v1";
let data = sample();
try {
  const legacy = localStorage.getItem(key);
  if (legacy) data = validateRoutine(JSON.parse(legacy));
} catch {}
let index = 0,
  time = 0,
  playing = false,
  loop = false,
  speed = 1,
  last = 0,
  frame,
  drag,
  scrub = false;
const audio = new Audio(),
  past = [],
  future = [];
const start = (i) => data.forms.slice(0, i).reduce((a, f) => a + f.duration, 0);
const lengthSec = () => start(data.forms.length);
// WebM recordings can omit duration metadata until the audio is decoded.
let decodedDuration = 0;
const trackDuration = () =>
  Number.isFinite(audio.duration) ? audio.duration : decodedDuration;
const end = () => Math.max(lengthSec(), trackDuration());
const current = () => data.forms[index];
const clock = (t) =>
  [Math.floor(t / 60), Math.floor(t % 60)]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
let active,
  track = null,
  pending = Promise.resolve(),
  saveFailed = false;
function statusLabel(message, failed = false) {
  $("saved").textContent = message;
  $("saved").classList.toggle("failed", failed);
  if (message === "Saved locally")
    $("saved").innerHTML = icon("check") + message;
}
function save() {
  const target = active;
  const snapshot = { data: structuredCopy(data), track };
  statusLabel("Saving…");
  pending = pending.then(async () => {
    try {
      if (!target) throw Error("Local storage unavailable");
      target.revision = await library.save(
        target.id,
        target.revision,
        snapshot,
        target.track !== snapshot.track,
      );
      target.track = snapshot.track;
      saveFailed = false;
      statusLabel("Saved locally");
    } catch (error) {
      if (!saveFailed)
        alert(
          (error.name === "Error"
            ? error.message
            : "Local save failed. Check device storage.") +
            " Export a backup before leaving.",
        );
      saveFailed = true;
      statusLabel("Export to save", true);
    }
  });
}
function snapshot() {
  return JSON.stringify({ data, index });
}
function remember() {
  past.push(snapshot());
  if (past.length > 80) past.shift();
  future.length = 0;
}
function restore(from, to) {
  if (!from.length) return;
  pause();
  to.push(snapshot());
  const state = JSON.parse(from.pop());
  data = state.data;
  index = state.index;
  render();
}
$("undo").onclick = () => restore(past, future);
$("redo").onclick = () => restore(future, past);
function render(persist = true) {
  pause();
  $("project").firstChild.textContent = data.title;
  $("count").textContent = data.forms.length;
  $("cast").lastChild.textContent = data.dancers.length + " Dancers";
  $("list").innerHTML = data.forms
    .map(
      (f, i) =>
        `<button class="card" data-index="${i}"><svg viewBox="0 0 100 65">${f.points.map(([x, y], j) => `<circle cx="${5 + x * 0.9}" cy="${6 + y * 0.53}" r="3.9" fill="${data.dancers[j].color}"/>`).join("")}</svg><span><b>${esc(f.name)}</b><em>${clock(start(i))} · ${f.duration}s</em></span></button>`,
    )
    .join("");
  $("people").innerHTML = data.dancers
    .map(
      (d, i) =>
        `<button class="person" data-index="${i}" style="background-color:${d.color}">${esc(d.name[0])}<span>${esc(d.name)}</span></button>`,
    )
    .join("");
  timeline();
  select(index);
  $("undo").disabled = !past.length;
  $("redo").disabled = !future.length;
  if (persist) save();
  else statusLabel("Saved locally");
}
function timeline() {
  const palette = [
    ["#e3dbff", "#5530b3"],
    ["#c9efeb", "#166c68"],
    ["#ffe1c1", "#945015"],
    ["#fcd7e7", "#a53d71"],
    ["#dae6ff", "#365ca8"],
    ["#ded9fa", "#61469f"],
  ];
  $("blocks").innerHTML = data.forms
    .map((f, i) => {
      const [bg, fg] = palette[i % 6];
      return `<div style="width:${(100 * f.duration) / end()}%;--block-bg:${bg};--block-text:${fg}">${String(i + 1).padStart(2, "0")} &nbsp; ${esc(f.name)}</div>`;
    })
    .join("");
  const step =
    [1, 2, 4, 5, 8, 10, 15, 20, 30, 60, 120, 300, 600].find(
      (s) => end() / s <= 12,
    ) || Math.ceil(end() / 10);
  $("ticks").innerHTML = Array.from(
    { length: Math.ceil(end() / step) },
    (_, i) =>
      `<span style="left:${(100 * i * step) / end()}%">${clock(i * step)}</span>`,
  ).join("");
  $("total").textContent = clock(end());
  drawWave();
}
function highlight() {
  $("edit").firstChild.textContent = current().name;
  $("notes").lastChild.textContent = current().note || "Add a rehearsal note";
  Array.from($("list").children).forEach((/** @type {HTMLElement} */ el, i) => {
    el.classList.toggle("selected", i === index);
    $("blocks").children[i].classList.toggle("current", i === index);
    if (i === index) el.scrollIntoView({ block: "nearest", inline: "nearest" });
  });
  const next = data.forms[index + 1];
  $("routes").innerHTML =
    next && $("paths").classList.contains("active")
      ? current()
          .points.map(
            ([x, y], i) =>
              `<line x1="${x}" y1="${y}" x2="${next.points[i][0]}" y2="${next.points[i][1]}" stroke="${data.dancers[i].color}" stroke-width="2" stroke-dasharray="6 4" vector-effect="non-scaling-stroke"/><circle cx="${next.points[i][0]}" cy="${next.points[i][1]}" r=".7" fill="${data.dancers[i].color}"/>`,
          )
          .join("")
      : "";
}
function paint() {
  const f = current(),
    next = data.forms[index + 1];
  const progress =
    next && f.travel
      ? clamp((time - start(index) - f.duration + f.travel) / f.travel, 0, 1)
      : 0;
  f.points.forEach(([x, y], i) => {
    const style = $("people").children[i].style;
    style.left = x + ((next?.points[i][0] ?? x) - x) * progress + "%";
    style.top = y + ((next?.points[i][1] ?? y) - y) * progress + "%";
  });
  $("needle").style.left = (100 * time) / end() + "%";
  $("now").textContent = clock(time);
}
function seek(t, force = false) {
  time = clamp(t, 0, end());
  let i = 0;
  while (i < data.forms.length - 1 && time >= start(i + 1) - 1e-8) i++;
  if (i !== index || force) {
    index = i;
    highlight();
  }
  paint();
}
function select(i) {
  pause();
  seek(start(clamp(i, 0, data.forms.length - 1)), true);
}
$("list").onclick = (e) => {
  const card = e.target.closest(".card");
  if (card) select(+card.dataset.index);
};
$("grid").onclick = () => {
  $("stage").classList.toggle("plain");
  $("grid").classList.toggle("active");
};
$("paths").onclick = () => {
  $("paths").classList.toggle("active");
  highlight();
};
$("focusMode").onclick = () =>
  ($("focusMode").innerHTML = icon(
    document.body.classList.toggle("expanded") ? "minimize" : "maximize",
  ));
$("people").onpointerdown = (e) => {
  const el = e.target.closest(".person");
  if (!el || drag || e.button !== 0) return;
  pause();
  el.setPointerCapture(e.pointerId);
  drag = {
    id: e.pointerId,
    x: e.clientX,
    y: e.clientY,
    i: +el.dataset.index,
    changed: false,
  };
};
$("people").onpointermove = (e) => {
  if (!drag || drag.id !== e.pointerId) return;
  if (!drag.changed) {
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
    remember();
    drag.changed = true;
    seek(start(index));
  }
  const r = $("floor").getBoundingClientRect();
  current().points[drag.i] = [
    clamp(((e.clientX - r.left) * 100) / r.width, 0, 100),
    clamp(((e.clientY - r.top) * 100) / r.height, 0, 100),
  ];
  paint();
};
$("people").onpointercancel = $("people").onpointerup = (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const d = drag;
  drag = null;
  if (d.changed) render();
  else if (e.type === "pointerup") editDancer(d.i);
};
$("people").onclick = (e) => {
  if (e.detail === 0) editDancer(+e.target.closest("button").dataset.index);
};
function pause() {
  playing = false;
  cancelAnimationFrame(frame);
  audio.pause();
  $("play").innerHTML = icon("play");
  $("play").title = "Play";
}
function play() {
  if (playing) return pause();
  if (time >= end() || (loop && time >= start(index + 1)))
    seek(loop ? start(index) : 0);
  playing = true;
  last = performance.now();
  if (audio.src && time < audio.duration) {
    audio.currentTime = time;
    audio.playbackRate = speed;
    audio.play().catch((e) => {
      if (e.name !== "AbortError") {
        pause();
        alert("Unable to play this track. Try an MP3 file.");
      }
    });
  }
  $("play").innerHTML = icon("pause");
  $("play").title = "Pause";
  frame = requestAnimationFrame(tick);
}
function tick(now) {
  const t =
    audio.src && !audio.ended && !audio.paused
      ? audio.currentTime
      : time + ((now - last) * speed) / 1000;
  last = now;
  if (loop && t >= start(index + 1)) {
    select(index);
    play();
    return;
  }
  seek(t);
  if (time >= end()) pause();
  else frame = requestAnimationFrame(tick);
}
$("play").onclick = play;
$("loop").onclick = () => (loop = $("loop").classList.toggle("active"));
$("speed").onclick = () => {
  const speeds = [1, 1.25, 1.5, 0.5, 0.75];
  speed = speeds[(speeds.indexOf(speed) + 1) % speeds.length];
  audio.playbackRate = speed;
  $("speed").textContent = speed + "×";
};
$("prev").onclick = () => select(index - 1);
$("next").onclick = () => select(index + 1);
function scrubTo(e) {
  const r = $("timeline").getBoundingClientRect();
  seek(((e.clientX - r.left) / r.width) * end());
}
$("timeline").onpointerdown = (e) => {
  pause();
  scrub = true;
  $("timeline").setPointerCapture(e.pointerId);
  scrubTo(e);
};
$("timeline").onpointermove = (e) => {
  if (scrub) scrubTo(e);
};
$("timeline").onlostpointercapture = () => (scrub = false);
document.onkeydown = (e) => {
  if (
    document.body.inert ||
    $("modal").open ||
    e.target instanceof HTMLInputElement
  )
    return;
  if (e.code === "Space") {
    e.preventDefault();
    play();
  }
  if (e.key === "ArrowRight") select(index + 1);
  if (e.key === "ArrowLeft") select(index - 1);
  if ((e.metaKey || e.ctrlKey) && e.key === "z") {
    e.preventDefault();
    $(e.shiftKey ? "redo" : "undo").click();
  }
};
function dialog(title, html, done, label = "Done") {
  pause();
  $("heading").textContent = title;
  $("fields").innerHTML = html;
  $("fields").onclick = null;
  $("submit").disabled = false;
  $("submit").textContent = label;
  $("modal").showModal();
  $("form").onsubmit = (e) => {
    e.preventDefault();
    if (done() !== false) $("modal").close();
  };
}
$("close").onclick = () => $("modal").close();
const nameField = (value, label = "Name") =>
  `<label>${label}<input required maxlength="45" id="nameField" value="${esc(value)}" pattern=".*\\S.*"></label>`;
const action = (id, label, symbol, cls = "") =>
  `<button type="button" class="${cls}" id="${id}">${icon(symbol)}${label}</button>`;
function formation(add = false) {
  const f = current();
  dialog(
    add ? "Add formation" : "Edit formation",
    nameField(add ? "Formation " + (data.forms.length + 1) : f.name) +
      `<div class="row"><label>Total seconds<input type="number" id="duration" value="${f.duration}" min=".1" max="3600" step=".1" required></label>
 <label>Travel seconds<input type="number" id="travel" value="${f.travel}" min="0" step=".1" required></label></div>
 <small>Travel to the next formation takes place at the end of this time. The last formation stays in place.</small>
 <label>Rehearsal note<textarea id="cue" rows="3">${add ? "" : esc(f.note)}</textarea></label>` +
      (add
        ? ""
        : '<div class="row">' +
          action("earlier", "Earlier", "arrow-up") +
          action("later", "Later", "arrow-down") +
          "</div>" +
          action("remove", "Delete formation", "trash-2", "danger")),
    () => {
      const duration = +$("duration").value,
        travel = +$("travel").value;
      if (travel > duration) {
        alert("Travel cannot exceed the total time.");
        return false;
      }
      remember();
      const updated = {
        name: $("nameField").value.trim(),
        duration,
        travel,
        note: $("cue").value,
        points: structuredCopy(f.points),
      };
      if (add) data.forms.splice(++index, 0, updated);
      else data.forms[index] = updated;
      render();
    },
    add ? "Add after current" : "Save changes",
  );
  if (add) return;
  const move = (delta) => {
    remember();
    data.forms.splice(index, 1);
    index += delta;
    data.forms.splice(index, 0, f);
    $("modal").close();
    render();
  };
  $("earlier").disabled = !index;
  $("earlier").onclick = () => move(-1);
  $("later").disabled = index === data.forms.length - 1;
  $("later").onclick = () => move(1);
  $("remove").disabled = data.forms.length === 1;
  $("remove").onclick = () => {
    remember();
    data.forms.splice(index, 1);
    index = Math.min(index, data.forms.length - 1);
    $("modal").close();
    render();
  };
}
const structuredCopy = (value) => JSON.parse(JSON.stringify(value));
$("add").onclick = () => formation(true);
$("duplicate").onclick = () => {
  remember();
  const copy = structuredCopy(current());
  copy.name += " copy";
  data.forms.splice(++index, 0, copy);
  render();
};
$("notes").onclick = $("edit").onclick = () => formation();
function editDancer(i) {
  const dancer = data.dancers[i];
  dialog(
    dancer ? "Edit dancer" : "Add dancer",
    nameField(dancer?.name || "") +
      `<label>Marker color<input id="color" type="color" value="${dancer?.color || colors[i % colors.length]}"></label>` +
      (dancer
        ? action("remove", "Remove from routine", "trash-2", "danger")
        : ""),
    () => {
      remember();
      data.dancers[i] = {
        name: $("nameField").value.trim(),
        color: $("color").value,
      };
      if (!dancer)
        data.forms.forEach((f) =>
          f.points.push([5 + (i % 8) * 12, 95 - (Math.floor(i / 8) % 5) * 19]),
        );
      render();
    },
  );
  if (dancer) {
    $("remove").disabled = data.dancers.length === 1;
    $("remove").onclick = () => {
      remember();
      data.dancers.splice(i, 1);
      data.forms.forEach((f) => f.points.splice(i, 1));
      $("modal").close();
      render();
    };
  }
}
$("cast").onclick = () => {
  dialog(
    "Dancers",
    action("newDancer", "Add dancer", "plus") +
      data.dancers
        .map((d, i) => action("d" + i, esc(d.name), "pencil"))
        .join(""),
    () => {},
  );
  data.dancers.forEach((d, i) => ($("d" + i).onclick = () => editDancer(i)));
  $("newDancer").onclick = () => editDancer(data.dancers.length);
};
function activate(row) {
  pause();
  index = 0;
  past.length = future.length = 0;
  active = row;
  data = row.data;
  track = row.track;
  saveFailed = false;
  clearMusic();
  render(false);
  if (track) attachMusic(track);
}

async function changeProject(operation) {
  const modal = $("modal");
  modal.inert = true;
  try {
    await pending;
    if (saveFailed)
      throw Error("Export your unsaved edits before reloading the library.");
    const row = await operation();
    if (!row) return;
    modal.close();
    activate(row);
  } catch (error) {
    alert(
      error.name === "Error"
        ? error.message
        : "Could not update the library. Check available device storage.",
    );
  } finally {
    modal.inert = false;
  }
}

async function showLibrary() {
  pause();
  await pending;
  let rows;
  try {
    rows = await library.list();
  } catch {
    rows = [];
  }
  const cards = rows
    .map(
      ({ id, data: p, music, updated }) => `
 <div class="projectRow ${id === active?.id ? "chosen" : ""}">
 <button type="button" class="openProject" data-open="${id}">
 <svg viewBox="0 0 100 65" width="60" height="46">${p.forms[0].points.map(([x, y], j) => `<circle cx="${5 + x * 0.9}" cy="${6 + y * 0.53}" r="4" fill="${p.dancers[j].color}"/>`).join("")}</svg>
 <span><b>${esc(p.title)}</b><em>${p.dancers.length} dancers · ${p.forms.length} formations</em><em>${new Date(updated).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}${music ? " · Music" : ""}</em></span>
 </button>
 <button type="button" data-copy="${id}" title="Duplicate ${esc(p.title)}">${icon("copy")}</button>
 <button type="button" data-delete="${id}" title="Delete ${esc(p.title)}" ${rows.length === 1 ? "disabled" : ""}>${icon("trash-2")}</button>
 </div>`,
    )
    .join("");
  dialog(
    "My projects",
    '<div class="row">' +
      action("newProject", "New project", "plus", "primary") +
      action("load", "Import file", "upload") +
      "</div>" +
      (saveFailed
        ? '<small class="danger">Unsaved changes. Close this window and export a backup.</small>'
        : "") +
      '<div class="projects">' +
      cards +
      "</div>" +
      action("rename", "Rename current project", "pencil") +
      action("reset", "Add sample project", "rotate-ccw"),
    () => {},
  );
  $("fields").onclick = (e) => {
    const button = e.target.closest("button");
    if (!button) return;
    const { open, copy, delete: remove } = button.dataset;
    if (open) changeProject(() => library.open(+open));
    if (copy) changeProject(() => library.duplicate(+copy));
    if (remove) {
      const row = rows.find((p) => p.id === +remove);
      if (
        confirm(
          "Permanently delete “" + row.data.title + "” and its local music?",
        )
      )
        changeProject(() => library.remove(row.id, active.id));
    }
  };
  $("rename").onclick = () =>
    dialog(
      "Rename project",
      nameField(data.title, "Project title"),
      () => {
        remember();
        data.title = $("nameField").value.trim();
        render();
      },
      "Save",
    );
  $("reset").onclick = () =>
    changeProject(() => library.create({ data: sample() }));
  $("load").onclick = () => $("projectFile").click();
  $("newProject").onclick = () =>
    dialog(
      "New project",
      nameField("Untitled", "Project title") +
        '<label>Dancers<input id="size" type="number" required min="1" max="60" value="8"></label>',
      () => {
        const n = +$("size").value,
          points = [];
        for (let i = 0; i < n; i += 8)
          points.push(
            ...line(
              Math.min(8, n - i),
              50 +
                (i / 8 - (Math.ceil(n / 8) - 1) / 2) *
                  Math.min(25, 92 / Math.ceil(n / 8)),
            ),
          );
        const routine = {
          title: $("nameField").value.trim(),
          dancers: points.map((_, i) => ({
            name: String(i + 1),
            color: colors[i % 8],
          })),
          forms: [
            { name: "Opening", duration: 8, travel: 3, note: "", points },
          ],
        };
        changeProject(() => library.create({ data: routine }));
        return false;
      },
      "Create project",
    );
}
$("project").onclick = showLibrary;

$("projectFile").onchange = (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  changeProject(async () => {
    let project;
    try {
      project = await projectFiles.open(file);
    } catch {
      throw Error(
        "Choose a valid .tanzraum project or an earlier Tanzraum JSON export.",
      );
    }
    return library.create(project);
  });
};

function download(file) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}
$("export").onclick = () => {
  dialog(
    "Export project",
    "<strong>" +
      esc(data.title) +
      ".tanzraum</strong>" +
      (track
        ? '<label class="include"><input type="checkbox" id="include"> Include original file · ' +
          esc(track.name) +
          "</label>"
        : "") +
      '<small id="exportStatus"></small>' +
      action("shareFile", "Share file", "upload"),
    () => {
      if (!prepared) return false;
      download(prepared);
    },
    "Download",
  );
  let prepared;
  let request = 0;
  const share = $("shareFile");
  async function prepare() {
    const token = ++request;
    prepared = null;
    share.hidden = true;
    $("submit").disabled = true;
    const status = $("exportStatus");
    const include = $("include")?.checked;
    status.textContent = "Preparing file…";
    try {
      const file = await projectFiles.save({
        data,
        track: include ? track : null,
      });
      if (request !== token || status !== $("exportStatus")) return;
      prepared = file;
      $("submit").disabled = false;
      status.textContent =
        (include
          ? "Includes the entire original media file. Share only if you have permission."
          : "Choreography only. Music is excluded.") +
        " · " +
        Math.ceil(file.size / 1024).toLocaleString() +
        " KB";
      share.hidden = !navigator.canShare?.({ files: [file] });
    } catch {
      status.textContent =
        "Could not prepare this file. Try exporting without music.";
    }
  }
  share.onclick = async () => {
    try {
      await navigator.share({ files: [prepared] });
      $("modal").close();
    } catch (error) {
      if (error.name !== "AbortError")
        alert("Sharing unavailable. Download the file instead.");
    }
  };
  if (track) $("include").onchange = prepare;
  prepare();
};
let peaks = [],
  generation = 0;
function clearMusic() {
  pause();
  generation++;
  decodedDuration = 0;
  audio.ondurationchange = null;
  peaks = [];
  if (audio.src) URL.revokeObjectURL(audio.src);
  audio.removeAttribute("src");
  audio.load();
  $("music").lastChild.textContent = "Import music";
  timeline();
}
$("music").onclick = () => {
  pause();
  if (!track) return $("audioFile").click();
  dialog(
    "Music",
    action("changeTrack", "Replace track", "music-2") +
      action("remove", "Remove track", "trash-2") +
      "<small>Music is saved locally with this project. Include it in an export to transfer it to another device.</small>",
    () => {},
  );
  $("changeTrack").onclick = () => {
    $("modal").close();
    $("audioFile").click();
  };
  $("remove").onclick = () => {
    $("modal").close();
    clearMusic();
    track = null;
    save();
    select(0);
  };
};
function drawWave() {
  const canvas = $("wave");
  canvas.hidden = !peaks.length;
  if (!peaks.length) return;
  canvas.width = 1600;
  canvas.height = 72;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#9380ea";
  const w = (1600 * trackDuration()) / end() / peaks.length;
  peaks.forEach((p, i) =>
    ctx.fillRect(i * w, 36 - p * 35, w * 0.75, 2 + p * 70),
  );
}
$("audioFile").onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  const previous = track;
  track = file;
  attachMusic(file, previous);
  save();
};
async function attachMusic(file, previous = undefined) {
  clearMusic();
  select(0);
  const id = generation;
  audio.ondurationchange = () => {
    if (id === generation) timeline();
  };
  audio.onerror = () => {
    if (audio.src && id === generation) {
      clearMusic();
      if (previous !== undefined) {
        track = previous;
        if (previous) attachMusic(previous);
        save();
      } else {
        $("music").lastChild.textContent = file.name + " (unavailable)";
      }
      alert("Cannot play this track on this device. Try another format.");
    }
  };
  // File pickers sometimes report WebM as generic binary data.
  const source =
    /\.webm$/i.test(file.name) && !/^(audio|video)\/webm/i.test(file.type)
      ? file.slice(0, file.size, "audio/webm")
      : file;
  audio.src = URL.createObjectURL(source);
  $("music").lastChild.textContent = file.name;
  try {
    const buffer = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(
      await source.arrayBuffer(),
    );
    if (id !== generation) return;
    decodedDuration = buffer.duration;
    const samples = buffer.getChannelData(0);
    peaks = Array.from({ length: 600 }, (_, i) => {
      let peak = 0;
      for (
        let j = Math.floor((i * samples.length) / 600);
        j < ((i + 1) * samples.length) / 600;
        j += 4
      )
        peak = Math.max(peak, Math.abs(samples[j]));
      return peak;
    });
    timeline();
  } catch {
    /* Playback can still work without waveform decoding. */
  }
}

async function initialize() {
  document.body.inert = true;
  try {
    const row = await library.initialize(validateRoutine(data));
    activate(row);
  } catch {
    render(false);
    saveFailed = true;
    statusLabel("Export to save", true);
    alert("Local storage unavailable. Export your work before leaving.");
  } finally {
    document.body.inert = false;
  }
}
initialize();

if ("serviceWorker" in navigator && location.protocol !== "file:") {
  navigator.serviceWorker
    .register("./sw.js")
    .catch((error) => console.warn("Offline launch unavailable", error));
}
