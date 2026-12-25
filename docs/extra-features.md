# Tanzraum extra features

Compare against the **Documented ArrangeUs behavior** column in the [original feature analysis](feature-analysis.md), including Premium. An extra here means Tanzraum goes beyond that written baseline. The original review was based on public documentation. Silence in that review does not establish that ArrangeUs lacks a feature.

## Additions to the baseline

| Feature | What Tanzraum adds | Status |
| --- | --- | --- |
| Stage measurements | Set width and depth in metres, read a dancer's distance from the edges and rotate groups in physical proportions. | Live |
| Obstacle checks | ArrangeUs documents stage props. Tanzraum checks dancer centers against fixed props and restricted zones, links warnings to first contact and accounts for obstacles in formation suggestions. ArrangeUs coverage of these checks is **unverified**. | Live |
| Formation suggestions | Assign dancers to preset positions to reduce travel, then rank options by warnings, distinctness and distance. | Live |
| Routine checks | Set minimum spacing and maximum average speed. Jump to tight formations, close passes or trips that exceed the speed setting. | Live |
| Curved route measurements | See length and average speed while bending a path. Check when two dancers actually come close during simultaneous movement. | Live |
| Individual move timing | Set when each dancer leaves and arrives within the travel time, including wing entrances and exits. Average speed and close-pass checks follow those times. The baseline describes timed blocks for holds and travel. Whether ArrangeUs can time dancers separately within one move is **unverified**. | Live |
| Automatic ripple effects | Stagger a selected group's departures by position or selection order with a set delay. Preview each dancer's departure and arrival before applying. The result is ordinary individual timing, so entrances, exits, speed and close-pass checks all follow it. Whether ArrangeUs has an equivalent is **unverified**. | Live |
| Alternative casts | Save a separate project with gaps or substitutes, compare formations and keep the original routine intact. ArrangeUs coverage is **unverified**. | Live |
| Automatic redistribution | Preview how to close gaps in all or selected formations. Locked dancers, substitutes and dancers in the wings stay put. Check transitions separately. ArrangeUs coverage is **unverified**. | Live |
| Saved stages | Reuse width, depth, maximum speed and minimum spacing together in new or existing projects. The library stays on the device. ArrangeUs coverage of this combination is **unverified**. | Live |
| Custom presets | Save positions locally and apply them to the same number of movable dancers across projects. ArrangeUs coverage of user-created presets is **unverified**. | Live |
| Named dancer groups | Recall an ordered selection across formations in a project. ArrangeUs coverage is **unverified**. | Live |
| Named sections and bookmarks | Name moments and parts of a song, including overlapping parts. Jump to them, loop a section or keep an A–B loop as one. They are saved, exported and undone with the routine. The original review doesn't mention an equivalent, so ArrangeUs coverage is **unverified**. | Live |
| Rehearse mode | A separate view that plays the routine without any editing: large stage, current note, countdown to the next move, mirrored view, one highlighted dancer, a 3 to 10 second countdown and an option to keep the screen on. Music, loops and sections work as in the editor. The original review doesn't cover a dedicated rehearsal view, so ArrangeUs coverage is **unverified**. | Live |
| Timed step cues | Add instructions with their own start and end times for everyone, one dancer or a named group. Rehearse mode shows the current and upcoming cues with who they are for and a countdown. It follows seeking and loops, shows overlapping cues together, and narrows to the highlighted dancer's own, group and full-cast cues. Formation notes stay separate. The original review doesn't mention an equivalent, so ArrangeUs coverage is **unverified**. | Live |
| Manual eight-counts | Mark counts 1 to 8 at exact times with optional notes, without tempo detection. Rehearse mode shows the last marked count and its note at the playhead, follows seeking and loops, and never fills in counts that weren't marked. Step cues can copy a count's time as their start or end and keep it as an absolute time. Personal PDFs list the marked counts with their notes, and videos show the latest one. Overview and detailed PDFs and PNG images don't include counts. The original review doesn't mention an equivalent, so ArrangeUs coverage is **unverified**. | Live |
| Personal cue sheets | The personal PDF for one dancer brings together formation diagrams, their travel and wing cues, rehearsal notes, marked counts and the timed step instructions that overlap each formation. It covers instructions for the dancer, their groups and everyone, and continues them across formations. The export dialog shows how many the chosen dancer has. The original review doesn't mention an equivalent, so ArrangeUs coverage is **unverified**. | Live |
| Batch personal PDFs | Make a personal cue sheet for every dancer in one export: a ZIP with one numbered PDF each. It starts with the entire roster and can be narrowed to selected dancers. Each PDF matches that dancer's single personal export including all marked counts, and leaves out other dancers' step cues. Progress is shown per dancer, and the export can be canceled between dancers. The original review doesn't mention an equivalent, so ArrangeUs coverage is **unverified**. | Live |
| Routine video | Record the routine as a 720p MP4 or WebM in the browser, without uploading anything. It shows marked counts and their notes, leaves out step cues and rehearsal notes, and ends with the final formation. It is silent by default, and the imported music is a separate choice. Recording runs in real time with progress and cancel, and the tab has to stay visible. The original review doesn't mention an equivalent, so ArrangeUs coverage is **unverified**. | Live |
| Dated rehearsal plans | Save a plan for a rehearsal date with a title, notes and a checklist whose items can carry a time range in the song. Print one as an A4 PDF with the date, progress, checkboxes, song times and notes. The original review doesn't mention an equivalent, so ArrangeUs coverage is **unverified**. | Live |
| Named versions | Save named restore points of a project, each with the whole routine and its original music. Restoring opens a separate copy, so the current project keeps its edits. Versions stay on the device and aren't part of exported files. The original review doesn't mention an equivalent, so ArrangeUs coverage is **unverified**. | Live |
| PDF layouts and formation images | PDF export itself is in the baseline, including formation comments. Tanzraum offers three layouts: a four-per-page overview, detailed pages with notes, and personal pages that highlight one dancer with their departure, arrival and wing cues. The current formation can also be saved as a PNG. Whether ArrangeUs has comparable layouts, per-dancer pages or image export is **unverified**. | Live |
| Copy, cut and paste formation ranges | Copy or cut several consecutive formations and insert them before or after another, or replace a range, within the same project. Shows how later cues move before you apply it. An optional mirrored paste flips positions, facing, wings and paths. Copying a single formation is in the baseline. The original review doesn't mention ranges or mirrored pasting, so ArrangeUs coverage is **unverified**. | Live |
| Projects with audio | Optionally include the original audio in an editable project so the recipient has the same cut. The original ArrangeUs workflow required reattaching it. | Live |
| Wing-aware checks and suggestions | Exclude waiting dancers from suggested shapes. Check full entrance and exit distance and only flag close passes while both dancers are onstage. | Live with the offstage editor |

