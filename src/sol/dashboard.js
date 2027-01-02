import { condition, hullPercent, needed, wounded } from './integrity.js'
import { stranded, barred, port, interceptBlocker } from './recovery.js'
import { workshopActive, drillActive, drillName } from './workshop.js'
import { icon, insignia } from '../icons.js'
import { pad, number } from '../fleet.js'
import { shipName, spare, salvageParts } from './yard.js'
import { portrait } from './blueprint.js'
import { q } from '../intro.js'
import { enabled } from '../sound.js'
import { byId, sites, region, campaign, techs } from './atlas.js'
import {
  gate,
  gateHint,
  clear,
  hostile,
  raid,
  availableTech,
  availableSalvage,
  blocked,
  production,
  weekly,
  drive,
  objective,
  route,
  distance,
  date,
  encounter,
  done,
  BASE_COST,
  yieldRange,
} from './campaign.js'
import { assigned, airSummary } from './airCondition.js'
import { chartView, markerStatus, picture } from './chart.js'

export const cmd = (action, label, ic, cls = '', attrs = '') =>
  `<button data-cmd="${action}" class="${cls}" ${attrs}>${ic ? icon(ic, 19) : ''}<span>${label}</span></button>`
export function wingNotice(s) {
  const distress = s.pilots?.filter((row) => row[6]) || []
  const rescue = distress.length
    ? cmd(
        'pilots',
        'Pilot SOS · ' + distress.length,
        'beacon',
        'dcNotice prAlert',
        'title="Open Pilots to recover survivors [P]"',
      )
    : ''
  if (!s.airDamage) return rescue
  const pending = s.owned.flatMap((id) => (s.airDamage[id] ? assigned(s, id) : []))
  const { damaged, lost } = airSummary(pending)
  return (
    rescue +
    cmd(
      'wingService',
      'Wing service · ' + (damaged + lost),
      'strike',
      'dcNotice wbAlert',
      'title="Air wing · ' + damaged + ' damaged · ' + lost + ' lost"',
    )
  )
}
export const damageNotice = (s, id, cls = '') => {
  if (!s.damage) return ''
  const ids = wounded(s)
  const target = id ?? stranded(s) ?? (condition(s) ? s.hull : ids[0])
  if (!condition(s, target)) return ''
  const n = needed(s, target)
  const flag = hullPercent(s, target)
  return cmd(
    'repairs:' + target,
    'Damage control' +
      (ids.length > 1 && id == null
        ? ' · ' + ids.length + ' ships'
        : ' · ' +
          (!flag ? 'Derelict' : n ? n + ' missing' : flag === 100 ? 'Systems hit' : flag + '% hull')),
    'repair',
    'dcNotice ' + cls,
    'title="Inspect the fleet, send repair drones or request a tow [D]"',
  )
}

export const control = (action, title, ic, cls = '') =>
  `<button class="solIcon ${cls}" title="${title}" aria-label="${title}" data-cmd="${action}">${icon(ic, 21)}</button>`
export const launch = (action, title, ic = 'go', attrs = '') =>
  `<button class="primary solLaunch" data-cmd="${action}" ${attrs}><span>${title}</span>${icon(ic, 21)}</button>`
export const textSafe = (text) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
export const amounts = ([a, b], s) =>
  `<span class="amounts"><span class="${s && s.alloy < a ? 'danger' : ''}">${icon('alloy', 16)} ${number(a)}</span>${b ? `<span class="${s && s.cores < b ? 'danger' : 'violet'}">${icon('core', 16)} ${number(b)}</span>` : ''}</span>`
