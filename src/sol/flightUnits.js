// Lengths and velocities stay in the physical frame used for the approach.
// Tiny bodies need metres on the HUD. Keep that unit fixed as we cross zero.
export function lengthUnit(g) {
  return g.orbit ? (g.orbit.frame.km < 0.025 ? 'm' : 'km') : 'u'
}
export function flightDistance(g, d) {
  if (!g.orbit) return Math.round(d)
  return Math.round(d * g.orbit.frame.km * (lengthUnit(g) === 'm' ? 1000 : 1))
}
export function rangeText(g, d) {
  return flightDistance(g, d) + ' ' + lengthUnit(g)
}
export function flightSpeed(g, v, precision = 0) {
  if (!g.orbit) return v.toFixed(precision) + ' u/s'
  const { km, seconds } = g.orbit.frame
  const speed = (v * km) / seconds
  // A normal encounter at Bennu crosses the plane at a few millimetres
  // per second. Keep that motion visible on the same scale as its plot.
  if (km < 0.0001 && speed < 0.0001) return (speed * 1000).toFixed(4) + ' m/s'
  if (speed < 0.1) return (speed * 1000).toFixed(speed < 0.001 ? 2 : speed < 0.01 ? 1 : 0) + ' m/s'
  return speed.toFixed(speed >= 10 ? 1 : 2) + ' km/s'
}
