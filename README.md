# Tanzraum

Run `python3 -m http.server 8173 --bind 127.0.0.1` from this folder, then open http://127.0.0.1:8173. No build step is required.

## Using an iPad

For offline use, host these static files over HTTPS, for example on GitHub Pages. Open the site in Safari, use Share → Add to Home Screen, then open Tanzraum from its icon while still online. After the first successful cache installation, it can open offline. Test by closing and reopening in airplane mode before rehearsal. Keep using the same installed app for your projects.

For a quick online test on a trusted private Wi-Fi network, run `python3 -m http.server 8174 --bind YOUR_LAN_IP` on the computer, replacing YOUR_LAN_IP with the computer's private Wi-Fi address. Open http://YOUR_LAN_IP:8174 in Safari. The server exposes this folder to the network. Stop it with Ctrl+C after the demo. Plain HTTP over the LAN does not enable offline installation or system sharing.

## Rehearsal walkthrough

1. Play the silent sample. Drag the timeline to preview a transition. Use the repeat button to loop the selected formation.
2. Drag a dancer to reposition them. Tap one to edit their name or color for the entire routine.
3. Tap the pencil to change timing or add a cue. An 8 second block with 3 seconds of travel holds for 5 seconds and moves for 3. Changing the duration shifts all later formations.
4. Use + to copy positions into a new formation. Tap the route icon to see the paths to the next formation.
5. Import an audio file from Files. WebM files can contain audio alone or video with an audio track. Only the audio plays. Playback and waveform support depend on the browser and codec.
6. Use the moon or sun in the header to change the theme. Tanzraum follows the device appearance until you choose a theme.

## Projects and transfers

Tap the project title for **My projects**. Create a routine, open one, duplicate one with its music, or rename the current project. Deletion is permanent after confirmation. The last project cannot be deleted until another exists.

Edits and original music files autosave in IndexedDB. A previous single-project save in this browser is copied into the library on first use. Editing the same project in two tabs can cause a save conflict. Export unsaved changes as a copy if warned.

- **Export → Download** saves a choreography-only `.tanzraum` file by default. Select **Include original file** to carry the music too. If the source was a video, the entire file travels with the project. Only share media you have permission to distribute.
- **Share file** appears if the device supports sharing the generated file. Otherwise download it and share from Files.
- On the receiving device, tap the title → **Import file**. Choose the download or a legacy Tanzraum JSON export. Imports always create independent projects. Reattach the matching track for choreography-only files.
- There is no automatic cloud sync. Export backups before clearing site data, changing devices or moving between URLs. Browser storage can be evicted. Large archives need enough working memory for the media and ZIP file.

## Development

The app uses local copies of Dexie 4.4.7 and fflate 0.8.4 with licenses in assets. The version 1 file format is a stored ZIP containing manifest.json, choreography.json and optionally audio/original. The manifest records the original file name, type and size. Local IDs and autosave revisions stay on the device.

Bump the cache version in sw.js when changing deployed files and keep the shell list current. Close all open app windows to activate an updated worker. During development, bypass the service worker in browser dev tools to see edits immediately.

To run the storage checks, start the server and open http://127.0.0.1:8173/tests/storage.html. The tests use a separate temporary database.
