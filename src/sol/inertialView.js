// In the helm view the camera follows position rather than yaw. Lead the
// ship slightly along its drift vector. Keep the orbital frame independent
// from the flip so the pilot can see what the counter-burn actually did.
import { attitude, rotateBody } from './balance.js'
const { min, max, hypot, PI, sin, cos, abs, sign } = Math
export function pilotView(plane, rig, focal) {
  const { rotate, g, h, w, bottom, top } = plane,
    a = g.ship
  const play = max(150, bottom - top)
  const course = g.mode === 'drift'
  const width = rotate ? 333 : 560,
    height = rotate ? 470 : 333
  const range = (focal * max(width / w, height / play, 128 / h)) / rig.zoom
  const t = max(0, min(1, hypot(a.vx, a.vy) / 100))
  const ahead = (course ? min(102, max(0, (g.job.x - a.x) * 0.27)) : 0) * (1 - 0.52 * t)
  const ratio = (course ? 0.46 : 0.59) * min(1, 168 / (hypot(a.vx, a.vy) || 1))
  const center = {
    x: a.x + (ahead + a.vx * ratio) / rig.zoom,
    y: a.y + (a.vy * ratio) / rig.zoom,
    z: a.z + 0.23 * a.vz,
  }
  return {
    range,
    center,
    yaw: (rotate ? -PI / 2 - 0.13 : -0.34) + rig.twist,
    tilt: min(1.501, max(0.18, (rotate ? 0.94 : 0.8) + rig.tilt)),
  }
}

// Draw each attitude jet from the nearest physical hull end. The force couple
// gives the nose and tail opposite exhausts. Linear translation fires both
// jets the same way. No main-engine glow is used to fake a side burn.
export function jets(a, t) {
  const pose = attitude(a, t)
  const grid = a.stats.grid
  const ends = grid
    ? a.sections
        .filter((q) => !q.lost)
        .reduce(
          ([front, back], q) => [
            !front || front.local[0] > q.local[0] ? q : front,
            !back || back.local[0] < q.local[0] ? q : back,
          ],
          [],
        )
    : null
  const power = a.stats.thrust || 1
  const slide = ((a.lateral || 0) / power) * 3.7
  const torque = a.torque || 0
  const reverse = max(0, (-(a.main || 0) / power) * 4)
  const lift = (a.lift || 0) / power
  const bursts = []
  for (const j of [-1, 1]) {
    const end = ends?.[j === -1 ? 0 : 1]
    const r = grid ? 0.398 / grid.span.length : 0.053
    const [x, y, z] = end?.local || [j * 0.356, 0, 0]
    const local = [x, y, z]
    const jet = (dir, level, h) => {
      if (level < 0.045) return
      const shift = rotateBody(
        local.map((v, i) => v + r * dir[i] + (h && i === 2 ? h : 0)),
        pose,
      )
      const at = { x: a.x + shift.x * a.d, y: a.y + shift.y * a.d, z: a.z + shift.z * a.d }
      bursts.push({ at, dir: rotateBody(dir, pose), strength: min(1, level) })
    }
    const yaw = slide - j * torque
    jet([0, 0, sign(yaw)], abs(yaw))
    const vertical = lift - j * (a.pitchJet || 0)
    jet([0, -sign(vertical), 0], abs(vertical))
    if (j === -1) for (const side of [-1, 1]) jet([-0.96, 0, 0.28 * side], reverse, r * 0.71 * side)
  }
  return bursts
}
