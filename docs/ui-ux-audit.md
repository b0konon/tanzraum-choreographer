# Tanzraum UI/UX audit

Three independent reviews of the German and English release at `c72755f` covered the first project, music, stage editing, timing, rehearsal, export and recovery. GPT, Claude and Neon tested Chromium with isolated storage across desktop, tablet and phone sizes. These were simulated screen sizes. Physical touch, Safari and screen-reader use still need checking.

The order below reflects the risk to a rehearsal or saved work. The proposed changes are recommendations. The export fix is live. The core actions in section 2 and German export checkboxes in section 3 are implemented locally.

## 1. Protect exports

GPT and Claude reproduced a blank editor in Chromium 161 when leaving Export with a track attached or leaving Video without music. Neon completed its export and import checks without a crash. Claude also reproduced the failure during save-conflict recovery. Reloading brought back the last saved state and lost the in-memory edit. The downloaded backup may still contain that edit.

The fix in `src/VideoFields.tsx` prevents React from treating the return value of `scrollIntoView()` as cleanup. The regression test failed before the fix and passed afterward. All 642 tests passed. Chromium 161 checks at 1440×900 in English and 375×667 in German covered closing, switching formats and downloading. Both project archives contained the original audio bytes. Deployed as `45a76ea`. All 23 live files matched the tested build.

## 2. Make core actions reliable

| Finding | Reported by | Acceptance check |
| --- | --- | --- |
| Space plays music when a button has focus | All three | Space opens Export and toggles Mirror in rehearsal. From the stage background it still controls playback. |
| Redo fails when Shift produces an uppercase Z | Neon | Duplicate, undo and redo with Ctrl/Cmd+Shift+Z. Verify the formation count returns to seven. |
| Arrow keys change formation when a dancer has focus | Neon | Provide keyboard positioning for individuals and selections. Respect locks and stage bounds, announce coordinates and support Undo. |
| Dancers and Import music lose accessible names | All three | At 390×844 and 768×1024, verify names in the accessibility tree in both languages, including the loaded track name. |
| Dialogs lose focus on close | Claude, Neon | Open each shared dialog by keyboard. Close or cancel and return focus to the opener or a visible equivalent. |
| Dragging midway through a transition silently edits its starting formation | Claude | Pause the sample at 00:06 and drag Mia. Offer the start, destination or path before changing anything. Cancel should preserve the playhead and positions. |

## 3. Fix German layouts and recovery instructions

- **Tablet** — GPT and Neon measured 32 px of overflow below the stage at 768×1024. Keep notes and warnings reachable and give path status a separate row when needed.
- **Phone** — Neon saw the path dancer picker shrink to about 6 px at 360×740. Keep the chosen name visible while switching dancers and adjusting paths.
- **Export** — All three flagged English music controls. Use the existing German strings so the checkbox matches the recovery banner. Verify both project and video choices with audio attached.
- **Formatting** — Neon found mixed decimal separators and mismatched quotes. Use the selected locale for displayed measurements and durations while preserving file formats and input compatibility. German dialogs now show decimal commas in running text. Number fields keep the format the browser gives them.

## 4. Improve the first rehearsal

All three reviewers saw 26 warnings in the editable sample and found counts and cues difficult to locate on smaller screens. The predicted confusion needs validation with a first-time choreographer.

Item 1 is implemented locally as phase 3. A first visit starts with a welcome (new choreography, example or received file). The first own project gets a dismissible checklist, and the new example has no warnings. Phase 4 regrouped the toolbars: item 2 is done with the **Song marks**, **View** and **Stage** menus, and item 3 with the phone menus, apart from testing larger dancer hit areas. Items 4 and 5 are implemented locally with the redesigned dialogs:

- **Item 4** — **Dancers** lists the roster first, with each marker color, and the saved crews below it. Initials choose black or white by contrast, also in **Enter names** and the cast preview. The main action of a dialog sits in a bar that doesn't scroll. In simulated Chromium and WebKit it stayed in view at 1280×720 and eleven other sizes. The dialog texts measured there reach at least 4.5:1 in both themes. Names on the stage and in props weren't part of that measurement.
- **Item 5** — With music switched on, **Export → Video** shows both lengths and says what will be missing. Checked in Chromium with a 30-second track and an 8-second routine: the video was 8.0 seconds long and had sound.

The end of the checklist has a single pointer to sections, cues and counts, and **Check routine** explains each kind of warning. Whether the path works for someone without a technical background still needs the test with the dance group below.

1. Label the sample, remove unexplained collisions and expose New project and Import. Offer a dismissible path through music, cast, opening positions, next formation and rehearsal.
2. Put sections, cues and counts together under a visible timeline control. Distinguish grid snapping from playhead snapping. Make background settings and versions easier to find.
3. Keep Duplicate, Split and Copy range available in one compact phone menu. Preserve stage orientation in landscape and test larger dancer hit areas with dense formations.
4. Put the roster before saved crew management. Show marker colors and keep primary dialog actions reachable at 1280×720. Improve contrast for initials, timestamps and stage labels.
5. Show the difference between track length and video duration before recording. Verify with a 30-second track and an 8-second routine.

## Validation with the dance group

Ask a first-time user to start a project, import a track, arrange two formations, add an eight-count, correct a crossing, rehearse a loop and share a backup with music. Observe where they pause or ask for help. Reopen the backup on another device and check the cast, cues and audio.