export const shipTag = (s) => shipName(s)
export const echo = (tag, text) => `<p class="solNote"><strong>${tag}</strong> ${text}</p>`
export const mapView = `
<div id="sol" class="sol">
 <section id="strategy">
  ${chartView}
  <div id="orrery" role="region" aria-label="Three-dimensional orbit map. Drag to rotate and pinch to zoom. Use the arrow keys or Destinations to select a site." hidden></div>
  <header id="solHead">
   <div class="wordmark">${insignia}<div>Orbital <span id="profileTitle">${drillActive ? drillName() : workshopActive ? 'Workshop' : 'Vanguard'}</span></div></div>
   <div class="solTabs">
    ${cmd('overview', 'System', 'system', 'active')}
    ${cmd('fleet', 'Fleet', 'ship')}
    ${cmd('yard', 'Shipyard', 'yard', 'dockLink', 'title="Build and refit ships [Y]"')}
    ${cmd('lab', 'Research', 'tech')}
    ${cmd('journal', 'Log', 'bookLog')}
   </div>
   <div class="solTools">
    ${cmd('skirmish', 'Skirmish', 'battle', 'skirmishLink')}
    <i></i>
    ${control('help', 'Flight manual', 'help')}
    ${control('audio', 'Mute sound (M)', 'sound')}
    ${control('menu', 'Campaign menu', 'menu')}
   </div>
  </header>
  <div id="chartBar">
   <div id="resources"></div>
   <div id="mapKeys">
    ${cmd('atlas', 'Destinations', 'destination', 'chartList', 'aria-label="Destinations" title="All destinations"')}
    <i></i>
    ${cmd('orbits', '3D', null, 'solIcon', 'id="orbitToggle" title="Show 3D orbits [O]" aria-label="Show 3D orbits [O]" aria-pressed="false"')}
    ${control('zoomOut', 'Zoom out', 'minus')}
    ${control('zoomIn', 'Zoom in', 'plus')}
    ${control('locate', 'Locate flagship', 'locate')}
   </div>
  </div>
  <div id="campaignAlerts"></div>
  <section id="commandDeck">
    <article id="briefing" aria-live="polite"></article>
    <div id="neighborhood"></div>
    <button id="flagship" data-cmd="inspect" aria-label="Inspect flagship in 3D" title="Inspect flagship in 3D [V]"><img alt="" id="flagImage"/><div id="flagName"></div></button>
  </section>
  <section id="flightInfo" hidden></section>
  <div id="saveWarning" role="status" hidden></div>
 </section>
 <section id="sortie" hidden></section>
 <section id="orbital" aria-label="Orbital navigation" hidden></section>
 <section id="ringFlight" aria-label="Into the Rings" hidden></section>
 <div role="status" id="solToast" hidden></div>
 <dialog id="solDialog" aria-labelledby="modalHeading"><section id="solPanel"></section></dialog>
 <input type="file" id="importSave" accept=".json,application/json" hidden>
</div>`

