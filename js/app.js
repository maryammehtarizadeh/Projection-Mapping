// ============================================================
// app.js — Orchestration
//   • builds the four warped video frames
//   • drives frame calibration (drag corners onto the real frames)
//   • lets you define circular hand-detection zones on the camera view
//   • runs the hand tracker and activates the matching frame
//   • on-screen control bar, fullscreen, settings, save/load
// ============================================================

import { applyWarp } from "./warp.js";
import { HandTracker, drawZoneCircles } from "./hands.js";

// ---- The four video frames. Frame index 0=TL 1=TR 2=BL 3=BR ----
const FRAMES = [
  { id: "tl", label: "TL", src: "videos/tl.mp4", color: "#e74c3c" },
  { id: "tr", label: "TR", src: "videos/tr.mp4", color: "#2ecc71" },
  { id: "bl", label: "BL", src: "videos/bl.mp4", color: "#3498db" },
  { id: "br", label: "BR", src: "videos/br.mp4", color: "#f1c40f" },
];
const FRAME_NAMES = ["Top-Left", "Top-Right", "Bottom-Left", "Bottom-Right"];

const BASE_W = 1280;            // matches .frame width in CSS
const BASE_H = 720;             // matches .frame height in CSS
const CORNER_LABELS = ["TL", "TR", "BR", "BL"]; // corner order used everywhere
const ZONE_ASPECT = 480 / 640;  // camera aspect; keeps zones true circles
const MIN_R = 0.03, MAX_R = 0.5;
const THUMB_EXTS = ["png", "jpg", "jpeg", "webp"]; // thumbnail formats tried, in order

const LS_CORNERS = "pm.corners.v1";
const LS_CONFIG = "pm.config.v1";
const LS_ZONES = "pm.zones.v1";

// ---- State ----
let corners = [];               // corners[frameIndex] = [TL,TR,BR,BL] in px
let zones = null;               // [{cx,cy,r,frame}] normalized to the camera view
let config = { mirror: true };
let activeIndex = null;         // which frame is currently active (null = idle)
let tracker = null;
let started = false;
let zoneEditorOpen = false;
let zoneHandleEls = [];         // parallel to zones: [{ch, eh}] DOM handles

// ---- DOM refs ----
const framesEl = document.getElementById("frames");
const handlesEl = document.getElementById("handles");
const debugEl = document.getElementById("debug");
const debugText = document.getElementById("debugText");
const debugCanvas = document.getElementById("debugCanvas");
const startScreen = document.getElementById("startScreen");
const startBtn = document.getElementById("startBtn");
const helpEl = document.getElementById("help");
const statusLine = document.getElementById("statusLine");
const importFile = document.getElementById("importFile");
const controlBar = document.getElementById("controlBar");
// Zone editor
const zoneEditor = document.getElementById("zoneEditor");
const zoneCanvas = document.getElementById("zoneCanvas");
const zoneCanvasWrap = document.getElementById("zoneCanvasWrap");
const zoneHandles = document.getElementById("zoneHandles");
const zoneList = document.getElementById("zoneList");

const clamp01 = (v) => Math.max(0, Math.min(1, v));

// ============================================================
// Defaults
// ============================================================
function defaultCorners() {
  const W = window.innerWidth;
  const H = window.innerHeight;
  const halfW = W / 2;
  const halfH = H / 2;
  const mx = halfW * 0.1;
  const my = halfH * 0.1;

  return FRAMES.map((_, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x0 = col * halfW + mx;
    const x1 = (col + 1) * halfW - mx;
    const y0 = row * halfH + my;
    const y1 = (row + 1) * halfH - my;
    return [
      { x: x0, y: y0 }, // TL
      { x: x1, y: y0 }, // TR
      { x: x1, y: y1 }, // BR
      { x: x0, y: y1 }, // BL
    ];
  });
}

// Four circles, one per frame, centered in each quadrant.
function defaultZones() {
  const r = 0.12;
  return [
    { cx: 0.25, cy: 0.25, r, frame: 0 },
    { cx: 0.75, cy: 0.25, r, frame: 1 },
    { cx: 0.25, cy: 0.75, r, frame: 2 },
    { cx: 0.75, cy: 0.75, r, frame: 3 },
  ];
}

function isZone(z) {
  return z && typeof z.cx === "number" && typeof z.cy === "number" &&
    typeof z.r === "number" && Number.isInteger(z.frame) &&
    z.frame >= 0 && z.frame < FRAMES.length;
}

