// This camera observes the actual craft, projectiles and fragments in world
// space. Keep the last impact in frame briefly after an automatic retarget.
export function tracked(rig) {
  if (rig.flier) return rig.chase(rig)
  if (!rig.watch) return null
  const p = rig.overlay,
    g = p.g
  const old = rig.subject
  if (old !== g.target && old && (!old.hp || old.captured)) {
    rig.linger ??= g.elapsed
  }
  if (!old || (g.target && (rig.linger == null || g.elapsed - rig.linger >= 1.25))) {
    rig.subject = g.target
    rig.linger = null
  }
  const ship = rig.subject
  if (!ship) return null
  const tilt = Math.min(1.535, Math.max(0.046, 0.57 + rig.tilt))
  const span = Math.min(p.w * 0.69, (p.bottom - p.top) * 0.63)
  const zoom = Math.min(1.77, rig.zoom)
  return { ship, heading: -0.485 + rig.twist, tilt, diameter: Math.max(84, span) * zoom }
}
