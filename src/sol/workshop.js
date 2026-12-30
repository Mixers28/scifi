// The optional practice yard uses a normal earned late-game checkpoint and
// its own storage. The eight examples are read-only, keeping all personal
// blueprint slots free. Import or reset affects this profile only.
import { readDraftRoute } from './impact.js'
import { braced } from './brace.js'
import wingAfter from '../../examples/wing/after.json'
import wingBefore from '../../examples/wing/before.json'
import disabled from '../../examples/recovery/adrift.json'
import neptune from '../../examples/07-Shipyard.json'
import { readSave } from './campaign.js'
import { fromPlan, sameFit, newGrid } from './yard.js'
import { patterns as designs, deckPlans } from './ships.js'
import { fleet } from '../fleet.js'

export const workshopKey = 'ov-sol-workshop-v1'
export let pilotDrill =
  typeof location !== 'undefined' && ['#rescue-drill', '#rescue-flight'].includes(location.hash)
export const pilotDrillKey = 'ov-sol-pilot-drill-v1'
export let wingDrill = typeof location !== 'undefined' && location.hash === '#wing-drill'
export let drillActive =
  pilotDrill || wingDrill || (typeof location !== 'undefined' && location.hash === '#recovery')
export const drillName = () => (pilotDrill ? 'Rescue drill' : wingDrill ? 'Wing drill' : 'Recovery drill')
export const drillKey = 'ov-sol-drill-v1'
export const wingDrillKey = 'ov-sol-wing-drill-v1'
export const approachSeed = () => readSave(JSON.stringify(wingBefore))
export function drillSeed() {
  return readSave(JSON.stringify(wingDrill || pilotDrill ? wingAfter : disabled))
}
export function changeDrill(wing = false, pilot = false) {
  drillActive = !drillActive
  wingDrill = drillActive && wing
  pilotDrill = drillActive && pilot
  try {
    history.replaceState(
      null,
      '',
      drillActive
        ? pilotDrill
          ? '#rescue-drill'
          : wingDrill
            ? '#wing-drill'
            : '#recovery'
        : location.pathname + location.search,
    )
  } catch {}
}
const samples = neptune.yard.plans
export let workshopActive = typeof location !== 'undefined' && /^#workshop(?:$|\/)/i.test(location.hash)
export function changeProfile() {
  workshopActive = !workshopActive
  // Switching is in-memory even where the browser restricts file storage.
  // Record the active profile for refresh without navigating away.
  try {
    history.replaceState(null, '', workshopActive ? '#workshop' : location.pathname + location.search)
  } catch {}
}

export function workshopSeed() {
  const campaign = readSave(JSON.stringify(neptune))
  delete campaign.yard
  return campaign
}
export function workshopEntry(s) {
  const requested = location.hash.split('/')[1]?.toLowerCase()
  if (requested === 'plan') {
    const plan = readDraftRoute(location.hash)
    return { id: null, fit: plan ? fromPlan(s, null, plan) : newGrid(s) }
  }
  if (requested === 'plans') return { id: null, fit: newGrid(s), library: true }
  if (requested === 'build') return { id: null, fit: newGrid(s) }
  if (requested === 'new') return { id: null }
  const plan =
    requested === 'calypso-ii'
      ? braced
      : [...samples, ...designs, ...deckPlans].find((f) => requested === f.name.toLowerCase())
  const fresh = s.here === neptune.here && s.day === neptune.day && !s.yard
  if (!plan && !fresh) return { id: s.hull }
  return { id: null, fit: fromPlan(s, null, plan || samples[0]) }
}
export function workshopDesign(i) {
  return samples[Number(i || 0)]
}
export const untouchedExample = (s, fit) => samples.some((f) => sameFit(fit, fromPlan(s, null, f)))
export function workshopLibrary() {
  const cards = samples
    .map((f, i) => {
      const name = f.name,
        frame = fleet[f.frame]
      return `<button type="button" data-yd="${i ? `sample:${i}` : 'sample'}" aria-label="Load ${name} as a new draft"><img src="${assets['plan_' + name.toLowerCase()]}" alt=""><span><strong>${name}</strong><small>${frame.name} · ${frame.length} m</small><em>Try design ↗</em></span></button>`
    })
    .join('')
  return `<div class="shopLibrary" aria-label="Example designs"><header><strong>Example designs</strong><small>Opens a new draft</small></header><div>${cards}</div></div>`
}