// ============================================================
// Persistence
// ============================================================
function loadSaved() {
  try {
    const c = JSON.parse(localStorage.getItem(LS_CORNERS));
    if (Array.isArray(c) && c.length === 4 && c.every((q) => q.length === 4)) corners = c;
  } catch (_) {}
  if (!corners.length) corners = defaultCorners();

  const rawZones = localStorage.getItem(LS_ZONES);
  if (rawZones !== null) {
    try {
      const z = JSON.parse(rawZones);
      if (Array.isArray(z) && z.every(isZone)) zones = z;
    } catch (_) {}
  }
  if (zones === null) zones = defaultZones();

  try {
    const cfg = JSON.parse(localStorage.getItem(LS_CONFIG));
    if (cfg) config = { ...config, ...cfg };
  } catch (_) {}
}

const saveCorners = () => localStorage.setItem(LS_CORNERS, JSON.stringify(corners));
const saveConfig = () => localStorage.setItem(LS_CONFIG, JSON.stringify(config));
const saveZones = () => localStorage.setItem(LS_ZONES, JSON.stringify(zones));

// ============================================================
// Build the frame DOM (videos + placeholders) and corner handles.
// ============================================================
function buildFrames() {
  FRAMES.forEach((f, i) => {
    const frame = document.createElement("div");
    frame.className = "frame idle";
    frame.id = "frame-" + f.id;

    const video = document.createElement("video");
    video.loop = true;
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.src = f.src;

    const placeholder = document.createElement("div");
    placeholder.className = "placeholder";
    placeholder.style.background = f.color;
    placeholder.textContent = f.label;

    video.addEventListener("loadeddata", () => (placeholder.style.display = "none"));
    video.addEventListener("error", () => (placeholder.style.display = "flex"));

    // Thumbnail/poster image, shown whenever this frame is NOT actively playing.
    const thumb = document.createElement("img");
    thumb.className = "thumb";
    thumb.alt = "";

    frame.appendChild(video);
    frame.appendChild(placeholder);
    frame.appendChild(thumb);
    framesEl.appendChild(frame);

    f.el = frame;
    f.video = video;
    f.placeholder = placeholder;
    f.thumbEl = thumb;
    f.thumbLoaded = false;
    f.index = i;
    loadThumb(f);
  });
}

// Try videos/<id>.png, then .jpg, etc. Show the thumbnail when it loads (unless
// that frame is the one currently playing). If none exist, there's simply no
// thumbnail and the frame shows its (rewound) video frame or color placeholder.
function loadThumb(f) {
  const exts = THUMB_EXTS.slice();
  const img = f.thumbEl;
  (function tryNext() {
    if (!exts.length) { f.thumbLoaded = false; img.style.display = "none"; return; }
    const ext = exts.shift();
    img.onload = () => {
      f.thumbLoaded = true;
      img.style.display = activeIndex === f.index ? "none" : "block";
    };
    img.onerror = tryNext;
    img.src = `videos/${f.id}.${ext}`;
  })();
}
const showThumb = (f) => { if (f.thumbEl && f.thumbLoaded) f.thumbEl.style.display = "block"; };
const hideThumb = (f) => { if (f.thumbEl) f.thumbEl.style.display = "none"; };

function buildHandles() {
  handlesEl.innerHTML = "";
  FRAMES.forEach((f, i) => {
    f.handles = [];
    for (let cIdx = 0; cIdx < 4; cIdx++) {
      const h = document.createElement("div");
      h.className = "handle";
      h.style.borderColor = f.color;
      const tag = document.createElement("span");
      tag.className = "tag";
      tag.textContent = `${f.label} ${CORNER_LABELS[cIdx]}`;
      h.appendChild(tag);
      handlesEl.appendChild(h);
      attachCornerDrag(h, i, cIdx);
      f.handles[cIdx] = h;
    }
  });
  positionHandles();
}

