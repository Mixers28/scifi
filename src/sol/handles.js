// On short screens the toolbars overlay the projection. Nudge only covered
// handles. Guides, drops and clicks all use the adjusted centres.
export function clearHandles(markers, center, w, h, radius, controls) {
  const gap = radius + 3
  const occluded = (x, y) =>
    controls.some((b) => x > b.left - gap && x < b.right + gap && y > b.top - gap && y < b.bottom + gap)
  // Circular markers still have rectangular touch bounds, including near
  // diagonal neighbors. Resolve these before displaying drop targets.
  const overlap = (p, x, y) =>
    markers.some((q) => q !== p && Math.abs(q.x - x) < radius * 2 + 2 && Math.abs(q.y - y) < radius * 2 + 2)
  const blocked = (p, x, y) =>
    occluded(x, y) || Math.hypot(x - center.x, y - center.y) < gap * 1.9 || overlap(p, x, y)
  for (const p of markers) {
    if (!occluded(p.x, p.y) && !overlap(p, p.x, p.y)) continue
    // Probe nearby positions first and never move the marker outside the stage.
    const step = 4
    search: for (let d = step; d <= Math.max(w, h); d += step) {
      for (let n = -d; n <= d; n += step) {
        for (const [x, y] of [
          [p.x + n, p.y + d],
          [p.x + n, p.y - d],
          [p.x - d, p.y + n],
          [p.x + d, p.y + n],
        ]) {
          if (x >= gap && x <= w - gap && y >= gap && y <= h - gap && !blocked(p, x, y)) {
            p.x = x
            p.y = y
            break search
          }
        }
      }
    }
  }
}