## ArrangeUs comparison update · 2026-12-25

The [official tutorials](https://arrangeus.app/tutorials/) document the following overlap. “Unverified” means the reviewed sources do not settle the question. This was a documentation review, without hands-on testing.

| Tanzraum feature | ArrangeUs coverage | Detail |
| --- | --- | --- |
| Multi-selection and group movement | Confirmed | Tap multiple dancers or draw a rectangle, then drag the group. |
| Mirroring | Confirmed | Flip the selection horizontally or vertically. |
| Grid snapping | Confirmed | Optional snapping and a command to resnap selected dancers. |
| Previous and next ghosts | Confirmed | Independent toggles allow either or both. |
| Facing | Similar | Directional triangle shapes can vary by formation. Tanzraum adds a separate eight-way pointer without changing the marker. |
| Row and column alignment | Similar | Horizontal and vertical line presets exist. Preserving each dancer’s coordinate on the other axis is unverified. |
| Equal spacing | Similar | Stretch and line presets exist. Redistributing uneven gaps between fixed endpoints is unverified. |
| Per-formation position locks | Unverified | No documented pin that excludes a dancer from group movement. |
| Desktop keyboard shortcuts | Unverified | Mac availability does not establish shortcut support. |
| Installable offline web editor | Different platform | The [official FAQ](https://arrangeus.app/) describes a web version as planned. Native offline capability is a separate question. |

**Corrections to the original comparison.** ArrangeUs also assigns dancers to nearby preset positions and has stage distance labels in grid units. Compare Tanzraum’s warning-based ranking, travel optimization and physical measurements specifically. ArrangeUs documents two-control-point curves as well as single bends. Tanzraum now supports both curve types, stretching and compression, and cycling selected positions. These are shared features.

## Already in the baseline

Stage and grid setup, dancer names and styling, offstage starts, copying formations, swaps, group rotation, presets, animated and curved routes, music sync, waveform zooming and scrubbing, resizing hold and travel blocks on the timeline, choosing whether an edit moves later cues or leaves them anchored, slow playback, formation notes, PDF export with formation comments and editable file sharing all appeared in the original comparison. This list describes overlap in scope, not full parity. For example, the original review confirms offstage starts but does not detail how ArrangeUs handles subsequent entrances and exits.

**Saved crews** are also in the baseline. The original comparison lists reusing a saved crew under group setup, and crews as part of ArrangeUs Premium, so this isn't counted as an extra. Tanzraum saves the current cast's names, colors and order as a named crew on the device, with a preview, rename, update and delete. New projects can start from one. Crews are copies, so changing one never alters an existing routine. They don't sync or travel with exported files. How ArrangeUs handles those details is **unverified**. Saved crews are live.

Tanzraum's **Shift later** choice covers the anchored case for formation ends. Handles also **Snap** to the playhead. The original review doesn't mention an equivalent, so ArrangeUs coverage of that is **unverified** and it isn't counted as an extra.

Tanzraum's **A–B loop** repeats any section marked at the playhead, across formations and with or without music. The marks last for the session and aren't saved. Looping a section is common in media players, and the original review doesn't mention how ArrangeUs handles it, so its coverage is **unverified** and this isn't counted as an extra. This feature is live.

## Ideas awaiting feedback

Timed step cues and personal cue sheets are live. Batch personal PDFs are live. Overview and detailed PDFs don't include step cues or counts. Manual eight-counts are live. Personal PDFs, single or batch, and videos include them. Video export is live. Videos leave out step cues and rehearsal notes. Dated rehearsal plans and their PDFs are live. Named versions are live and stay on the device. Choreography PDFs and videos share a routine revision code so dancers can compare copies. The choreographer's original unmet need still needs confirmation. Music analysis and cloud sync remain deferred.

## Keeping this current

When adding a feature, check the original comparison and record the specific extra behavior here. Update its status after integration and again after verifying deployment. Keep the original comparison intact. Link evidence before claiming a feature is exclusive to Tanzraum.