function attachCornerDrag(handle, frameIdx, cornerIdx) {
  let active = false;
  handle.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    active = true;
    handle.setPointerCapture(e.pointerId);
  });
  handle.addEventListener("pointermove", (e) => {
    if (!active) return;
    // Clamp to the viewport so a corner can never be dragged off-screen.
    const x = Math.max(0, Math.min(window.innerWidth, e.clientX));
    const y = Math.max(0, Math.min(window.innerHeight, e.clientY));
    corners[frameIdx][cornerIdx] = { x, y };
    positionHandle(frameIdx, cornerIdx);
    warpFrame(frameIdx);
  });
  const end = () => { if (active) { active = false; saveCorners(); } };
  handle.addEventListener("pointerup", end);
  handle.addEventListener("pointercancel", end);
}

// ============================================================
// Warps + corner handle positions
// ============================================================
const warpFrame = (i) => applyWarp(FRAMES[i].el, BASE_W, BASE_H, corners[i]);
const warpAll = () => FRAMES.forEach((_, i) => warpFrame(i));
function positionHandle(frameIdx, cornerIdx) {
  const p = corners[frameIdx][cornerIdx];
  const h = FRAMES[frameIdx].handles[cornerIdx];
  h.style.left = p.x + "px";
  h.style.top = p.y + "px";
}
const positionHandles = () =>
  FRAMES.forEach((_, i) => { for (let c = 0; c < 4; c++) positionHandle(i, c); });

function resetFrames() {
  corners = defaultCorners();
  saveCorners();
  warpAll();
  positionHandles();
  flashStatus("Reset video frames to default positions.");
}

// ============================================================
// Video activation
// ============================================================
function safePlay(v) {
  const p = v.play();
  if (p && p.catch) p.catch(() => {});
}

function setActive(idx) {
  activeIndex = idx;
  FRAMES.forEach((f, i) => {
    const v = f.video;
    if (i === idx) {
      // Active: play (looping) with sound; hide the thumbnail to reveal the video.
      f.el.className = "frame active";
      hideThumb(f);
      v.muted = false;
      safePlay(v);
    } else {
      // Inactive: pause, rewind to the start, mute, and show the thumbnail, so
      // next time this frame is triggered it plays again from the beginning.
      f.el.className = "frame idle";
      v.muted = true;
      v.pause();
      try { v.currentTime = 0; } catch (_) {}
      showThumb(f);
    }
  });
  updateStatus();
}

// Manually set the active frame (test keys / idle), keeping the tracker in sync.
function forceActive(idx) {
  if (tracker) tracker.setActiveFrame(idx);
  setActive(idx);
}

// ============================================================
// Hand tracker callback
// ============================================================
function onTrackerUpdate(payload) {
  if (payload.status !== undefined) {
    debugText.textContent = payload.status;
    return;
  }
  if (payload.frame !== undefined) {
    setActive(payload.frame); // null => idle
    debugText.textContent = "Active: " + (payload.frame === null ? "idle" : FRAME_NAMES[payload.frame]);
  }
}

// ============================================================
// Zone editor
// ============================================================
function syncZones() {
  if (tracker) tracker.setZones(zones);
  if (zoneEditorOpen && (!tracker || !tracker.running)) drawZonesStatic();
}
function commitZones() {
  saveZones();
  syncZones();
}

// Static fallback drawing for when the camera isn't running yet.
function drawZonesStatic() {
  const ctx = zoneCanvas.getContext("2d");
  ctx.fillStyle = "#15171f";
  ctx.fillRect(0, 0, zoneCanvas.width, zoneCanvas.height);
  ctx.fillStyle = "#7a8090";
  ctx.font = "16px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("Start the show to see the live camera here", zoneCanvas.width / 2, 22);
  drawZoneCircles(ctx, zoneCanvas.width, zoneCanvas.height, zones,
    FRAMES.map((f) => f.color), FRAMES.map((f) => f.label), activeIndex);
}

function renderZoneList() {
  zoneList.innerHTML = "";
  if (zones.length === 0) {
    const p = document.createElement("div");
    p.className = "zone-empty";
    p.textContent = "No zones yet — click “Add zone”.";
    zoneList.appendChild(p);
  }
  zones.forEach((z, i) => {
    const row = document.createElement("div");
    row.className = "zone-row";

    const num = document.createElement("span");
    num.className = "zone-num";
    num.textContent = i + 1 + ".";

    const sw = document.createElement("span");
    sw.className = "swatch";
    sw.style.background = FRAMES[z.frame].color;

    const sel = document.createElement("select");
    FRAMES.forEach((_, fi) => {
      const opt = document.createElement("option");
      opt.value = String(fi);
      opt.textContent = FRAME_NAMES[fi];
      if (fi === z.frame) opt.selected = true;
      sel.appendChild(opt);
    });
    sel.addEventListener("change", () => {
      z.frame = parseInt(sel.value, 10);
      sw.style.background = FRAMES[z.frame].color;
      commitZones();
      renderZoneHandles();
    });

    const del = document.createElement("button");
    del.className = "zone-del";
    del.textContent = "✕";
    del.title = "Delete this zone";
    del.addEventListener("click", () => {
      zones.splice(i, 1);
      commitZones();
      renderZoneList();
      renderZoneHandles();
    });

    row.append(num, sw, sel, del);
    zoneList.appendChild(row);
  });
}

