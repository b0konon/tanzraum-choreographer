# Tanzraum

Use Node.js 22.16 or newer in the 22.x series. Install dependencies with `npm ci`, then run `npm run dev` and open the URL Vite prints. The development server uses port 8173 to retain access to existing local projects. Use the same hostname as before.

```sh
npm test
npm run build
npm run preview
```

The production preview runs at http://127.0.0.1:4173/tanzraum-choreographer/. It has a separate local library from development because it uses a different port.

## Using an iPad

For offline use, host the contents of the built `dist` directory over HTTPS, for example on GitHub Pages. Open the site in Safari, use Share → Add to Home Screen, then open Tanzraum from its icon while still online. After the first successful cache installation, it can open offline. Test by closing and reopening in airplane mode before rehearsal. Keep using the same installed app for your projects.

For a quick online test on a trusted private Wi-Fi network, run `npm run preview -- --host YOUR_LAN_IP` on the computer, replacing YOUR_LAN_IP with the computer's private Wi-Fi address. Open http://YOUR_LAN_IP:4173/tanzraum-choreographer/ in Safari. The server exposes this folder to the network. Stop it with Ctrl+C after the demo. Plain HTTP over the LAN does not enable offline installation or system sharing.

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

React renders the editor. Zustand manages edits, history and playback state. Dexie stores the existing version 1 IndexedDB database and fflate handles archives. The version 1 file format is a stored ZIP containing manifest.json, choreography.json and optionally audio/original. The manifest records the original file name, type and size. Local IDs and autosave revisions stay on the device.

Vite generates the offline worker and its cache identifier from the production build. Close all open app windows to activate an updated worker. The development server does not install a worker. If you previously ran the static prototype on the same origin, unregister its old worker in browser developer tools and reload without clearing IndexedDB.

## GitHub Pages

Before pushing the migration to main, select Settings → Pages → Build and deployment → Source → GitHub Actions. The workflow tests and builds pull requests and publishes only the compiled dist directory from main. The production base in vite.config.ts matches the repository name. Keep the existing hostname and path to preserve installed app access.

## Stage dimensions

Set the stage width and depth in metres when creating a project, or tap the dimensions below the stage to change them. Width runs along the audience edge. Changing the dimensions keeps each dancer at the same percentage of the floor and changes physical distances. Resizing the browser only changes the display scale.

Grid squares represent 1 m by default, with a different scale for unusually small or large stages. Drag a marker to see its center measured from the left edge as viewed on screen and from the front edge nearest the audience.

## Smart formations and rehearsal checks

Tap **Suggest** (sparkles on small screens) to see shapes for your current cast. Each suggestion assigns dancers to minimize the sum of squared travel distances. The list favors fewer warnings, then distinct shapes and shorter trips. Preview or adjust travel time before inserting. The travel time comes out of the current formation's duration. The inserted formation inherits that duration, shifting later cues. Undo restores the previous timing and positions.

Tap the warning count or **Check routine** below the stage. Expand the settings to set the width and depth of the usable floor, maximum speed and minimum center-to-center gap. Defaults are 10 × 7 m, 2 m/s and 0.8 m. These are editable rehearsal assumptions. The usable stage keeps its physical proportions across screen sizes, including in previews. Settings are saved in each project and included in exports.

The report checks stationary spacing, simultaneous close passes and average travel speeds across the routine. Tap a finding to jump to the relevant moment. Recommendations evaluate the trip into the suggested shape. Check the full routine after insertion for the trip out. Estimates assume straight paths and uniform movement and cannot account for body positions, turns or changes of pace.
