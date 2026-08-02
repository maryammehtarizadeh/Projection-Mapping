// ============================================================
// zones.js — Pure geometry for circular hand-detection zones.
//
// Kept free of any browser/CDN imports so it can be unit-tested directly.
// A zone = { cx, cy, r, frame } (see hands.js for the full description).
// ============================================================

// Is a normalized point inside a circular zone? `aspect` (= viewHeight/viewWidth)
// keeps the zone a true circle on the non-square camera view.
export function inZone(x, y, z, aspect) {
  const dx = x - z.cx;
  const dy = (y - z.cy) * aspect;
  return dx * dx + dy * dy <= z.r * z.r;
}

// Which frame should a present hand trigger? Returns a frame index or null.
//   • sticky: if the currently-active frame still has a zone under the hand,
//     keep it (reduces flicker at overlaps/edges);
//   • otherwise the smallest (most specific) containing zone wins;
//   • if the hand is inside no zone, returns null (idle).
export function resolveFrame(zones, hp, activeFrame, aspect) {
  const containing = zones.filter((z) => inZone(hp.x, hp.y, z, aspect));
  if (containing.length === 0) return null;
  if (activeFrame !== null && containing.some((z) => z.frame === activeFrame)) {
    return activeFrame;
  }
  let best = containing[0];
  for (const z of containing) if (z.r < best.r) best = z;
  return best.frame;
}