function renderZoneHandles() {
  zoneHandles.innerHTML = "";
  zoneHandleEls = [];
  zones.forEach((z, i) => {
    const color = FRAMES[z.frame].color;

    const ch = document.createElement("div");
    ch.className = "zone-handle center";
    ch.style.borderColor = color;
    const tag = document.createElement("span");
    tag.className = "tag";
    tag.textContent = `${i + 1} ${FRAMES[z.frame].label}`;
    ch.appendChild(tag);
    zoneHandles.appendChild(ch);
    attachZoneCenterDrag(ch, i);

    const eh = document.createElement("div");
    eh.className = "zone-handle edge";
    eh.style.borderColor = color;
    zoneHandles.appendChild(eh);
    attachZoneEdgeDrag(eh, i);

    zoneHandleEls[i] = { ch, eh };
  });
  positionZoneHandles();
}

function positionZoneHandles() {
  zones.forEach((z, i) => {
    const els = zoneHandleEls[i];
    if (!els) return;
    els.ch.style.left = z.cx * 100 + "%";
    els.ch.style.top = z.cy * 100 + "%";
    els.eh.style.left = (z.cx + z.r) * 100 + "%";
    els.eh.style.top = z.cy * 100 + "%";
  });
}

function wrapFraction(e) {
  const rect = zoneCanvasWrap.getBoundingClientRect();
  return {
    fx: (e.clientX - rect.left) / rect.width,
    fy: (e.clientY - rect.top) / rect.height,
  };
}

function attachZoneCenterDrag(handle, i) {
  let active = false;
  handle.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    active = true;
    handle.setPointerCapture(e.pointerId);
  });
  handle.addEventListener("pointermove", (e) => {
    if (!active) return;
    const { fx, fy } = wrapFraction(e);
    zones[i].cx = clamp01(fx);
    zones[i].cy = clamp01(fy);
    positionZoneHandles();
    syncZones();
  });
  const end = () => { if (active) { active = false; commitZones(); } };
  handle.addEventListener("pointerup", end);
  handle.addEventListener("pointercancel", end);
}

function attachZoneEdgeDrag(handle, i) {
  let active = false;
  handle.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    active = true;
    handle.setPointerCapture(e.pointerId);
  });
  handle.addEventListener("pointermove", (e) => {
    if (!active) return;
    const { fx, fy } = wrapFraction(e);
    const dx = fx - zones[i].cx;
    const dy = (fy - zones[i].cy) * ZONE_ASPECT;
    zones[i].r = Math.max(MIN_R, Math.min(MAX_R, Math.hypot(dx, dy)));
    positionZoneHandles();
    syncZones();
  });
  const end = () => { if (active) { active = false; commitZones(); } };
  handle.addEventListener("pointerup", end);
  handle.addEventListener("pointercancel", end);
}

function openZoneEditor() {
  zoneEditorOpen = true;
  zoneEditor.classList.remove("hidden");
  if (tracker) tracker.setCanvas(zoneCanvas);
  renderZoneList();
  renderZoneHandles();
  refreshCameraList();
  if (!tracker || !tracker.running) drawZonesStatic();
  showControls();
}
function closeZoneEditor() {
  zoneEditorOpen = false;
  zoneEditor.classList.add("hidden");
  if (tracker) tracker.setCanvas(debugCanvas);
  commitZones();
}
function toggleZoneEditor() {
  if (zoneEditorOpen) closeZoneEditor();
  else openZoneEditor();
}

function addZone() {
  zones.push({ cx: 0.5, cy: 0.5, r: 0.12, frame: zones.length % FRAMES.length });
  commitZones();
  renderZoneList();
  renderZoneHandles();
}
function resetZones() {
  zones = defaultZones();
  commitZones();
  renderZoneList();
  renderZoneHandles();
  flashStatus("Reset zones to default.");
}

