# Interactive Hand-Tracked Projection Installation

A projector shows four videos, each warped to sit inside a real picture frame
on your wall (top-left, top-right, bottom-left, bottom-right). A webcam watches
the viewer's hand — when the hand enters a **detection zone** you've drawn on the
camera view, that zone's video plays **with sound**. You choose where the zones
are, how big they are, and which video each one triggers.

Everything runs locally in your web browser. No coding, no accounts, free and
open-source. Hand tracking uses Google's open-source **MediaPipe**.

---

## What you need

- **Windows laptop with a webcam** (facing the viewer).
- **A projector** connected as a second screen, facing the wall.
- **Four picture frames** on the wall, one per quadrant.
- **Internet connection** the first time you run it (the hand-tracking model
  downloads from the web; see "Running offline" below if you need it).
- Python or Node.js installed (you already have both — the launcher uses them
  automatically). If a fresh PC doesn't, install Python from
  <https://www.python.org/downloads/> and tick *"Add Python to PATH"*.

---

## Quick start (6 steps)

A **control bar** appears at the bottom of the screen whenever you move the
mouse — every step below has a button there, so you don't have to memorize keys.

1. **Add your videos.** Put four video files in the `videos` folder named
   `tl.mp4`, `tr.mp4`, `bl.mp4`, `br.mp4`.
   *(Optional — you can do the first run without videos to learn the controls;
   each frame shows a colored placeholder that lights up.)*

2. **Double-click `start.bat`.** A black window opens and your browser opens to
   `http://localhost:8000`. **Leave the black window open** the whole time.

3. **Click "Start".** This lets the browser play sound and turns on the webcam.
   (Your browser will ask permission to use the camera — click **Allow**.)

4. **Send it to the projector and go fullscreen.** Drag the browser window onto
   the projector screen, then click **Fullscreen** (or press **F**).

5. **Calibrate the frames.** Click **Calibrate Frames** (or press **C**). Colored
   dots appear at the four corners of each video. Drag each dot so the video lines
   up exactly inside its real picture frame on the wall. Click **Calibrate
   Frames** again when done — it saves automatically. *(If a dot ever gets lost,
   click **Reset Frames**.)*

6. **Set the hand zones.** Click **Edit Hand Zones** (or press **Z**). You'll see
   the live camera with circular zones on it. Drag a circle to move it, drag its
   small edge dot to resize, and pick which video each zone triggers. Add or
   delete zones as you like. Move your hand in front of the camera to test — the
   matching frame lights up. Click **Done** when finished.

That's it. Move a hand into a zone; that zone's video plays — and **keeps
playing** after you lower your hand, until you trigger a different zone.

---

## How playback behaves

- **Triggering latches.** Put a hand in a zone and that video starts playing
  (with sound). You don't have to hold your hand there — it keeps going.
- **One at a time.** When you trigger a different zone, the previous video
  **pauses and rewinds to the start**, so next time it's triggered it plays from
  the beginning. Only the active video has sound.
- **Thumbnails.** While a video is paused it shows its thumbnail image (a still
  "cover"). Add images to the `videos` folder named `tl.png`, `tr.png`,
  `bl.png`, `br.png` (`.jpg`/`.jpeg`/`.webp` also work). No thumbnail just means
  the frame shows the video's first frame (or a colored panel if there's no
  video).
- **Background.** Anything you drop in the `background` folder
  (`background.mp4` / `.webm`, or `background.jpg` / `.png` / …) is shown
  full-screen behind the four frames. Leave it empty for a black background.

---

## Controls

The main actions are buttons on the **control bar** (move the mouse to show it):
**Calibrate Frames**, **Reset Frames**, **Edit Hand Zones**, **Fullscreen**,
**Help**. Everything also has a keyboard shortcut:

| Key | Action |
|-----|--------|
| **F** | Fullscreen on/off |
| **C** | Calibrate frames — drag the corner dots onto your real frames |
| **Z** | Edit hand zones — draw/move/resize circular zones and assign each to a video |
| **D** | Show/hide the webcam preview + hand tracking dot |
| **M** | Mirror the camera left/right (toggle if left/right feels reversed) |
| **1 2 3 4** | Force-play a frame for testing (TL, TR, BL, BR) |
| **0** | Force idle (all paused, thumbnails showing) |
| **S** | Save everything |
| **R** | Reset video frames to default positions |
| **E** / **I** | Export / Import calibration (frames + zones + settings) to a file |
| **H** | Show/hide the on-screen help |

Frames, zones, and settings are remembered automatically between runs. Inside the
zone editor there are also **Add zone**, **Reset zones**, and **Done** buttons.

---

## Tips for a clean installation

- **Calibrate in the dark**, with the projector showing the real frames, so you
  can match the dots precisely to each frame's inner edge.
- If the hand's left/right is reversed from what you expect, press **M** *before*
  drawing your zones (mirroring flips the camera view the zones sit on).
- Place zones where viewers will actually raise their hands, and leave gaps
  between them — anywhere outside every circle plays nothing, which avoids
  accidental triggering. Two zones can point at the same video if you want a
  bigger or oddly-shaped trigger area.
- There's a small built-in delay before switching and a longer one before going
  idle, so the video doesn't flicker if a hand hovers on a zone edge or tracking
  briefly drops.
- Mount the laptop so the webcam sees the area where viewers will stand.
- For an always-on installation, set the projector as the primary display and
  add this app/launcher to Windows startup if you like.

---

## Troubleshooting

- **Camera didn't turn on / "permission denied":** click the camera icon in the
  browser address bar and Allow, then refresh. The page must be on
  `http://localhost:8000` (the launcher does this) — camera access is blocked on
  plain file:// pages.
- **Wrong camera (using the laptop's instead of your external one):** after
  clicking Start (so the browser has camera permission), open the webcam preview
  (**D**) or the zone editor (**Z**) and choose your camera from the **Camera**
  dropdown. Your choice is remembered next time. If that camera is later
  unplugged, it falls back to the default automatically.
- **A video shows a colored box instead of playing:** the file name or format is
  wrong. Name them exactly `tl.mp4` etc., and use MP4 (H.264 + AAC). Convert
  with the free HandBrake (<https://handbrake.fr>) if needed.
- **No sound:** make sure you clicked **Start** (browsers block audio until you
  do), and that the active clip actually has an audio track.
- **The black window closed and the app stopped:** that window *is* the server —
  keep it open. Re-run `start.bat`.
- **Port already in use:** another program is using port 8000. Close it, or edit
  the port number in `start.bat` and in the browser address.

### Running offline

By default the hand-tracking model and code load from a public CDN, so the first
run needs internet. To run with no internet, the MediaPipe files can be
downloaded once and served locally — see the comments at the top of
`js/hands.js` for the three URLs to vendor. Ask for help if you want this set up.

---

## How it works (for the curious)

- `index.html` — the page and on-screen UI.
- `css/style.css` — layout and styling.
- `js/warp.js` — the corner-pin math (a CSS `matrix3d` perspective transform)
  that warps each video so its four corners land on your real frame.
- `js/zones.js` — the pure geometry for the circular detection zones (which zone
  a hand is in, with aspect correction and overlap handling).
- `js/hands.js` — webcam + MediaPipe HandLandmarker; tracks the hand and decides
  the active video from your zones (with smoothing so it doesn't flicker).
- `js/app.js` — ties it together: builds the frames, the frame calibration and
  zone editor, plays/pauses videos, the control bar, fullscreen, and saving.

No data leaves your computer; the webcam feed is processed locally in the
browser.
