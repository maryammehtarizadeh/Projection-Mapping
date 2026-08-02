// ============================================================
// hands.js — Webcam + MediaPipe hand tracking + zone detection
//
// Loads MediaPipe Tasks Vision (HandLandmarker) from a CDN, runs it on
// the webcam each frame, and reports which video frame should be active
// based on user-defined CIRCULAR zones drawn on the camera view.
//
// A zone = { cx, cy, r, frame }
//   cx, cy : circle center, normalized 0..1 of the camera view
//   r      : radius, normalized as a fraction of the view WIDTH
//   frame  : index of the video frame this zone triggers (0..3)
// Multiple zones may point at the same frame. Outside every zone = idle.
//
// ---- Running offline -------------------------------------------------
// The three URLs below are fetched from public CDNs on first run. To run
// with no internet, download them once and point these at local copies:
//   1) the import URL (vision_bundle.mjs)
//   2) FilesetResolver.forVisionTasks(...) wasm folder
//   3) modelAssetPath (hand_landmarker.task)
// ============================================================

import { resolveFrame } from "./zones.js";

// MediaPipe Tasks Vision is loaded LAZILY (dynamic import) inside start(), not at
// the top of the file. That way, if the CDN is blocked/offline, only hand
// tracking is affected — the rest of the app (Start, calibration, zone editor,
// video playback) still loads and runs.
const MEDIAPIPE_URL =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs";

const DEFAULT_PALETTE = ["#e74c3c", "#2ecc71", "#3498db", "#f1c40f"];

export class HandTracker {
  constructor(options = {}) {
    this.onUpdate = options.onUpdate || (() => {});
    this.setCanvas(options.debugCanvas || null);

    this.mirror = options.mirror ?? true;        // selfie view by default
    this.switchDelayMs = options.switchDelayMs ?? 160; // debounce when hand moves
    this.idleMs = options.idleMs ?? 900;          // no-hand timeout -> idle
    this.cameraId = options.cameraId || null;     // chosen webcam deviceId (null = default)

    this.zones = options.zones || [];             // [{cx,cy,r,frame}]
    this.frameColors = options.frameColors || DEFAULT_PALETTE;
    this.frameLabels = options.frameLabels || ["TL", "TR", "BL", "BR"];

    // Camera aspect (height/width). Updated once the webcam is known.
    this.aspect = 480 / 640;

    this.video = document.createElement("video");
    this.video.autoplay = true;
    this.video.playsInline = true;
    this.video.muted = true;

    this.landmarker = null;
    this.running = false;
    this.lastVideoTime = -1;
    this.lastHandPos = null;        // reused for drawing between detections

    // Active-frame state machine
    this.activeFrame = null;        // currently reported frame (or null = idle)
    this.candidate = null;          // frame we're waiting to confirm
    this.candidateSince = 0;
    this.lastHandSeen = 0;
  }

