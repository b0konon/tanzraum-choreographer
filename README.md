# Tanzraum

Use Node.js 22.16 or newer in the 22.x series. Install dependencies with `npm ci`, then run `npm run dev` and open the URL Vite prints. The development server uses port 8173 to retain access to existing local projects. Use the same hostname as before.

```sh
npm test
npm run build
npm run preview
```

The production preview runs at http://127.0.0.1:4173/tanzraum-choreographer/. It has a separate local library from development because it uses a different port.

## Language / Sprache

Tap the project title at the top left and choose **Deutsch** or **English** under **Language**. In full screen, open **⋯ → Projects** instead. Tanzraum starts in German when the browser language is German and otherwise in English. Your selection stays in this browser when local storage is available. The language changes immediately, including labels in newly generated exports. Names, notes and instructions already in a project keep their original wording.

Tippe oben links auf den Projekttitel und wähle unter **Sprache** die gewünschte Sprache. Im Vollbild öffnest du stattdessen **⋯ → Projekte**. Tanzraum merkt sich deine Wahl in diesem Browser, sofern lokales Speichern erlaubt ist. Die Sprache gilt auch für neue Ausdrucke und Videos. Bereits gespeicherte Namen, Notizen und Anweisungen bleiben unverändert.

## First steps

The very first time Tanzraum opens, it offers three ways to begin: start a new choreography, look at the example, or open a file, either a `.tanzraum` project or a [PDF from ArrangeUs](#from-arrangeus). The welcome doesn't come back once you choose or close it. If you already have projects, you never see it.

The first project you create gets a short checklist, above the stage or in the column beside it: music, names, opening positions, next formation and rehearsal. Tap a step to go to the right place. Steps tick themselves off as you work, in any order, and Undo unticks them. The arrow shows or hides the list of steps, and the X closes the checklist. Reopen it for any project with **Projects → Show getting started**. Progress is kept in this browser, not in the project file. With a phone held sideways or in full screen, the checklist waits until there is room again.

The example, “Example: First Light”, is a 40 second routine for six dancers without music. It uses curved paths, individual timing, sections, counts and step cues, and it has no warnings. Its texts use the language chosen when it was added. **Projects → Add sample project** adds a new copy. An older sample you already have stays as it is.

**Dancers → Enter names** shows all names in one form, which is quicker than editing dancers one by one.

## Using an iPad

For offline use, host the contents of the built `dist` directory over HTTPS, for example on GitHub Pages. Open the site in Safari, use Share → Add to Home Screen, then open Tanzraum from its icon while still online. After the first successful cache installation, it can open offline. Test by closing and reopening in airplane mode before rehearsal. Keep using the same installed app for your projects.

### Updates

Tanzraum looks for a new version when it starts and when you return to it. Once one is downloaded, **A new version is ready** appears at the top. **Update** saves your work and reloads. It won't reload while an export is running or if your changes can't be saved. The X hides the notice until the next version, and **Update** stays available under **Projects**.

The same dialog shows which version is running, for example “App version a0ee8cf · Dec 25, 2026”. Select the text to copy it. If Tanzraum is open in several tabs, update each of them. Tabs you haven't updated keep saving, but some exports may not work there until you do.

For a quick online test on a trusted private Wi-Fi network, run `npm run preview -- --host YOUR_LAN_IP` on the computer, replacing YOUR_LAN_IP with the computer's private Wi-Fi address. Open http://YOUR_LAN_IP:4173/tanzraum-choreographer/ in Safari. The server exposes this folder to the network. Stop it with Ctrl+C after the demo. Plain HTTP over the LAN does not enable offline installation or system sharing.

## Rehearsal walkthrough

1. Play the silent example. Drag along the ruler to preview a transition, or pinch the timeline to zoom in. Tap **Loop**, then **Formation**, to repeat the selected formation.
2. Drag a dancer to reposition them. Tap one to edit their name or color for the entire routine.
3. Drag the two handles in the selected formation’s block to change timing: the first sets when travel starts, the second when the formation ends. Tap the formation’s name or its pencil to type exact times or add a note. An 8 second block with 3 seconds of travel holds for 5 seconds and moves for 3. Changing the duration shifts all later formations.
4. Use + at the end of the timeline to copy positions into a new formation. Tap **Paths** to curve the paths to the next formation and choose when each dancer moves.
5. Tap **Import music** (the note on phones) and choose a file: MP3, M4A, AAC, WAV, AIFF, FLAC, Ogg, Opus, WebM or a video. Only the sound of a video plays. Some formats depend on the browser. If a file can't be used, Tanzraum says why. MP3 and M4A are the safest choices.
6. Tap the project title and choose **Light** or **Dark** under **Appearance**. **Automatic** follows the device.

## Around the stage

The stage fills the middle of the screen. Everything else sits around it:

- **Top left:** the project title opens **My projects**, with the language, the appearance and versions. The numbered list beside it opens the **formation list**. On wide screens the list stays beside the stage until you close it. On smaller ones it lies over the stage until you tap somewhere else. On phones, open it with **⋯ → Formations**.
- **Tools:** **Select**, **Suggest**, **Dancers**, **Paths**, **Stage** and **View**. They are above the stage. On phones they are below it, or beside it when held sideways.
- **Top right:** **Undo**, **Redo**, **Rehearse**, **⋯** with **Rehearsal plans**, and **Export**. Phones keep **Export** in **⋯**. With little room, **Rehearse**, **Full screen** and the warnings move there too.
- **The selected formation:** its name, its note and the buttons **Duplicate**, **Split**, **Copy range** and **Delete**. They are beside the stage on wide screens and above or below it on others. While the formation list is open, the buttons are at the bottom of the list.
- **Full screen** leaves only the stage, its tools and playback. The formation’s buttons, **Projects** and **Export** are then in **⋯**.
- **Warnings:** the button beside the stage counts what [Check routine](#smart-formations-and-rehearsal-checks) found.

Dialogs open as sheets with the way out at the top left and the main action at the top right. Both stay in view while you scroll or type. **Cancel** drops what you entered. A dialog with **Done** has already saved each change.

## Rehearse mode

Tap **Rehearse** in the header to run the routine without editing it. On the smallest phones it is in the **⋯** menu. Music that is already playing carries on. **Exit** pauses, keeps the playhead where it is and returns to the editor.

The stage takes up most of the screen. Above it are the current formation, its note and a countdown to the next move. While dancers move, dotted lines lead to an open circle at each dancer's next position, unless you turn them off under **View**. Nothing in this view changes the routine, and editing shortcuts are off.

- **Play, seek and speed:** use the buttons, or tap and drag along the bar of formations. Lighter parts are travel. Seeking pauses playback, as in the editor. The arrows beside Play step through formations.
- **Last marked count:** if the routine has [marked counts](#marked-counts), the latest one at or before the playhead is shown large, with dots for its place in the eight and its note. Its time shows while paused, or when no new count has come for 3 seconds. It follows seeking and loops.
- **Step cues:** the current cue is on the coloured card, the next one on the card below it. A ring marks the dancers a cue is meant for, unless it is for everyone.
- **Repeat:** the repeat button loops the current formation. **Loops & sections** opens a row where you can set A and B at the playhead, jump to a section or bookmark, or loop a section. Add and rename sections in the editor.
- **Follow a dancer:** tap **Everyone** at the top and choose a name, or tap a dancer on stage. Tap them again or choose **Everyone** to go back.
- **View:** shows or hides the paths to the next formation, the grid, and ghosts of the previous and next formation. Paths can be off, show only while dancers move (the usual choice), or always show, so everyone sees where they go next during a hold. This device remembers the choice. It doesn't affect the editor's **View** menu.
- **Mirror:** flips the stage left to right, including facings and wings. It only changes the view.
- **Countdown:** waits 3, 5 or 10 seconds before playing. Tap the number to cancel. Seeking or leaving the app cancels it too.
- **Stay awake:** asks the device not to dim or lock while you rehearse. The button turns red with a short explanation if the browser or device doesn't allow it. Turn it off and on to try again. The browser needs a secure page for this, so it isn't available over plain HTTP on your Wi-Fi.

With a keyboard, Space activates the focused button or toggles playback when the page itself has focus. Left and right change formations. Escape cancels a countdown, closes the row, then exits. On the bar, the arrow keys move by 1 s, and Home and End jump to the ends.

On phones, **View**, **Mirror**, **Countdown** and **Stay awake** are in the **⋯** menu, which shows an icon for each one that is on or changed.

A–B marks, repeat and speed are shared with the editor. The mirror, dancer, countdown and screen choices start fresh each time.

## Playback and the footer

The panel at the bottom holds the timeline. Its top row has the time and the previous, play and next buttons. Around them:

- **Import music** picks a song. Once one is loaded, the button shows its name and opens the music dialog. On phones it is only a note.
- **Song marks** (bookmark icon) opens a menu with [sections and bookmarks](#sections-and-bookmarks), step cues and [counts](#marked-counts), and how many of each there are.
- **Loop** opens a small panel for [repeating a formation or any part of the song](#looping). The button is filled while a loop runs and shows which one: the formation's number or **A–B**.
- **Timing** holds the choices for [changing times on the timeline](#changing-times-on-the-timeline) and the zoom buttons.
- **1×** is the playback speed. Tap it to choose between 0.5× and 1.5×.

On phones, the **⋯** in this row holds **Song marks**, the timing choices and the playback speed. Menus close when you tap somewhere else or press Escape.

## Timeline

The ruler, sections, cues, counts, waveform, formations and playhead always share the same scale. In each formation’s block, the darker part with the picture is the hold and the lighter part with the arrow is the travel to the next one.

- **Move the playhead:** tap anywhere on the timeline, drag along the ruler, or grab the playhead itself. With the whole routine in view, you can drag anywhere.
- **Zoom:** pinch with two fingers. The music under your fingers stays put and the playhead doesn't move. The magnifier buttons under **Timing** zoom around the playhead, or the middle if it's out of view. The arrow at the end of the ruler fits the whole routine. The closest view shows one second.
- **Look around while zoomed in:** drag the waveform or formations, or drag with two fingers. The thin bar below shows which part of the routine you're viewing. This doesn't pause playback.
- **Mouse and trackpad:** scroll to look around. Hold Ctrl or Command while scrolling to zoom at the pointer. Trackpad pinches work in Chrome, Edge and Firefox.
- **Keyboard:** Tab to the timeline or click it. The arrow keys move by 0.1 s, or 1 s with Shift. Home and End jump to the ends. Use + and - to zoom and 0 to fit.

While playing, a zoomed view turns the page to follow the playhead. If you look elsewhere, it waits until the playhead comes into view or you press play again. Choosing a formation or a routine finding brings the playhead into view. Opening a project or changing its music fits the whole routine again. The zoom isn't saved.

Full screen hides the timeline. On a phone held sideways, the timeline sits beside the stage. It shows only the formations and their moves there. Turn the phone upright to see the waveform, sections, cues and counts.

### Looping

Tap **Loop** to open a panel above the button. It stays open while you play, seek and zoom. Tap **Loop** again to put it away. The loop carries on without it.

**Formation** repeats the selected formation. To repeat any other part of the routine, even across several formations, choose **A to B** and mark it:

1. Move the playhead to where the section starts and tap **Set A**. You can also tap it while the music plays.
2. Move on, or let it play, to where the section ends and tap **Set B**. The loop turns on right away. B has to be at least 0.1 s after A.

- The buttons show both times. Tap one again to move that end to the playhead. Moving A past B clears B.
- The timeline marks the section with A and B flags in the same scale as the music, so zoom in to check them against the waveform. A solid band means the loop is on, a dashed line means it's off. While playing, a zoomed view stays still if the whole section fits.
- **Stop loop** and **Start loop** turn repeating off and on without losing the marks. **Clear A and B** removes them.
- You can still move the playhead anywhere while paused. Press play inside the section to continue from there, or outside it to start at A.

Only one of the two loops runs at a time. The A and B marks belong to this session: they aren't saved or exported (save them as a [section](#sections-and-bookmarks) to keep them), and opening a project or changing its music clears them. A mark also goes away if an edit makes the routine shorter than that. The panel also works in full screen, where the timeline is hidden.

### Sections and bookmarks

Tap **Song marks → Sections and bookmarks** to name the parts of a song. A **bookmark** marks one moment, such as a drop. A **section** has a start and an end, such as a chorus, and you can loop it. Sections may overlap. Opening the list pauses playback.

- **Add bookmark** starts with the playhead's time.
- **Add section** takes over A and B if both are set. Otherwise it suggests the time from the playhead to the end of that formation.
- Each new entry gets a name such as “Section 1”, so you can add it right away and rename it later. Names can have up to 80 characters.
- Type times as minutes and seconds (1:23.4) or just seconds (83.4), with a point or a comma. The − and + buttons and the up and down arrow keys change them by 0.1 s. **Use playhead** fills in the current position. A section has to last at least 0.1 s, and new times have to be within the timeline. If something doesn't fit, the form says what to change.

The list is in order of time:

- Tap a name to jump there. This turns any loop off and keeps playback paused.
- Tap the repeat button beside a section to set A and B to it, turn the A–B loop on and move to its start. Press play to begin.
- Tap the pencil to change the name or times, switch between bookmark and section, or delete it. **Undo** in the list brings back what you just deleted.

Sections and bookmarks are saved with the project and included in exported files. Each change takes one undo step. They hold fixed times in the song, so changing a formation's timing doesn't move them. If the routine gets shorter or you remove its music, markers past the end stay in the list with a note. You can still rename, retime or delete them, and they work again once the timeline is long enough.

With a keyboard, Escape goes back from the form to the list, then closes it. Playback and formation shortcuts wait until the list is closed.

### Marked counts

Mark the counts your group dances to, from 1 to 8, each at an exact moment of the song. A count can have a note of up to 120 characters, such as “Second eight of the chorus”. Tanzraum doesn't detect the tempo, so counts can follow a song that speeds up, slows down or pauses.

Open **Song marks → Counts** to add a count at the playhead or edit its time. Choose **Tap along** to record a sequence during playback. Tap the button or press Space or Enter on each count. Recording turns off looping. Use **Undo tap** to correct a mistake, then save the sequence as one undoable edit. Saving stops playback.

**In Rehearse mode**, the large number is the count you marked most recently before the playhead. **Last marked count** and its time appear while paused, or 3 seconds after the last mark. It stays there until the next one you marked. If you only mark 1 and 5, you see 1 and then 5, never the counts in between. Before the first one it says **None yet**. When a loop starts again, it shows the count that applies at that point. Long notes scroll. Routines without counts look the same as before.

**In a step cue**, choose **Use a count…** under **Start** or **End** to copy the time of a marked count. Counts are listed by formation with their time and note. The cue keeps that time in seconds, so moving or deleting the count later doesn't change the cue. To follow a moved count, edit the cue and choose it again.

Counts are saved with the project and included in exported project files. They hold fixed times in the song, so changing a formation's timing doesn't move them.

[Personal PDFs](#pdfs-and-images), alone or for the whole cast, list the marked counts with their notes. [Videos](#video) show them as they pass. Overview and detailed PDFs and images don't show counts.

### Changing times on the timeline

The two handles are inside the outlined formation’s block. That's the one at the playhead until you choose another:

- Tap a formation to move the playhead and the handles there.
- Under **Timing**, tap the previous or next formation’s name to give it the handles and leave the playhead where it is. A zoomed view moves over if the formation's end is out of sight.

For example, to make a formation last until a beat inside the next one, pause on that beat, choose the previous formation under **Timing** and drag its **End** to the playhead. The handles return to the formation at the playhead as soon as the playhead moves.

- The first handle, **Travel**, sets when dancers start moving to the next formation. The formation's end stays put, so the hold and travel trade time. Drag it all the way to the end for no travel time. The last formation has no Travel handle.
- The second, **End**, sets when the formation ends. Its travel time stays the same and every later formation shifts along. A formation can't get shorter than its travel time.

Two choices under **Timing** change how the handles behave. Both start on, and neither is saved with the project. The menu stays open while you switch them, and you can drag a handle right away.

- **Later formations move along** moves every later formation along with **End**. Turn it off to keep later cues where they are, for example when they already match the music. The next formation then gets longer or shorter instead. Both formations keep their travel times, so End stops when either one has no hold left. The last formation has no neighbor, so its End always changes the routine's length.
- **Snap to playhead** catches either handle when it comes close to the playhead, so you can pause on a beat and line up a cue with that exact moment. The handle fills in and the times say **Snapped to playhead**. A cue that falls between tenths shows hundredths. Zoom in for a finer reach, or turn it off to place a handle right beside the playhead. The playhead has to be in view.

The blocks and times update as you drag, in steps of 0.1 s unless a handle snaps. With **Later formations move along** off, the times show both formations. Zoom in for finer control. To go further than the screen shows, hold the handle just past the edge of the timeline. This also makes the last formation longer when the whole routine is in view.

Each drag takes one undo step and leaves the playhead at the same time. Escape or a second finger cancels it. If the new end falls before the playhead, the handles stay with the formation you changed until you move the playhead. Dragging a handle or giving the handles to another formation pauses playback. Individual dancer timings scale with the travel time.

With a keyboard, Tab from the playhead to a handle. Choosing another formation under **Timing** takes you to its **End** handle. The arrow keys move it by 0.1 s, or 1 s with Shift. Home moves it as early as possible. The End key moves Travel to the formation's end, and with **Later formations move along** off it moves End as late as possible. Keys don't snap to the playhead.

### Delete a formation

Select the formation and tap **Delete** beside its name. In full screen, use **⋯ → Delete formation**. It's also at the bottom of the pencil dialog. With a keyboard, press Delete or Backspace on the selected formation in the timeline or the list. Deleting pauses playback.

A message names the deleted formation and offers **Undo** for about 10 seconds. After that, the usual **Undo** still restores everything in one step. Music, sections, bookmarks, cues and counts keep their times in the song. A routine needs at least one formation, so you can't delete the only one left.

**With a song loaded**, later formations keep their start times, so the choreography stays in step with the music:

- The formation before the deleted one lasts longer and fills the gap. Its dancers then move on at the moment the deleted formation's dancers would have, with the same travel time. Curved paths and individual timings of that move are reset.
- If you delete the first formation, the next one starts at 0:00 and fills the gap.
- If you delete the last formation, the routine gets shorter.

The playhead stays at the same time in the song, and the formation there is selected. After deleting the last formation, the new last one is selected at its start. A formation can last at most one hour. If filling the gap would take longer, later formations start earlier and the message says so.

**Without a song**, later formations start earlier by the length of the deleted one, and the formation that follows is selected.

### Split a formation

Position the playhead during a hold and tap **Split** beside the formation’s name. In full screen, it is in **⋯**. **Split at playhead** is also in the pencil dialog. Splitting pauses playback. If you changed the fields, confirm that you want to discard those changes or cancel and save them first.

You can split through the instant travel starts, or anywhere in the final formation, provided each part lasts at least 0.1 seconds. Tap a dimmed Split button for the reason it is unavailable.

The first part keeps the note and holds still. The second begins at the playhead with matching positions, facing, locks and wings. It inherits the outgoing paths and individual timings. Later cues stay in place. Undo reverses the split in one step.

### Copy, cut and paste a range

Reuse a whole passage, such as a chorus, elsewhere in the same project. Tap **Copy range** beside the formation’s name. In full screen, it is in **⋯**. Opening it pauses playback.

1. Tap the first formation, then the last. Everything in between is included. Tap again to start over, or use the **From** and **To** menus. The dialog shows how many formations you chose and how long they last.
2. Tap **Copy**, or **Cut** to take them out of the routine. A routine needs at least one formation, so you can't cut all of them.
3. Choose **Before** or **After** and tap a formation, or choose **Replace** and pick a range to swap out. A colored line shows where the formations will land.
4. Turn on **Mirror left and right** to flip positions, facing, wings and paths. The small pictures show the result.
5. Check how later formations move, then paste. Replacing asks for confirmation first.

The dialog stays open after pasting, so you can paste again in the same place or somewhere else. **Undo** in the dialog reverses the last cut or paste. Each one takes one undo step.

- Everything inside the range is kept: durations, notes, locks, wings, facing, curved paths and individual timing.
- Custom paths and timing reset where pasted formations meet the rest of the routine, or where a cut closes a gap, because those moves lead somewhere new. The dialog names the formations this affects.
- A formation without travel time makes dancers jump to the next one. The dialog warns you when that happens at a join. The last formation of a routine often has none, so add travel time there after pasting behind it.
- Later formations shift by the difference in length. Music, sections and bookmarks stay at their times in the song.
- The copied formations stay available until you copy something else, open another project, reload, or change the dancers. Adding, removing, renaming or recoloring a dancer clears them, including through undo. They aren't saved or exported.

With a keyboard, Shift+Enter or Shift-click extends the range from its first formation. Escape cancels a replacement, then closes the dialog.

## Editing a group

Choose **Select** (dashed square with a pointer). Tap dancers to toggle them or drag a rectangle from empty floor to select the markers inside. Tap empty floor to clear, or use **All**. Drag any unlocked selected dancer to move the group. The first marker to reach an edge stops the group on that axis.

- Two selected dancers can swap positions. With three or more, use **Cycle**.
- **Row** and **Column** align dancers at the midpoint of their vertical or horizontal range. Check for overlaps after alignment.
- With three or more dancers, **Space X** and **Space Y** distribute the group evenly between the outermost positions on that axis.
- Use **Done** or Escape to exit. On desktop, Shift-click to toggle a dancer, Shift-drag to add a rectangle, or press Ctrl/Command+A to select everyone on stage.

Choose **Transform** (curved arrow) with at least two dancers selected. The preview uses physical metres and keeps the center of the selection's bounding box in place. The two tabs work together, so you can switch between them before applying:

- **Rotate:** mirror left/right or front/back, rotate with the slider in one-degree increments, or use the quarter-turn arrows. Mirroring happens before rotation.
- **Stretch:** spread the group out or pull it together, from 25% to 300% in steps of 5%. **Width** runs across the stage and **Depth** from front to back, even after a rotation. **Both** sets them to the same size.

If a dancer would leave the stage, choose a smaller size or another angle, or cancel and reposition the group. Stretching doesn't check the space between dancers, so look at the routine warnings after pulling a group together. **Apply** commits the whole preview in one undo step.

Choose **Cycle** (three linked dots) with at least three dancers selected to pass their positions around. Numbers on the markers show the order, which is the order you tapped them. **All** and a dragged rectangle use the order of the cast. **Forward** moves everyone to the next number's spot and the last dancer to the first. **Back** goes the other way. Tap more than once to move several spots, then **Apply** to keep the result as one undo step. To change the order, cancel, then **Clear** and tap the dancers again. Locked dancers and those in a wing get no number and stay where they are.

Choose **Lock** to pin the selected dancers in this formation. Padlocks mark fixed positions. Group moves and position tools use only unlocked dancers. Select just the pinned dancers and choose **Unlock** to move them again. Duplicating a formation copies its locks.

Tab to a dancer and use the arrow keys to move 25 cm at a time, or hold Shift for 5 cm steps. With **View → Snap dancers to grid** on, arrows move to the next grid line instead. In **Select** mode, use Space to toggle dancers, then use the arrows on a selected dancer to move the group. Locked dancers and those waiting offstage stay put. Undo with Ctrl/Command+Z and redo with Ctrl/Command+Shift+Z or Ctrl+Y.

During a transition, dragging or nudging a dancer opens a choice between the two formations and **Paths and timing**. Choose where to edit, then make the move. Cancel keeps the current time and positions.

Turn on **View → Snap dancers to grid** for individual and group drags. It starts off and has nothing to do with the timeline, whose handles can snap to the playhead. The grabbed dancer snaps to the displayed grid measured from the top left. The rest of the group follows by the same amount, with stage boundaries taking priority. Hiding the grid turns snapping off. Snapping doesn't affect **Transform**, **Cycle** or the spacing tools.

Select one or more dancers and tap **Facing**. Pick one of eight arrows as seen on the floor (↓ toward the audience, ↑ toward the back), or tap **Clear** in the center to remove the direction. A small pointer marks each facing. Position locks still allow turns. Moving, swapping, cycling or transforming positions leaves each dancer’s facing unchanged. Playback keeps the current facing until the next formation starts.

Duplicating a formation copies its directions. New dancers and older projects start with no facing set. Directions are included in local saves and exported files.

Each move or toolbar action changes the current formation only and takes one undo step. Selection itself is temporary, so save dancers you often pick together as a group.

### Named groups

Keep a selection such as “Front row” or “Lift partners” and bring it back in any formation. Choose **Select**, then **Groups** (two people) beside the count.

- **Save:** select the dancers, open **Groups** and tap **Save selection as a group**. The group remembers the order you tapped them, which **Cycle** and **Ripple** use. Names can have up to 80 characters, and two groups can't share a name, even with different capitals. A dancer can be in several groups.
- **Recall:** tap a group to replace the current selection with its members. This only selects them. Nothing in the routine changes.
- **Rename or change members:** tap the pencil. To replace the members, select the new ones on the stage first, then choose **Use current selection** and **Save changes**.
- **Delete:** tap the pencil, then **Delete**. The dancers and their positions stay.

Groups belong to the project and work in all its formations. The list shows how many members are locked or in a wing in the current one. They are selected too, but position tools leave them where they are, as with any other selection.

Removing a dancer from the routine also takes them out of every group. A group left without members is removed. Undo brings both back. Each save or deletion takes one undo step, and **Undo** in the list reverses the one you just made.

Groups are included in local saves, duplicated projects and exported files. A project started from a crew begins without groups. Older projects open as before.

With a keyboard, Escape goes back from the form to the list, then closes it.

## Wings

Dancers can wait offstage in the left or right wing, separately for each formation. Left and right are as seen from the audience, matching the screen.

1. Choose **Select**, tap one or more dancers, then tap **Wings** and pick **Left wing** or **Right wing**.
2. The docks at the sides of the stage (below it on tall screens) list who waits where. They appear once any formation uses the wings. Swipe a dock to see more names.
3. Tap a waiting dancer to select them, or tap **Left** or **Right** to select everyone in that wing. Tap **Return** to bring them back to the spot they left. **Wings** also moves dancers from one wing to the other.

Dancers enter or leave during the travel time between formations, level with their saved spot. Play or scrub the timeline to check it, and use **Paths** to curve an entrance or exit or give it its own start and finish. Tap a waiting dancer while those tools are open to choose them. A dancer waiting in both formations stays hidden for the whole move, even when changing wings backstage.

Waiting dancers are left out of box selection, **All**, position tools, ghosts and thumbnails. You can still set the direction they face as they enter. Locked dancers stay where they are until you unlock them. Each send or return takes one undo step. Wings are included in local saves and exported files, and duplicating a formation copies them.

## Curved paths

Choose **Paths** to shape how each dancer travels to the next formation. Tap a dancer or pick a name from the list, then drag the round handle on their path. The bar shows the path length, travel time and average speed as you drag.

- The handle marks where the dancer will be halfway through their own move. It has limited reach near the stage edges.
- Everyone leaves and arrives together until you set individual timing. Scrub the timeline or press play to check the timing. If you pause mid-move, dragging the handle also moves the dancer, which helps when you're fixing a close pass.
- **Straighten** (a circular arrow) resets the chosen dancer's path. Each drag or reset takes one undo step. Press Escape during a drag to cancel it.
- With a keyboard, focus a handle and use the arrow keys. Add Shift for larger steps.
- **Done** returns to normal editing and keeps the paths visible. Turn off **View → Paths to next formation** to remove them, or reopen **Paths** and tap the crossed-out eye.

### S-curves

Tap **S-curve** to shape the chosen dancer's path with two handles, for example to weave between two others.

- Handle **1** pulls the first half of the path towards it and handle **2** the second half. A thin line ties each one to its end of the path. Drag them to opposite sides for an S, or to the same side for a rounder bend.
- Adding the second handle keeps the path as it was until you drag. Near a wing it can shift slightly, because handles stay on the floor.
- On a short move the handles start close together. Drag one away to reach the other.
- Tap **S-curve** again to go back to one handle. The path becomes a single bend through the same halfway point, or straight if the S was even. Undo brings the S-curve back.

### Good to know

Curves need travel time and a following formation. Position locks don't prevent curving. Snap doesn't apply to the handles. Moving a dancer keeps the curve's handles fixed on the floor, so check the path again after repositioning.

Duplicating a formation gives the copy its outgoing curves. Inserting, removing or reordering formations straightens any path whose destination changes. Curves are included in local saves, rehearsal mode and exported files. Copies of Tanzraum from before S-curves can't open a project that uses them.

## Individual timing

Give a dancer their own start and finish within the travel time to stagger a move, hold an entrance back or clear a crossing.

1. Choose **Paths**, then tap a dancer or pick a name. You can also **Select** one dancer and tap **Timing**. For an entrance, pick them in the formation where they are still waiting. For an exit, pick them in the formation they leave from.
2. Drag the left grip to set when they leave and the right grip to set when they arrive. Both are in seconds from the start of the travel time, in steps of 0.1 s. A thin line marks the playhead during travel.
3. Scrub or play to check it. The dancer holds before their start and after their arrival. The playhead stays where it is while you adjust, so you can fix a close pass in view.

**Full travel** (a circular arrow on small screens) lets the dancer use the whole travel time again. Each drag or reset takes one undo step. Escape cancels a drag. With a keyboard, focus a grip and use the arrow keys, Shift for half-second steps, or Home and End.

- The speed shown and the routine checks use the dancer's own travel time, so a shorter move is faster.
- The formation's duration and travel time stay the same. If you change the travel time, individual timings scale with it. A dancer moving from 1 s to 2 s of a 3 second move will move from 2 s to 4 s when it becomes 6 seconds.
- Timing needs travel time, a following formation and a dancer who moves. If you set the travel time to 0, timings are kept for when you add time again.
- Position locks don't prevent timing changes.

Duplicating a formation gives the copy its outgoing timings. Inserting, removing or reordering formations resets any move whose destination changes to full travel. Timings are included in local saves and exported files.

## Ripple effects

Send a group off one after another without timing each dancer by hand.

1. Choose **Select**, pick two or more dancers, then tap **Ripple**. To include an entrance, tap waiting dancers in the wing docks as well.
2. Choose who leaves first: **Left to right**, **Right to left**, **Front to back**, **Back to front** or **In the order selected**. The first four follow where dancers start the move, as seen on screen with the audience in front. The last follows the order you tapped them. A box or **All** uses cast order.
3. Set the seconds between departures with the slider or type a number. The starting value leaves everyone at least half the travel time.
4. Check each dancer's departure and arrival in the preview, then tap **Apply**. **Cancel** or Escape changes nothing.

Everyone moves for the same length of time, and the last dancer arrives as the travel time ends. A longer delay means shorter, faster moves, so check the routine warnings afterward. If the delay is too long for the group, reduce it or give the formation more travel time.

- Dancers who stay in place or wait offstage for the whole move are skipped and keep any timing they had. The dialog shows how many.
- Locked dancers who move to a new position are included. Locks only pin positions.
- A ripple replaces the individual timings of the dancers in the preview. Everyone else's timing and the formation's travel time stay the same.
- Applying takes one undo step. Fine-tune anyone afterward in **Paths**.

## Ghost positions

Open **View** to show each dancer's position in the previous formation, the next one, or both. **Ghosts of previous formation** and **Ghosts of next formation** both start off. A dot on **View** means that something in it differs from the usual, such as ghosts, snapping or a hidden grid. Previous positions have a dashed ring and a ‹ badge. Next positions have a solid ring and a › badge. If a dancer holds their position, the badge still shows beside their marker.

The names above the stage show which formations you are comparing, or **None** at the start or end of the routine. Ghosts can't be tapped or dragged. They hide during playback and return when you pause or scrub. The setting is temporary and isn't saved or exported.

## Saved crews

Save a group you work with often, then start new projects with it. A crew keeps each dancer's name and color in cast order. Positions, formations and music stay with the project.

Tap **Dancers**. The dancers of the open project come first, with their colors. Below them are the **Saved crews**:

- **Save:** type a name and tap **Save crew** or press Enter. It stores everyone in the current cast. A crew holds 1 to 60 dancers. Names can have up to 80 characters, and two crews can't share a name, even with different capitals.
- **Look inside:** tap a crew to see its dancers in order.
- **Rename:** changes only the crew's name.
- **Update from current cast:** replaces the crew's dancers with the ones in the open project. You see the new list and confirm first. The button is off while both already match.
- **Delete:** removes the crew after you confirm.

To use a crew, open **My projects → New project** and choose it under **Start with**.

A crew is a copy. Saving, updating or deleting one never changes a project, and editing a project's dancers never changes a crew. Undo doesn't cover crews. They are saved in this browser on this device and aren't included in exported files, so clearing site data removes them.

With a keyboard, Escape cancels a rename or confirmation, then closes the dialog.

## Alternative casts

When someone can't make a rehearsal or show, make a second version of the routine without rewriting the first. Tap **Dancers**, then **Create alternative cast**.

1. Check everyone who is absent. It applies to the whole routine, not just the current formation.
2. For each of them, choose what happens to their place:
   - **Leave a gap** takes the dancer out of every formation. The spot stays empty unless you [redistribute the others](#redistributing-gaps) in the review.
   - **Substitute** gives a new dancer all their positions, paths, timing, facing, locks, wings and group memberships. Type a name and pick a color, or choose someone **From a saved crew**. A substitute can't share a name with anyone else in the new cast.
3. Tap **Review** to compare both lineups, one formation at a time. **Back** returns with everything you entered.
4. Name the new project and tap **Create**. It opens right away. The original stays in **My projects**, unchanged.

The new project is a one-time copy with the same formations, notes, sections and music. You can edit it like any other. Later changes to either project don't carry over to the other, so make the alternative once the routine has settled.

Everyone keeps their positions by default, so adjust the spacing yourself in the new project or let the review do it. At least one dancer has to remain.

With a keyboard, Tab moves between dancers and Space marks one absent. Escape goes back from the review, then closes the dialog without creating anything.

### Redistributing gaps

If an absent dancer leaves an empty spot onstage, the review asks what should happen to the gaps:

- **Keep gaps** is the default. Nobody moves.
- **Redistribute the whole routine** closes up every formation with a gap where it can.
- **Redistribute selected formations** closes up only the ones you check. Checking one shows it in the comparison.

The original and the new spacing appear side by side. Below them you see who moved in that formation, and above them which formations changed and which were skipped. Lines, rows and rings are spaced out again. In other shapes only the dancers next to the gap move in a little.

These dancers never move:

- **Locked** dancers, in the formations where they are locked.
- Dancers waiting **offstage** in a wing.
- **Substitutes**, who keep the position they took over.

A formation is skipped, and its gap stays, if nobody onstage is free to move or no suitable spacing is found, for example because dancers would end up too close together.

Only positions change. Paths, timing, facing and the original project stay as they were, so people may travel further, faster or closer together than before. Check the routine warnings in the new project, along with any curved paths.

## Projects and transfers

Tap the project title for **My projects**. Create a routine, open one, duplicate one with its music, or rename the current project. **Back up this project** leads to **Export**. Deletion is permanent after confirmation. The last project cannot be deleted until another exists.

Edits and original music files autosave in IndexedDB. A previous single-project save in this browser is copied into the library on first use. Editing the same project in two tabs can cause a save conflict. If an **Unsaved changes** warning appears, choose **Save as copy** to keep your current edits and music in a separate project. The other tab’s saved project stays intact. If storage is full or unavailable, use **Export** and select **Include original file** to download a backup with music before leaving.

- **Export → Download** saves a choreography-only `.tanzraum` file by default. The file is then a backup without your music, so keep the original audio or video file as well. Switch on **Include original file** below **Tanzraum project** to carry the music too. If the source was a video, the entire file travels with the project. Only share media you have permission to distribute.
- **Export** also makes [PDFs, images](#pdfs-and-images) and [videos](#video) for people who don't use Tanzraum.
- **Share file** appears if the device supports sharing the generated file. Otherwise download it and share from Files.
- On the receiving device, tap the title → **Import file**. Choose the download, a [PDF from ArrangeUs](#from-arrangeus) or a legacy Tanzraum JSON export. Imports always create independent projects. Reattach the matching track for choreography-only files.
- There is no automatic cloud sync. Export backups before clearing site data, changing devices or moving between URLs. Browser storage can be evicted. Large archives need enough working memory for the media and ZIP file.

### From ArrangeUs

Export the project from ArrangeUs as a PDF, then choose that PDF under **Import file** or in the welcome. It becomes a new project named after the file and works offline. `.arrus` files are encrypted, so Tanzraum can't read them.

- **Imported:** the stage size with 1 square as 1 m, every formation with its name and comments, and all dancers with their names and positions. Someone missing from a formation keeps their nearest known position there.
- **Colours:** a dancer has one colour in Tanzraum, so everyone gets the one they had most often. Dancers who shared a colour in a formation become a [named group](#named-groups), such as “Chorus: Blue”.
- **Not in the PDF:** times, music and the paths between formations. Every formation lasts 8 seconds with 3 seconds of travel until you change it.

This was checked with an export from ArrangeUs on iOS. Other versions may draw their PDF differently.

### Versions

Save a named restore point before a big change, such as reworking the chorus. Tap the project title for **My projects**, then **Versions**. The list belongs to the open project.

- **Save:** type a name of up to 80 characters. The version keeps the whole routine and its original music file as they are at that moment, including your latest edits.
- **Restore as copy:** opens the version as a new project with “restored” in its title. The project you had open stays in **My projects** with all its edits. The copy starts with an empty undo history and no versions of its own.
- **Delete:** removes the version after you confirm. This can't be undone. The project and its other versions stay.

Versions are saved in this browser on this device. They aren't included in exported files or duplicated projects, and deleting a project deletes its versions too. Each one with music stores another copy of the file, so delete those you no longer need. A version is no backup against cleared site data. Export a project file for that.

If your latest edits couldn't be saved, use **Save as copy** before saving a version. To restore a version of the original project, reopen it from Projects.

### PDFs and images

Compare the **Rev** code in the footer of a choreography PDF with the code below the clock in a video. All dancers get the same code for the same routine, even in a batch. A different code means the routine changed. The codes do not indicate which copy is newer and exclude the music file and dated rehearsal plans.

Tap **Export** and choose a format. PDFs and images never include music and can't be opened as a project, so keep a `.tanzraum` file as your backup.

| Format | What you get |
| --- | --- |
| **Tanzraum project** | The editable routine, with the original music file only if you include it. |
| **PDF · Overview** | Every formation with its times, four to an A4 page. No notes, step cues or counts. |
| **PDF · Detailed** | Every formation larger, with its times and rehearsal notes. Long notes continue on another page. No step cues or counts. |
| **PDF · Personal** | A cue sheet for one dancer: formation diagrams with them highlighted, their travel, the rehearsal notes, their timed step cues and the marked counts. Choose the dancer first. |
| **Personal PDFs (ZIP)** | A ZIP with a separate personal PDF for each dancer, including step cues and counts. Starts with the whole cast, or [choose who to include](#personal-pdfs-for-the-whole-cast). |
| **PNG image** | The formation at the playhead, with its times and note. You can highlight one dancer. No step cues or counts. |
| **Video** | The routine in motion with its marked counts, silent or with your music. No step cues or rehearsal notes. Ends with the final formation. See [Video](#video). |

For each formation, a personal PDF says when the dancer leaves and arrives, enters, exits or holds. It also lists every step cue that overlaps the formation and is for the dancer, a group they belong to or everyone, with its start and end times. Cues that overlap each other are all listed. One that runs into the next formation is listed there again, marked **From previous formation**. Cues after the last formation appear with it, marked **After final formation**. Cues for other dancers and groups are left out. Below the menu, the dialog shows how many step cues the chosen dancer has. The other PDF layouts and images don't include step cues or counts.

Marked counts follow the step cues, listed under the formation they fall in with their time and note. Counts after the last formation are listed with it. They are the same for every dancer. If there is a marked count at or before a step cue's start, the cue also shows it as **Last mark**.

#### Rehearsal plan PDFs

A saved rehearsal plan prints as an A4 checklist for that session. It's made from the plan itself, not from the **Export** formats above.

- The first page has the plan's title, its date with the weekday, the routine's title and how many items are done.
- Every item has a checkbox, ticked if it's already done. Open boxes can be ticked by hand on paper.
- An item with a time range shows it below the text, such as **Song 0:16.00 – 0:24.50**. These are times in the song, not times of day.
- The plan's notes follow the checklist. Formation notes, diagrams and step cues aren't included.

Long titles, items and notes wrap, and the list continues on as many pages as it needs. Items stay in one piece unless one is longer than a page. The PDF shows the plan as it was when you made it, so make a new one after changing or ticking items. Filenames start with the date, such as `2026-12-31 - Clean the chorus - Midnight Motion.pdf`.

#### Personal PDFs for the whole cast

Make everyone's cue sheets in one go instead of exporting them one at a time.

1. Tap **Export** and choose **Personal PDFs (ZIP)**.
2. Everyone is included at first. Clear the dancers you don't need. At least one has to stay selected.
3. Tap **Create ZIP**. The PDFs are made one dancer after another. The dialog shows how many are done, and you can cancel.
4. Tap **Download** or **Share file**, then unpack it and send each dancer their own file.

Each PDF is the same as that dancer's **PDF · Personal**, with only the step cues for them, their groups and everyone, and all marked counts. Diagrams still show the whole cast, and rehearsal notes and count notes appear in every PDF, so keep private remarks out of them.

Filenames start with the dancer's number in the cast, such as `03 - Zoe - Midnight Motion.pdf`. Numbers stay the same when you include only some dancers, and dancers who share a name get separate files.

No ZIP is made if you cancel or if one of the PDFs fails. A large cast with a long routine takes a while and needs enough working memory for all the PDFs.

#### Video

Record the routine as a 720p video, from the first formation to the end of the last one. If the routine has [marked counts](#marked-counts), the video shows the latest one with its note. Step cues and rehearsal notes aren't included. For those, make a **PDF · Personal**.

1. Tap **Export** and choose **Video**.
2. Videos are silent by default. Switch on **Include music** to add the sound of your imported track. If the song and the routine have different lengths, the dialog shows both and says what will be missing. This choice is separate from **Include original file** for projects. If you imported a video, only its sound is used.
3. Tap **Create video**. Recording happens in real time, so a three-minute routine takes about three minutes. The dialog shows the time recorded so far, and you can cancel.
4. Tap **Download** or **Share file**.

Keep the Tanzraum tab visible until the recording is done. Switching to another tab or app, or locking the device, ends it without a video. Where the browser allows it, the screen stays on. The other options are locked while recording, and closing the dialog cancels it.

The video ends with the last formation, even if the song goes on, so counts after that point aren't shown. If the song ends first, the rest is silent. Only share music you have permission to distribute.

You get an MP4 or a WebM file, depending on what the browser can record. Some devices and messaging apps don't play WebM. If the browser can't record video at all, the dialog says so. If a recording fails, no file is made and you can **Try again**. Including music can fail where a silent video works, for example if the browser can't decode the track.

#### Paths, files and names

**Show paths** adds the routes to the next formation. It starts on and is unavailable when no dancer has travel time to draw, for example in an image of the last formation.

Personal PDFs (ZIP) and videos wait for **Create ZIP** or **Create video**, and changing a choice means creating them again, so download a video before you switch formats. Every other file is made again after each change, and **Download** and **Share file** wait until it matches your choices. A long routine can take a moment. If a file can't be made, the dialog says so and offers **Try again**. PDF pages are pictures, so their text can't be selected or searched. Filenames include the project title and the layout, dancer or formation.

## Development

React renders the editor. Zustand manages edits, history and playback state. Dexie stores the existing version 1 IndexedDB database and fflate handles archives. The welcome and checklist (`src/guide.ts`) keep their state in local storage. The checklist itself reads the project, so nothing extra is saved with it. Only the example carries an `example` flag, which renaming removes. The version 1 file format is a stored ZIP containing manifest.json, choreography.json and optionally audio/original. The manifest records the original file name, type and size. Local IDs and autosave revisions stay on the device.

Vite generates the offline worker and its cache identifier from the production build. An updated worker waits until someone taps **Update** or every app window is closed. The build id is the commit's short SHA, with a plus sign if the working tree had uncommitted changes to the app, and the date is the commit's date, so building a commit again gives the same files. The development server does not install a worker. If you previously ran the static prototype on the same origin, unregister its old worker in browser developer tools and reload without clearing IndexedDB.

## GitHub Pages

Before pushing the migration to main, select Settings → Pages → Build and deployment → Source → GitHub Actions. The workflow tests and builds pull requests and publishes only the compiled dist directory from main. The production base in vite.config.ts matches the repository name. Keep the existing hostname and path to preserve installed app access.

## Stage dimensions

Set the stage width and depth in metres when creating a project, or tap **Stage → Stage dimensions** to change them. The same fields set the maximum speed and minimum gap used by the [routine checks](#smart-formations-and-rehearsal-checks). Width runs along the audience edge. Changing the dimensions keeps each dancer at the same percentage of the floor and changes physical distances. Resizing the browser only changes the display scale.

Grid squares represent 1 m by default, with a different scale for unusually small or large stages. Drag a marker to see its center measured from the left edge as viewed on screen and from the front edge nearest the audience.

### Saved stages

Save a studio or theatre once and use it in any project on this device. A saved stage keeps the width, depth, maximum speed and minimum gap, nothing else, so no [background](#stage-background). Tap **Stage → Stage dimensions**, then find **Saved stages**:

- **Save:** set the fields at the top, type a name and tap **Save for reuse** or press Enter. This doesn't change the project. Names can have up to 80 characters, and two stages can't share a name, even with different capitals.
- **Preview:** tap a saved stage to see the current formation on it, with its settings.
- **Apply to this project:** copies all four settings and closes the dialog. Dancers keep the same percentage of the floor, so check the warnings afterward. It takes one undo step.
- **Rename** changes only the name.
- **Update from fields** replaces the saved settings with the ones in the fields at the top. You see both and confirm first.
- **Delete** removes the saved stage after you confirm.

To start with a saved stage, open **My projects → New project** and choose it under **Stage**. You can still adjust the fields before creating the project. **Set by hand** goes back to your own values.

A project gets a copy. Updating or deleting a saved stage never changes a project, and editing a project never changes a saved stage. Undo doesn't cover saved stages. They are saved in this browser on this device and aren't included in exported files, so clearing site data removes them.

## Stage background

Put a picture on the floor, such as a floor plan or a photo of the stage from above. Tap **Stage → Background**. Opening it pauses playback.

1. Tap **Choose image** and pick a PNG, JPEG or WebP from the device. **Replace image** swaps it and keeps your settings. **Remove** takes it off the stage.
2. Drag **Opacity** until dancers and paths stand out. A new image starts at 40%.
3. Choose how the image fits the stage. **Show all** keeps the whole image visible and can leave empty bands. **Fill** covers the stage and crops the edges. **Stretch** uses the exact shape of the stage and can distort the image. It's always centered.
4. Watch the preview, which shows the current formation with your props and zones, then tap **Save**. **Cancel** and Escape drop your changes.

The background belongs to the whole project and looks the same in every formation. It lies below the grid, props and zones, paths and dancers, on the stage, in the props editor, in thumbnails and in Rehearse mode. Saving takes one undo step.

- **It's only a picture.** The routine checks don't look at it, so a wall or pillar in the image never causes a warning. Mark those as [props or restricted zones](#props-and-restricted-zones).
- **It's part of what you share.** `.tanzraum` files, PDFs and PNG images include it. Leave out anything others shouldn't see.
- **It stays on this device until you share it.** The project keeps its own copy, so you can delete the original. Images are reduced to 2048 pixels on the longer side, and further if they would take more than 2 MB.
- **Saved stages don't include it.** Applying a saved stage or changing the dimensions keeps the project's background and fits it to the new shape.

## Props and restricted zones

Mark where furniture and set pieces stand, or which parts of the floor dancers should stay out of. Tap **Stage → Props & zones**. Opening it pauses playback.

1. Tap **Add prop** or **Add zone**, then give it a name of up to 80 characters.
2. Drag it into place and drag a corner to resize it. The dots show where dancers stand in the current formation.
3. Type exact sizes and positions in metres, or use − and + for 0.1 m steps. Positions are measured to the object's center, from the left edge as seen on screen and from the front edge nearest the audience.
4. Choose **Prop** or **Restricted zone**, and **Rectangle** or **Ellipse**. **Remove** deletes the selected object.
5. Tap **Save**. **Cancel** drops every change since you opened the dialog.

Objects belong to the whole project. They stay in the same place in every formation and can't move during the routine. A project holds up to 100, and each has to fit entirely onstage. If a new size would reach over the edge, the object moves in to make room.

On the stage, props and zones lie below dancers and paths and can't be tapped, so moving dancers works as before. Dancers can still stand on or cross them. The [routine checks](#smart-formations-and-rehearsal-checks) then show a warning.

- **Only the center of a dancer counts.** There is no warning for an arm or shoulder that reaches over an edge, so draw objects a little larger to leave room for bodies.
- **Changing the stage dimensions scales objects.** Like dancers, they keep their percentage of the floor. A 2 m wide table on a 10 m stage becomes 3 m wide on a 15 m stage. Open **Props & zones** afterward and correct the sizes.

**Undo** and **Redo** in the dialog step through your changes before you save. Saving takes one undo step in the project. Objects are included in local saves, duplicated projects and exported files. Older projects open as before, without any.

With a keyboard, Tab to an object on the stage and use the arrow keys to move it by 0.1 m, or 0.5 m with Shift. Delete removes it. In a size or position field, the up and down arrow keys change the value by 0.1 m. Escape cancels a drag, or closes the dialog. If you have unsaved changes, it asks before discarding them.

## Formation presets

Save a formation's positions once and reuse them in any project on this device. Tap **Suggest**, then **My presets**:

- **Save:** type a name and tap **Save preset** or press Enter. It keeps the positions of the unlocked dancers onstage in the current formation. Locked dancers and those in a wing are left out. A preset holds 1 to 60 positions. Names can have up to 80 characters, and two presets can't share a name, even with different capitals.
- **Preview:** tap a preset to see it in the current formation. **Preview** plays the move from the current positions.
- **Apply to current formation:** gives each unlocked dancer onstage one of the saved positions, keeping trips short. Only positions change. Locked and waiting dancers, facings, notes, times and paths stay as they are. It takes one undo step.
- **Rename** changes only the name. **Delete** removes the preset after you confirm. Undo doesn't cover either.

The number of saved positions must match the number of unlocked dancers onstage. If it doesn't, the preset shows both numbers and suggests how to fix it, such as locking a dancer or bringing one back from a wing.

Positions are stored as percentages of the floor, so a preset stretches to fit a stage of another shape. Check the routine warnings after applying one. Presets don't store names, colors or who stood where. They are saved in this browser on this device and aren't included in exported files, so clearing site data removes them. Formations keep their positions when you change or delete a preset.

## Smart formations and rehearsal checks

Tap **Suggest** to see shapes for your current cast. Each suggestion assigns dancers to minimize the sum of squared travel distances. The list favors fewer warnings, then distinct shapes and shorter trips. Preview or adjust travel time before inserting. The travel time comes out of the current formation's duration. The inserted formation inherits that duration, shifting later cues. Undo restores the previous timing and positions.

Tap the warning count or **Check routine** beside the stage. Expand **Limits** to set the width and depth of the usable floor, maximum speed and minimum center-to-center gap. Defaults are 10 × 7 m, 2 m/s and 0.8 m. These are editable rehearsal assumptions. The usable stage keeps its physical proportions across screen sizes, including in previews. Settings are saved in each project and included in exports.

The report checks stationary spacing, simultaneous close passes and average travel speeds across the routine. Tap a finding to jump to the relevant moment. Recommendations evaluate the trip into the suggested shape. Check the full routine after insertion for the trip out. Checks follow curved paths and individual timings. Speeds are averages over each dancer's own travel time, and estimates cannot account for body positions, turns or changes of pace.
