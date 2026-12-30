// Tactical units relative to the lead contact. Reused for the rendered
// formation in the orbital plot and the actual encounter deployment.
export const groups = [
  [],
  ['dart', 'dart', 'skiff'],
  ['dart', 'skiff', 'dart', 'skiff'],
  ['frigate', 'dart', 'skiff', 'dart'],
  ['cruiser', 'skiff', 'dart', 'dart', 'skiff'],
  ['cruiser', 'frigate', 'skiff', 'dart', 'skiff', 'dart'],
  ['cruiser', 'frigate', 'frigate', 'skiff', 'skiff', 'dart'],
  ['archon', 'frigate', 'cruiser', 'skiff', 'skiff', 'dart', 'dart'],
  ['archon', 'archon', 'cruiser', 'skiff', 'frigate', 'skiff', 'frigate'],
]
const slots = [
  [0, 0, 0],
  [52, -177, 63],
  [87, 167, -39],
  [-99, 101, -86],
  [203, -208, -48],
  [-101, -110, 98],
  [204, 36, 55],
]
export function slot(i, rear) {
  const [x, y, z] = slots[i]
  return { x: rear ? x : -x, y, z }
}