// ============================================================
// Calibration mode + status line
// ============================================================
let statusTimer = null;
function flashStatus(msg, persistent = false) {
  statusLine.textContent = msg;
  statusLine.classList.remove("hidden");
  clearTimeout(statusTimer);
  if (!persistent) statusTimer = setTimeout(() => statusLine.classList.add("hidden"), 1800);
}
function updateStatus() {
  if (document.body.classList.contains("calibrating")) {
    flashStatus(`CALIBRATING FRAMES — drag the colored dots onto your picture frames • Mirror: ${config.mirror ? "on" : "off"}`, true);
  }
}
function toggleCalibrate() {
  const on = document.body.classList.toggle("calibrating");
  if (on) updateStatus();
  else statusLine.classList.add("hidden");
  showControls();
}

// ============================================================
// Control bar (auto-hides; reappears on mouse move)
// ============================================================
let controlsTimer = null;
function showControls() {
  controlBar.classList.add("show");
  clearTimeout(controlsTimer);
  controlsTimer = setTimeout(() => {
    if (document.body.classList.contains("calibrating") || zoneEditorOpen) return;
    controlBar.classList.remove("show");
  }, 3500);
}

// ============================================================
// Start (a user click unlocks audio for the videos)
// ============================================================
async function start() {
  if (started) return;
  started = true;

  for (const f of FRAMES) {
    try {
      f.video.muted = true;
      await f.video.play();
      f.video.pause();
      f.video.currentTime = 0;
    } catch (_) {}
  }

  startScreen.classList.add("hidden");
  setActive(null);
  showControls();

  tracker = new HandTracker({
    onUpdate: onTrackerUpdate,
    debugCanvas: debugCanvas,
    mirror: config.mirror,
    zones: zones,
    cameraId: config.cameraId || null,
    frameColors: FRAMES.map((f) => f.color),
    frameLabels: FRAMES.map((f) => f.label),
  });
  tracker.start()
    .then(() => refreshCameraList())
    .catch((err) => {
      console.error(err);
      debugEl.classList.remove("hidden");
      debugText.textContent =
        "Hand tracking unavailable: " + (err && err.message ? err.message : err) +
        " — zone editing & keys 1-4 still work.";
    });
}

// ============================================================
// Camera selection (populates any registered <select> in sync)
// ============================================================
let cameraSelects = [];
function registerCameraSelect(sel) {
  if (!sel) return;
  cameraSelects.push(sel);
  sel.addEventListener("change", () => selectCamera(sel.value));
}
async function refreshCameraList() {
  if (!tracker || !tracker.running || cameraSelects.length === 0) return;
  let cams = [];
  try { cams = await tracker.listCameras(); } catch (_) {}
  const current = tracker.getCameraId() || "";
  cameraSelects.forEach((sel) => {
    sel.innerHTML = "";
    if (cams.length === 0) {
      const o = document.createElement("option");
      o.textContent = "(no cameras found)";
      sel.appendChild(o);
      return;
    }
    cams.forEach((cam, i) => {
      const o = document.createElement("option");
      o.value = cam.deviceId;
      o.textContent = cam.label || "Camera " + (i + 1);
      if (cam.deviceId === current) o.selected = true;
      sel.appendChild(o);
    });
  });
}
async function selectCamera(deviceId) {
  if (!tracker || !deviceId) return;
  config.cameraId = deviceId;
  saveConfig();
  try {
    await tracker.switchCamera(deviceId);
    flashStatus("Switched camera.");
  } catch (e) {
    flashStatus("Could not switch camera: " + e.message);
  }
  refreshCameraList();
}

// ============================================================
// Background layer (optional image or video that sits under the frames)
// Looks for background/background.(mp4|webm) first, then an image. If nothing
// is there, the background stays black.
// ============================================================
function setupBackground() {
  const bgVideo = document.getElementById("bgVideo");
  const bgImage = document.getElementById("bgImage");
  if (!bgVideo || !bgImage) return;

  const videoCandidates = ["background/background.mp4", "background/background.webm"];
  const imageCandidates = [
    "background/background.jpg", "background/background.png",
    "background/background.jpeg", "background/background.webp", "background/background.gif",
  ];

  function tryImage(list) {
    if (!list.length) return; // nothing found -> stays black
    const url = list.shift();
    bgImage.onload = () => { bgImage.style.display = "block"; };
    bgImage.onerror = () => tryImage(list);
    bgImage.src = url;
  }
  function tryVideo(list) {
    if (!list.length) { tryImage(imageCandidates); return; }
    const url = list.shift();
    bgVideo.onloadeddata = () => { bgVideo.style.display = "block"; bgVideo.play().catch(() => {}); };
    bgVideo.onerror = () => tryVideo(list);
    bgVideo.src = url;
    bgVideo.load();
  }
  tryVideo(videoCandidates);
}