export function audioIcons() {
  const title = enabled ? 'Mute sound (M)' : 'Enable sound (M)'
  for (const el of document.querySelectorAll('#sol [data-cmd=audio]')) {
    el.title = title
    el.setAttribute('aria-label', title)
    el.innerHTML = icon(enabled ? 'sound' : 'muted', 21)
  }
}
function nextAction(s) {
  const g = objective(s)
  if (g.kind === 'explore') return ['atlas', 'Explore', 'system']
  if (g.kind === 'research') return ['next', techs[g.project].name, 'tech']
  return ['next', byId[g.id].name, 'go']
}
export function interceptAction(s) {
  const id = interceptBlocker(s)
  return id == null ? ['flank', 'Intercept', 'orbit'] : ['repairs:' + id, 'Repair to intercept', 'repair']
}
export function sideAction(s, id) {
  const n = byId[id]
  if (availableSalvage(s, id)) return ['salvage', 'Salvage wreckage', 'salvage']
  if (hostile(s, id) || raid(s, id)) return ['fight', 'Engage hostiles', 'go']
  if (n.ore) return ['extract', 'Start mining', 'mine']
  if (n.fight) return ['fight', 'Sector patrol', 'battle']
  return ['local', 'Local flight', 'ship']
}
function summary(s, id, fast) {
  const n = byId[id],
    here = s.here === id
  const mission = campaign.indexOf(id)
  const lock = gate(s, id),
    debris = availableSalvage(s, id)
  const g = objective(s),
    enemy = raid(s, id)
  const story = mission !== -1 && !clear(s, id)
  let tag = n.kind,
    title = n.name,
    desc = n.desc
  let primary,
    other = null,
    foot = '',
    badge = ''
  if (!here) {
    tag = n.kind
    if (debris && s.wreck[id])
      desc =
        'The wreck field still holds ' +
        debris[0] +
        ' alloy and ' +
        debris[1] +
        ' alien cores.' +
        (s.crates?.[id]
          ? ' Intact modules await collection.'
          : ' Send recovery drones or dock with a wreck.')
    else if (clear(s, id) && n.after) desc = n.after
    if (enemy)
      desc = blocked(s, id)
        ? 'The blockade has halted production. Clear the raiders from orbit.'
        : 'Enemy ships are inbound. Intercept before ' +
          date(enemy.eta) +
          ' to keep local operations running.'
    if (lock) {
      badge = `<span class="lockedBadge">${icon('lock', 14)} Out of range</span>`
      primary =
        lock[0] === 'tech'
          ? ['lab:' + lock[1], gateHint(lock), 'tech']
          : ['select:' + lock[1], gateHint(lock), 'locate']
    } else {
      const path = route(s, id)
      badge = `<span>${distance(path.au)} <b>·</b> ${fast ? path.quick : path.days} days</span>`
      primary = ['fly', 'Set course', 'go']
      other = ['travelMode', fast ? 'Fast · ' + path.cost : 'Plot course', 'orbit']
    }
  } else if (debris) {
    tag = n.name + '  /  Recovery'
    title = s.wreck[id] ? 'Wreck field' : n.name
    desc = `Recover ${debris[0]} alloy and ${debris[1]} alien core${debris[1] === 1 ? '' : 's'}. Dock with the wreck for extra cargo or send your drones.`
    if (s.crates?.[id])
      desc =
        'Recover ' +
        debris[0] +
        ' alloy, ' +
        debris[1] +
        ' alien cores and ' +
        Object.values(s.crates[id]).reduce((n, c) => n + c, 0) +
        ' intact modules. Fly salvage for bonus cargo.'
    primary = ['salvage', 'Fly salvage', 'go']
    other = ['recover', 'Send drones', 'drone']
  } else if (enemy || hostile(s, id)) {
    tag =
      (story ? 'Mission ' + pad(mission + 1) : enemy ? 'Incursion' : 'Side mission') +
      '  /  ' +
      n.name +
      ' orbit'
    title = encounter(s).title
    if (enemy)
      desc = 'Interdict the raiders to protect this outpost and recover alien cores from their ships.'
    primary = ['fight', 'Engage hostiles', 'go']
    other = interceptAction(s)
    foot = control(
      story ? 'planAttack' : 'intel',
      story ? 'Plan attack' : 'Battle intel',
      story ? 'crosshair' : 'recon',
      'vf-options',
    )
  } else if (n.ore) {
    tag = n.kind
    const [low, high] = yieldRange(s, id)
    desc = `${n.ore} · Refine ${low}–${high} alloy per mining run. ${s.bases.includes(id) ? 'Your outpost produces ' + production(s, id) + ' alloy every week.' : s.mined[id] ? 'Build an automated mine for weekly income.' : 'Pilot the carrier or dispatch drones for a basic yield.'}`
    primary = ['extract', 'Start mining', 'mine']
    if (!s.mined[id]) other = ['autoMine', 'Send drones', 'drone']
    else if (!s.bases.includes(id)) other = ['buildInfo', 'Build mine', 'base']
    else other = ['local', 'Site actions', 'plus']
  } else {
    title = done(s) && id === 'neptune' ? 'Earth is safe' : n.name
    tag = clear(s, id) ? 'Orbit secured  /  ' + n.kind : n.kind
    desc = n.after || n.desc
    const [act, label, ic] = nextAction(s)
    primary =
      act === 'next' && g.kind === 'research'
        ? ['next', 'Research', 'tech']
        : act === 'next' && g.id !== id
          ? ['next', 'Plot to ' + label, ic]
          : act === 'atlas'
            ? [act, label, ic]
            : ['atlas', 'Destinations', 'destination']
    other = n.fight ? ['fight', 'Patrol', 'battle'] : ['local', 'Local flight', 'ship']
  }
  const lostDrive = stranded(s)
  if (!here && !lock && lostDrive != null) {
    const lost = shipName(s, lostDrive)
    desc =
      lost +
      ' needs a working drive to travel with the fleet.' +
      (port(s) ? ' Replace the missing sections in drydock.' : ' Request a tow to a shipyard.')
    primary = ['repairs:' + lostDrive, port(s) ? 'Open drydock' : 'Request tow', 'repair']
    other = ['fleet', 'Fleet', 'ship']
    badge = ''
  } else if (here && ['fight', 'salvage', 'extract'].includes(primary[0]) && barred(s, primary[0])) {
    primary = ['repairs', 'Damage control', 'repair']
    desc = shipName(s) + ' needs service. Repair the ship or choose another flagship from Fleet.'
    if (!debris) other = ['fleet', 'Fleet', 'ship']
  } else if (here && primary[0] === 'fight' && lostDrive != null) {
    desc = shipName(s, lostDrive) + ' needs repairs to intercept. You can still defend this orbit.'
    primary[1] = 'Fight here'
    other[1] = port(s) ? 'Repair ship' : 'Request tow'
  }
  if (here && primary[0] !== 'repairs' && !foot && other?.[0] === 'fight') {
    const [action, label, ic] = interceptAction(s)
    foot = control(action, label + ' [I]', ic, 'vf-options')
  }
  return `<div class="missionTag eyebrow bars">${tag}${badge}</div>
    <h1 class="${title.length > 14 ? 'long' : ''}">${title}</h1>
    <p>${desc}</p>
    <div class="missionActions">${launch(...primary)}${other ? cmd(...other, 'solAlt') : ''}${foot}</div>`
}

