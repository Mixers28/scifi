// Calypso II adds an alternate structural path. Both assemblies run through
// the same yard checks and cut solver as a hand-built ship.
import { cell, decode, gridFit } from './grid.js'
import { showcase } from './ships.js'
export const braced = gridFit({ ...showcase[0], name: 'Calypso II' }, [
  ...decode(showcase[0].grid),
  cell('truss', 0, 0, 1, 4),
  cell('truss', 1, 0, 1, 1),
])
