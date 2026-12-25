# Tanzraum Choreographer — first feature analysis

The goal is to help a hobby dance group plan a routine to a song and teach it at rehearsal. The extra features that led the group to rule out ArrangeUs are still unknown. The scope below is a proposal to test with the choreographer.

## How ArrangeUs works

This is a review of the public documentation, without hands-on app testing. The comparison includes Premium because music sync is central to this project.

A **formation** records where each dancer stands at one point in a routine. A **transition** describes how they travel to the next formation. Both occupy time. A dancer can perform several steps while holding the same place on the floor.

| Job | Documented ArrangeUs behavior | Implication for our first prototype |
| --- | --- | --- |
| Set up the group | Configure the stage and grid. Name and style dancers, start offstage or onstage, and reuse a saved crew. | Start with names, a visible audience side and draggable markers. Keep each person's identity across the song. |
| Sketch a sequence | New formations inherit the previous positions. Edit one formation, swap places, rotate groups or reuse presets. | Make copying and undo easy. Moving one dancer in a new formation should leave the earlier one intact. |
| Check the travel | Preview animated movement, customize curved paths and inspect formations in 3D. | Begin with a top-down preview. Test a real crossing before deciding whether straight paths suffice. |
| Fit the music | Music Mode displays a waveform and timed blocks for holds and travel. Zoom, scrub, split a hold or resize blocks. An edit can move later cues or leave them anchored. | Let the user mark when movement starts and when dancers must arrive. Keep later cues fixed by default. |
| Teach the routine | Slow playback without changing cue times. Add formation comments and include them in a PDF. | Test whether a note per formation is enough or whether different groups need separate timed instructions. |
| Distribute revisions | Export PDFs or share editable .arrus files. Recipients attach their own matching audio. Shared copies can diverge. | Find out what dancers actually open at home and how they know which revision to use. |

Sources for the workflow and timing behavior are the [official tutorials](https://arrangeus.app/tutorials/) and [App Store release history](https://apps.apple.com/us/app/arrangeus/id1502182540). The [official FAQ](https://arrangeus.app/) lists formation editing and PDF export as free. Premium includes music sync, crews, props and custom backgrounds. The tutorials also specify that trimming audio requires an external editor.

## A rehearsal test

Ask the choreographer to demonstrate a difficult part of an existing routine using whatever tools they use today. If they need a starting point, try this fictional example with eight dancers.

| Phrase | Floor plan | Instructions |
| --- | --- | --- |
| First eight, counts 1–4 | Hold two rows | Front row turns. Back row waits. |
| First eight, counts 5–8 | Still in two rows | Back row repeats the turn. Front row claps. |
| Second eight, counts 1–4 | Travel to a V | The two middle dancers pass each other. Decide who goes in front. |
| Second eight, counts 5–8 | Hold the V | Everyone faces the audience. |

Now ask them to move the back row's turn one count earlier while keeping the arrival in the V on the same beat. Then have one dancer explain their part from the shared result.

This tests three independent needs. The choreographer may want to edit steps without changing positions, control routes during a crossing, or give each dancer a readable part. Record where they need a workaround. A feature earns priority when it solves one of their actual problems.

## Questions for the choreographer

1. Show me the last thing you tried to do in ArrangeUs that made you reach for another tool. What did you use instead?
2. When you say “start here” at rehearsal, do you use a lyric, a timestamp, a count of eight or something else? How do you find that spot again?
3. What do you write down when two groups do different moves in the same formation? Could you show me an example?
4. Which device do you plan on, which do you take to rehearsal, and where does the exact cut of the song come from? Is the room online?
5. How many dancers usually perform? What changed the last time someone was absent?
6. What do dancers receive after rehearsal? Do they need to watch, print, practice their own part or edit the plan?

## Candidate features to validate

These are hypotheses. The documentation reviewed does not establish whether ArrangeUs covers every variation.

| If the observed problem is… | Try first | Success looks like… |
| --- | --- | --- |
| Counting from the start to find a passage | Named sections and manually marked eight-counts | Jump directly to the second chorus and repeat a selected phrase. |
| Steps change while positions stay fixed | Timed cues for everyone, a group or a single dancer | Change the back row's cue without creating a duplicate formation. |
| Dancers lose themselves in the diagram | Highlight one person and show their next cue | A dancer can explain where to go and what to do without asking the teacher. |
| Absences force a rewrite | Save a cast variation | Rehearse a smaller lineup and reopen the original intact. |
| Old plans circulate in chat | A dated rehearsal sheet or a single updated view | Everyone can identify the current version. |

## Proposed first build

Use one real excerpt, the group's actual roster and **one confirmed reason ArrangeUs falls short**. Support importing the user's audio, arranging and copying formations, timing travel, playing and scrubbing, undoing edits, saving and reopening, and one way to share the result. Choose the sharing format from the rehearsal test.

The test passes when the choreographer can plan the excerpt, revise a cue without disturbing later timing, reopen it in sync and teach it to a dancer using the shared result. Defer 3D, prop libraries and simultaneous editing unless the demonstration shows they are essential.

## Tracking additions

See the [Tanzraum extra features tracker](extra-features.md) for additions since this comparison and their release status.