function nearby(s, id) {
  const n = byId[id]
  let neighbors = sites.filter((o) => o.group === n.group)
  if (n.group === 'earth' || n.group === 'bennu')
    neighbors = ['earth', 'luna', 'l1', 'bennu'].map((k) => byId[k])
  if (n.group === 'neptune' || n.group === 'outer')
    neighbors = ['neptune', 'triton', 'pluto'].map((k) => byId[k])
  if (n.group === 'mercury' || n.group === 'venus')
    neighbors = ['mercury', 'venus', 'earth', 'mars'].map((k) => byId[k])
  const label = ['earth', 'bennu'].includes(n.group)
    ? 'Near Earth'
    : ['mercury', 'venus'].includes(n.group)
      ? 'Inner planets'
      : n.group === 'belt'
        ? 'Asteroid belt'
        : 'Local sites'
  return `<button class="sectionLabel" data-cmd="atlas">${label} ${icon('right', 15)}</button>
    <div class="nearList">${neighbors
      .map((o) => {
        const [symbol, status, color] = markerStatus(s, o.id)
        return `<button data-cmd="select:${o.id}" class="${o.id === id ? 'active' : ''}" aria-pressed="${o.id === id}" title="${o.name} · ${status}">
       <i></i><strong>${o.name}</strong><span class="${color}">${icon(symbol, 15)}<span>${status}</span></span></button>`
      })
      .join('')}</div>`
}
const displayResource = (n) =>
  n < 10000 ? number(n) : n < 1000000 ? Math.floor(n / 1000) + 'k' : Math.floor(n / 1000000) + 'M'
export function updateDashboard(s, id, fast) {
  q('resources').innerHTML =
    `<button data-cmd="journal" title="Campaign log">${icon('clock', 17)}<strong>${date(s.day)}</strong></button>
    <i></i><button data-cmd="economy" title="Alloy · +${weekly(s)} / week">${icon('alloy', 19)}<strong>${displayResource(s.alloy)}</strong><span>Alloy</span></button>
    <button data-cmd="economy" class="cores" title="Salvaged alien cores">${icon('core', 18)}<strong>${displayResource(s.cores)}</strong><span>Cores</span></button>`
  q('briefing').innerHTML = summary(s, id, fast)
  q('neighborhood').innerHTML = nearby(s, id)
  const img = q('flagImage')
  const artwork = picture(portrait(s))
  if (img.src !== artwork.src) img.src = artwork.src
  img.dataset.hull = s.hull
  q('solHead')
    .querySelector('[data-cmd=yard]')
    .classList.toggle(
      'hasNotice',
      salvageParts.some((p) => spare(s, p) > 0),
    )
  q('flagName').innerHTML =
    `<span class="sectionLabel">${icon('orbit', 16)} 3D view</span><strong>${shipTag(s)}</strong>${icon('right', 18)}`
  q('solHead')
    .querySelector('[data-cmd=lab]')
    .classList.toggle('hasNotice', availableTech(s).length > 0)
  const g = objective(s)
  const showGoal = clear(s, 'earth') || id !== s.here
  const pending = s.raiders[0]
  q('campaignAlerts').innerHTML = `${showGoal ? cmd('next', g.task, 'target', 'missionLink') : ''}
  ${damageNotice(s)}${wingNotice(s)}
  ${pending ? cmd('raids', byId[pending.id].name + (pending.eta <= s.day ? ' blockaded' : ' raid · ' + (pending.eta - s.day) + 'd') + (s.raiders.length > 1 ? ' +' + (s.raiders.length - 1) : ''), 'hazard', 'raidLink') : ''}`
  audioIcons()
}

export function traveling(s, flight) {
  q('strategy').classList.add('transferring')
  const box = q('flightInfo')
  box.hidden = false
  box.innerHTML = `<div class="eyebrow bars">${flight.tow != null ? 'Tug convoy' : drive(s)} · In transit</div><h2>${byId[flight.from].name} ${icon('go', 27)} ${byId[flight.to].name}</h2><div class="progress"><i id="transitProgress"></i></div><div class="eta"><span id="transitDays"></span>${cmd('skip', 'Skip flight', 'go')}</div>`
}
