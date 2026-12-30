// Both the hull builder and contact solver use the same local hardpoints.
// Each entry gives x, distance from spine, width, length, leaves, tilt, rows.
export const stockArrays = [
  [[-10.5, 9.5, 24, 29, 3, 0, 5]],
  [
    [26.4, 9.7, 13, 18, 2, 0.58, 3],
    [-25, 7.7, 8, 12, 2, 0.58, 3],
  ],
  [
    [-36, 9, 18, 30, 3, 0.48, 5],
    [38, 9, 18, 30, 3, 0.48, 5],
  ],
  [[9.5, 18.6, 26, 22, 3, 0.09, 4]],
]

export function deployPanels(kind, panel, [x, z, w, len, n = 3, tilt = 0, rows = 4]) {
  if (kind === 'solar') panel(x, z, w, len, n, tilt, rows)
  if (kind === 'slim') panel(x, z, w * 0.72, len * 0.65, 2, tilt + 0.21, 3)
  if (kind === 'double')
    for (const side of [-1, 1]) panel(x, z, w * 0.88, len * 0.95, n, tilt * 0.3 + side * 0.48, rows)
}