// ============================================================
// Fullscreen
// ============================================================
function toggleFullscreen() {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
  else document.exitFullscreen().catch(() => {});
}

// ============================================================
// Export / import calibration (corners + zones + settings)
// ============================================================
function exportConfig() {
  const data = JSON.stringify({ corners, zones, config }, null, 2);
  const blob = new Blob([data], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "projection-calibration.json";
  a.click();
  URL.revokeObjectURL(a.href);
  flashStatus("Exported to projection-calibration.json");
}
function importConfigFile(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result);
      if (Array.isArray(data.corners)) { corners = data.corners; saveCorners(); }
      if (Array.isArray(data.zones) && data.zones.every(isZone)) { zones = data.zones; saveZones(); }
      if (data.config) { config = { ...config, ...data.config }; saveConfig(); }
      warpAll();
      positionHandles();
      if (tracker) { tracker.setMirror(config.mirror); tracker.setZones(zones); }
      if (zoneEditorOpen) { renderZoneList(); renderZoneHandles(); }
      flashStatus("Imported calibration.");
    } catch (e) {
      flashStatus("Import failed: " + e.message);
    }
  };
  reader.readAsText(file);
}

// ============================================================
// Keyboard controls
// ============================================================
function onKey(e) {
  switch (e.key.toLowerCase()) {
    case "f": toggleFullscreen(); break;
    case "c": toggleCalibrate(); break;
    case "z": toggleZoneEditor(); break;
    case "d": debugEl.classList.toggle("hidden"); break;
    case "m":
      config.mirror = !config.mirror;
      if (tracker) tracker.setMirror(config.mirror);
      saveConfig();
      flashStatus("Mirror: " + (config.mirror ? "on" : "off"));
      updateStatus();
      break;
    case "s": saveCorners(); saveConfig(); saveZones(); flashStatus("Saved."); break;
    case "r": resetFrames(); break;
    case "e": exportConfig(); break;
    case "i": importFile.click(); break;
    case "h": helpEl.classList.toggle("hidden"); break;
    case "0": forceActive(null); break;
    case "1": forceActive(0); break;
    case "2": forceActive(1); break;
    case "3": forceActive(2); break;
    case "4": forceActive(3); break;
  }
}

// ============================================================
// Init
// ============================================================
function bindControlBar() {
  const map = {
    btnCalibrate: toggleCalibrate,
    btnResetFrames: resetFrames,
    btnZones: openZoneEditor,
    btnFullscreen: toggleFullscreen,
    btnHelp: () => helpEl.classList.toggle("hidden"),
  };
  for (const [id, fn] of Object.entries(map)) {
    const el = document.getElementById(id);
    if (el) el.addEventListener("click", fn);
  }
  document.getElementById("zoneAddBtn").addEventListener("click", addZone);
  document.getElementById("zoneResetBtn").addEventListener("click", resetZones);
  document.getElementById("zoneDoneBtn").addEventListener("click", closeZoneEditor);
}

function init() {
  loadSaved();
  setupBackground();
  buildFrames();
  buildHandles();
  warpAll();
  setActive(null);

  startBtn.addEventListener("click", start);
  window.addEventListener("keydown", onKey);
  window.addEventListener("mousemove", showControls);
  importFile.addEventListener("change", (e) => {
    if (e.target.files[0]) importConfigFile(e.target.files[0]);
  });
  bindControlBar();

  registerCameraSelect(document.getElementById("debugCameraSelect"));
  registerCameraSelect(document.getElementById("zoneCameraSelect"));
  if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
    // Re-list cameras when one is plugged in or removed.
    navigator.mediaDevices.addEventListener("devicechange", refreshCameraList);
  }

  window.addEventListener("resize", () => { warpAll(); positionHandles(); });
}

init();