  /** Load the model and start the webcam. Returns when both are ready. */
  async start() {
    const status = (msg) => this.onUpdate({ status: msg });

    status("Loading hand-tracking model…");
    const { HandLandmarker, FilesetResolver } = await import(MEDIAPIPE_URL);
    const vision = await FilesetResolver.forVisionTasks(
      "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"
    );
    this.landmarker = await HandLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath:
          "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
        delegate: "GPU",
      },
      runningMode: "VIDEO",
      numHands: 1,
    });

    status("Starting webcam…");
    const stream = await this._getStream(this.cameraId);
    this._attachStream(stream);
    await new Promise((res) => (this.video.onloadedmetadata = res));
    await this.video.play();
    if (this.video.videoWidth) {
      this.aspect = this.video.videoHeight / this.video.videoWidth;
    }

    this.running = true;
    status("Tracking.");
    requestAnimationFrame(() => this.loop());
  }

  setMirror(v) { this.mirror = v; }
  setZones(zones) { this.zones = zones; }

  // ---- Camera selection ------------------------------------------------
  getCameraId() { return this.cameraId; }

  // List available video input devices (labels need camera permission first).
  async listCameras() {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((d) => d.kind === "videoinput");
  }

  // Open a stream for a specific camera, falling back to the default if the
  // requested camera isn't available (e.g. it was unplugged).
  async _getStream(deviceId) {
    const base = { width: 640, height: 480 };
    if (deviceId) {
      try {
        return await navigator.mediaDevices.getUserMedia({
          video: { ...base, deviceId: { exact: deviceId } },
          audio: false,
        });
      } catch (_) {
        /* requested camera unavailable — fall back to default below */
      }
    }
    return await navigator.mediaDevices.getUserMedia({ video: base, audio: false });
  }

  _attachStream(stream) {
    this.video.srcObject = stream;
    const track = stream.getVideoTracks()[0];
    if (track && track.getSettings) {
      const s = track.getSettings();
      if (s.deviceId) this.cameraId = s.deviceId; // record the camera actually in use
    }
  }

  // Switch to a different camera live (stops the old one first).
  async switchCamera(deviceId) {
    if (this.video.srcObject) this.video.srcObject.getTracks().forEach((t) => t.stop());
    const stream = await this._getStream(deviceId);
    this._attachStream(stream);
    await this.video.play();
    if (this.video.videoWidth) this.aspect = this.video.videoHeight / this.video.videoWidth;
  }

  /** Switch which canvas the debug view draws onto (small overlay vs editor). */
  setCanvas(canvas) {
    this.debugCanvas = canvas || null;
    this.ctx = this.debugCanvas ? this.debugCanvas.getContext("2d") : null;
  }

  loop() {
    if (!this.running) return;
    const now = performance.now();

    if (this.video.currentTime !== this.lastVideoTime) {
      this.lastVideoTime = this.video.currentTime;
      const result = this.landmarker.detectForVideo(this.video, now);

      if (result.landmarks && result.landmarks.length > 0) {
        const lm = result.landmarks[0];
        // Palm center (landmark 9 = middle-finger base) as the hand position.
        const px = lm[9].x;
        const py = lm[9].y;
        const x = this.mirror ? 1 - px : px; // match the mirrored preview
        this.lastHandPos = { x, y: py, landmarks: lm };
        this.lastHandSeen = now;
      } else {
        this.lastHandPos = null;
      }
    }

    this.updateActiveFrame(this.lastHandPos, now);
    if (this.ctx) this.drawDebug(this.lastHandPos);

    requestAnimationFrame(() => this.loop());
  }

  // Latching activation: putting a hand in a zone makes that frame active and it
  // STAYS active (even after the hand leaves) until a DIFFERENT zone is entered.
  // The hand never turns playback off by itself.
  updateActiveFrame(handPos, now) {
    const target = handPos
      ? resolveFrame(this.zones, handPos, this.activeFrame, this.aspect)
      : null;

    // Hand absent, or outside every zone: keep whatever is currently playing.
    if (target === null || target === this.activeFrame) {
      this.candidate = null;
      return;
    }

    // Hand is inside a different zone: debounce briefly, then latch onto it.
    if (this.candidate !== target) {
      this.candidate = target;
      this.candidateSince = now;
    } else if (now - this.candidateSince >= this.switchDelayMs) {
      this.activeFrame = target;
      this.candidate = null;
      this.emit(handPos);
    }
  }

  // Let the app force the active frame (manual test keys / idle reset) while
  // keeping the tracker in sync, so re-entering that zone still re-triggers it.
  setActiveFrame(idx) {
    this.activeFrame = idx;
    this.candidate = null;
  }

  emit(handPos) {
    this.onUpdate({ frame: this.activeFrame, handPresent: !!handPos });
  }

  // Draw the webcam + the zone circles + the hand dot (for debug & the editor).
  drawDebug(handPos) {
    const c = this.debugCanvas;
    const ctx = this.ctx;
    ctx.save();
    ctx.clearRect(0, 0, c.width, c.height);

    // Mirror the preview to match a selfie view if mirroring is on.
    if (this.mirror) {
      ctx.translate(c.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(this.video, 0, 0, c.width, c.height);
    ctx.restore();

    drawZoneCircles(ctx, c.width, c.height, this.zones, this.frameColors, this.frameLabels, this.activeFrame);

    // Hand dot (handPos.x is already mirror-adjusted, matching the preview)
    if (handPos) {
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = "#000";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(handPos.x * c.width, handPos.y * c.height, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }
}

// Shared circle renderer, also used by the editor's static (camera-off) fallback.
export function drawZoneCircles(ctx, W, H, zones, colors, labels, activeFrame) {
  zones.forEach((z) => {
    const color = colors[z.frame] || "#fff";
    const x = z.cx * W;
    const y = z.cy * H;
    const r = z.r * W; // radius is a fraction of width => true circle on a 4:3 canvas
    const isActive = z.frame === activeFrame;

    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = isActive ? hexToRgba(color, 0.35) : hexToRgba(color, 0.12);
    ctx.fill();
    ctx.lineWidth = isActive ? 4 : 2.5;
    ctx.strokeStyle = color;
    ctx.stroke();

    ctx.fillStyle = "#fff";
    ctx.font = "bold 16px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(labels[z.frame] ?? String(z.frame), x, y);
  });
}

function hexToRgba(hex, a) {
  const h = hex.replace("#", "");
  const r = parseInt(h.substring(0, 2), 16);
  const g = parseInt(h.substring(2, 4), 16);
  const b = parseInt(h.substring(4, 6), 16);
  return `rgba(${r},${g},${b},${a})`;
}
