import { condition, hullPercent, disabledHull, needed } from './integrity.js'
import { vessel } from './damage.js'
import { drillActive, workshopActive, drillName, wingDrill, pilotDrill } from './workshop.js'
import { fitFor, frameOf, parts, profile, shipIds, gunName, hullLabel } from './yard.js'
import { portrait } from './blueprint.js'
import { packSave } from './portable.js'
import { icon } from '../icons.js'
import { fleet, number, pad } from '../fleet.js'
import { sites, byId, campaign, techs, research, hullPlans, actions } from './atlas.js'
import {
  clear,
  canStudy,
  canPay,
  gate,
  gateHint,
  has,
  encounter,
  raid,
  blocked,
  hostile,
  date,
  objective,
  route,
  drive,
  production,
  weekly,
  distance,
  availableSalvage,
  BASE_COST,
  DEFENSE_COST,
} from './campaign.js'
import { art, markerStatus } from './chart.js'
import { cmd, launch, control, amounts, textSafe, damageNotice, interceptAction } from './dashboard.js'

const heading = (label, title, exit = 'close') =>
  `<header class="dialogHead"><div><div class="eyebrow bars">${label}</div><h2 id="modalHeading">${title}</h2></div>${exit ? control(exit, 'Close', 'close') : ''}</header>`
const balance = (s) =>
  `<div class="balance">${icon('clock', 15)} ${date(s.day)} ${amounts([s.alloy, s.cores])} <small>+${weekly(s)} / week</small></div>`
const cost = (n, a) => `<span class="${n > a ? 'danger' : ''}">${icon('alloy', 16)} ${n}</span>`
const sub = (action, label, ic, attrs = '') => cmd(action, label, ic, 'smallButton', attrs)
const disabled = (b) => (b ? 'disabled' : '')
const description = (t) => `<p class="panelText">${t}</p>`
const next = (s) => {
  const g = objective(s)
  return `<button data-cmd="next" class="objectiveLine">${icon('target')} <span>Next order</span><strong>${g.task}</strong>${icon('right', 17)}</button>`
}
const where = (id, label = 'Locate') => sub('select:' + id, label, 'locate')
const plural = (v, n) => v + ' ' + n + (v !== 1 ? 's' : '')
function atlas(s) {
  const progress = s.visited.length
  return (
    heading('Solar chart  /  ' + progress + ' of ' + sites.length + ' visited', 'Destinations') +
    `<div class="atlasGrid">${sites
      .map((n) => {
        const [symbol, status, cls] = markerStatus(s, n.id)
        const here = s.here === n.id,
          lock = gate(s, n.id)
        const info = here
          ? 'Fleet location'
          : lock
            ? gateHint(lock)
            : route(s, n.id).days + ' days · ' + status
        return `<button data-cmd="select:${n.id}" class="atlasItem ${here ? 'here' : ''}" title="${n.kind} · ${info}">
         <span class="orb ${n.id}"><img data-art="${art(n.id)}" alt=""></span><div><strong>${n.name}</strong><small>${info}</small></div>
         <span class="${cls}">${icon(here ? 'ship' : symbol, 17)}</span>
       </button>`
      })
      .join('')}</div>
    ${next(s)}`
  )
}
function lab(s, highlight) {
  const g = objective(s)
  const focus = highlight || g.project
  return (
    heading('Reverse engineering  /  ' + s.tech.length + ' of ' + research.length, 'Research') +
    balance(s) +
    `
    <div class="projectGrid">${research
      .map((t) => {
        const owned = has(s, t.id),
          met = canStudy(s, t)
        const lock = !clear(s, t.need) ? 'Secure ' + byId[t.need].name : 'Study ' + techs[t.prev]?.name
        const ready = met && canPay(s, t.cost)
        return `<article class="project ${t.id === focus && !owned ? 'focused' : ''} ${owned ? 'complete' : ''}" id="tech-${t.id}">
        <div class="projectName">${icon(t.icon, 23)} <h3>${t.name}</h3>${t.route ? '<small>Drive</small>' : ''}</div>
        <p>${t.text}</p>
        <div class="projectActions">
         ${
           owned
             ? `<span class="good">${icon('check', 16)} Installed</span>`
             : `${amounts(t.cost, s)}
          ${met ? sub('study:' + t.id, ready ? 'Research · ' + t.days + 'd' : 'Need resources', ready ? 'tech' : null, disabled(!ready)) : sub('unlock:' + t.id, lock, 'lock')}`
         }
        </div></article>`
      })
      .join('')}</div>
    <footer class="buttons">${sub('economy', 'Get resources', 'alloy') + sub('fleet', 'Fleet', 'ship')}</footer>`
  )
}
function hangar(s) {
  const carrier = vessel(s),
    active = carrier.stats
  return (
    heading('Orbital yard  /  ' + s.owned.length + ' commissioned', 'Fleet') +
    balance(s) +
    `<div class="fleetLine"><span>${icon('engine', 16)}${carrier.disabled[2] ? 'Drive offline' : drive(s)}</span><span>${icon('crosshair', 16)}${carrier.disabled[1] ? 'Guns offline' : gunName(s)}</span><span>${icon('drone', 16)}${carrier.disabled[4] ? 'Bay offline' : parts[fitFor(s).bay].name}</span>${active.lance && fitFor(s).gun !== 'prism' ? '<span>' + icon('beam', 16) + 'Particle lance</span>' : ''}${sub('yard:new', 'New ship', 'plus') + sub('foundry', 'Build hull', 'cube') + sub('pilots', 'Pilots', 'pilot')}</div>
    <div class="fleetGrid">${shipIds(s)
      .map((i) => {
        const frame = frameOf(s, i),
          kit = fitFor(s, i),
          live = condition(s, i) && vessel(s, i, false),
          stats = live?.stats || profile(s, kit),
          f = {
            ...fleet[frame],
            name: kit.name,
            hull: live ? Math.ceil(live.hp) : stats.hull,
            ...(live?.disabled[4] ? { capacity: 0 } : stats.grid ? { capacity: stats.fighters } : {}),
          }
        const p = hullPlans[frame],
          owned = s.owned.includes(i)
        const tag =
          s.hull === i
            ? 'Flagship'
            : s.escort === i
              ? 'Escort'
              : owned
                ? 'Reserve'
                : !clear(s, p.need)
                  ? 'Plans locked'
                  : 'Build ready'
        const buttons =
          s.hull === i
            ? `<span class="good">${icon('check', 16)} In command</span>`
            : owned
              ? sub('flag:' + i, 'Flagship', 'ship', disabled(disabledHull(s, i))) +
                (s.escort === i
                  ? sub('unassign', 'Stand down', 'minus')
                  : sub('escort:' + i, 'Escort', 'plus', disabled(disabledHull(s, i))))
              : !clear(s, p.need)
                ? where(p.need, 'Secure ' + byId[p.need].name)
                : amounts([p.cost], s) +
                  sub('commission:' + i, 'Build · 10d', 'plus', disabled(s.alloy < p.cost))
        return `<article class="fleetItem ${s.hull === i ? 'focused' : ''}">
        <button class="fleetCard" data-cmd="inspect:${i}" aria-label="Inspect ${f.name} in 3D" title="Inspect in 3D"><img data-art="${portrait(s, i, 'card')}" alt=""><div><small>${tag}${condition(s, i) ? ' · <strong class="dcTag">' + hullPercent(s, i) + '% hull</strong>' : ''}</small><h3>${f.name}</h3><div class="fleetData">${icon('shield', 15)}${number(f.hull)} <b>·</b> ${icon('drone', 14)}${number(f.capacity)}</div></div>${icon('orbit', 20)}</button>
        <p>${s.yard?.ships[i] ? hullLabel(kit) + ' · ' + gunName(s, kit) + ' · ' + parts[kit.bay].name : p.trait}</p><div class="projectActions ydFleetActions">${buttons}${owned ? sub('air:' + i, 'Air wing', 'strike') : ''}${s.airDamage?.[i] ? cmd('wingService:' + i, 'Wing service', 'repair', 'smallButton dcInline') : ''}${condition(s, i) ? cmd('repairs:' + i, needed(s, i) ? 'Repair · ' + needed(s, i) + ' missing' : 'Repair', 'repair', 'smallButton dcInline') : owned ? sub('yard:' + i, 'Refit', 'yard') : ''}${!condition(s, i) && !s.airDamage?.[i] && i >= 4 && s.hull !== i && s.escort !== i ? control('recycle:' + i, 'Recycle reserve ship', 'trash') : ''}</div>
      </article>`
      })
      .join('')}</div>
    ${description('Escorts fire automatically. Fit a strike deck, swarm forge or tender bay to add escort drones. New carriers take command with your old flagship in support.')}
    <footer class="buttons">${sub('repairs', 'Damage control', 'repair') + sub('lab', 'Research', 'tech') + sub('inspect', 'Inspect in 3D', 'orbit')}</footer>`
  )
}
function log(s) {
  const held = campaign.filter((id) => clear(s, id))
  return (
    heading('Campaign  /  ' + held.length + ' of 7 objectives', 'Command log') +
    next(s) +
    `<div class="campaignPath">${campaign.map((id, i) => `<button data-cmd="select:${id}" class="${clear(s, id) ? 'cleared' : ''} ${i === held.length ? 'now' : ''}"><span>${clear(s, id) ? icon('check', 15) : pad(i + 1)}</span>${byId[id].name}</button>`).join('')}</div>
    ${s.raiders.length ? sub('raids', plural(s.raiders.length, 'raid'), 'enemy') : ''}
    <div class="history">${s.log.map((l) => `<p><time>${date(l.day)}</time><span>${textSafe(l.text)}</span></p>`).join('')}</div>`
  )
}
function industry(s) {
  return (
    heading('Production and salvage', 'Resources') +
    balance(s) +
    description(
      'Mine metal and refine it into alloy. Spend it on ships, research and outposts. Alien cores come from wrecks, derelicts and patrols.',
    ) +
    `<div class="industryTable">${
      sites
        .filter(
          (n) =>
            (!gate(s, n.id) && (n.ore || availableSalvage(s, n.id) || (n.fight && clear(s, n.id)))) ||
            s.bases.includes(n.id),
        )
        .map((n) => {
          const salvage = availableSalvage(s, n.id)
          return `<button data-cmd="select:${n.id}"><strong>${n.name}</strong><span>${blocked(s, n.id) ? 'Blockaded' : salvage ? 'Recover ' + salvage[1] + ' cores' : n.ore ? n.ore : 'Patrol for cores'}</span>
      <span class="good">${production(s, n.id) && !blocked(s, n.id) ? '+' + production(s, n.id) + '/wk' : ''}</span>${icon('right', 16)}</button>`
        })
        .join('') || '<p>Secure Earth to reopen the shipyard and unlock nearby mining sites.</p>'
    }</div>
  ${description('After the first extraction, build an automated mine for ' + BASE_COST + ' alloy. Outposts produce on every seventh campaign day. There are no real-time waits.')}
  ${next(s)}`
  )
}
function raids(s) {
  return (
    heading('Early warning', 'Counterattacks') +
    balance(s) +
    description(
      'Fly to a threatened site to intercept the attackers, or fund local defenses. If the fleet arrives first, production stops until you lift the blockade. Research and travel remain available.',
    ) +
    s.raiders
      .map(
        (
          r,
        ) => `<article class="raidRow"><h3>${byId[r.id].name}</h3><p>${r.eta <= s.day ? 'Blockaded · Retake in battle' : 'Raid in ' + (r.eta - s.day) + ' days · ' + date(r.eta)}</p><div class="projectActions">
      ${where(r.id, 'Show site')}${r.eta > s.day ? sub('defend:' + r.id, 'Defend · ' + DEFENSE_COST + ' alloy', 'shield', disabled(s.alloy < DEFENSE_COST)) : ''}</div></article>`,
      )
      .join('') +
    (!s.raiders.length ? description('The network is clear. No raids detected.') : '')
  )
}
function help(page) {
  const flight = page === 'combat'
  const manual = (symbol, title, t) =>
    `<div class="manualItem">${icon(symbol, 22)}<p><strong>${title}</strong> ${t}</p></div>`
  return (
    heading('Carrier operations', 'Flight manual') +
    `<div class="helpTabs">${cmd('help:campaign', 'Campaign', 'system', flight ? '' : 'chosen') + cmd('help:combat', 'Piloting & battle', 'battle', flight ? 'chosen' : '')}</div>` +
    (flight
      ? manual(
          'ship',
          'Plot a burn.',
          'Tap empty space for a course or use WASD to thrust toward the screen direction. Hold Shift to boost a main burn. X flips the hull and burns to a stop. N cuts thrust, including altitude hold.',
        ) +
        manual(
          'orbit',
          'Take the helm.',
          'Tap Helm or press Y for ship-relative controls. W burns forward, S fires reverse jets, A and D turn. Up and down arrows pitch the nose. Left and right arrows slide the ship sideways. E and Q level the nose and trim altitude. Release to coast. The blue dot shows travel relative to your bow. The blue cross marks where braking now would stop you. Amber warns of a collision. Choose Drift run in the menu to practice.',
        ) +
        manual(
          'orbit',
          'Read the drift.',
          'Blue dashes show your next eight seconds in free fall. Red shows the selected contact. Each dot is two seconds apart. After a stern sweep your turrets hold fire while you stay hidden. Press 1 for a salvo. Boosting, a hit or crossing into view can break cover.',
        ) +
        manual(
          'orbit',
          'Change view.',
          'Drag to orbit and scroll or pinch to zoom in 3D. V switches between orbit, follow and overhead. J tracks an enemy close up. Use Home to reset the camera. Press H for a clear view, then tap or press H again to restore controls.',
        ) +
        manual(
          'speed',
          'Change altitude.',
          'Q lowers and E raises your flight level. Fly above a rock to clear your firing line or drop behind it to take cover. Z returns you to the orbital plane.',
        ) +
        manual(
          'target',
          'Target a contact.',
          'Tap an enemy or press T to cycle. Press I for the 3D fire-control view or C to cycle subsystems. Disable guns and engines to capture the ship. Cutting the spine releases the drive and drone bay.',
        ) +
        manual(
          'pause',
          'Issue orders.',
          'Space pauses time. Queue weapons, plot movement, then resume. Esc opens the menu. Flak or jamming clears hostile drones.',
        ) +
        manual(
          'repair',
          'Save your modules.',
          'Inspect your flagship or escort with I to prioritize a damaged part for repair. Build multiple paths back to the command core. Damage persists after combat. Use Damage control [D] to patch attached modules with repair drones. A shipyard can fit recovered equipment in a vacant mount.',
        ) +
        manual(
          'shield',
          'Take cover.',
          'Asteroids block gunfire and beams. Dodge the dashed red aim line or jam the emitter before it fires. Point defense tracks incoming missiles.',
        ) +
        manual(
          'mine',
          'Approach slowly.',
          'Tap a resource or derelict to fly within range. Brake nearby for the drones to work. Heavy cargo slows acceleration.',
        ) +
        `<div class="abilities">${actions.map(([name, ic, t], i) => manual(ic, (i < 5 ? i + 1 : ['F', 'R', 6][i - 5]) + ' · ' + name, t)).join('')}</div>`
      : manual(
          'enemy',
          'Hold Earth.',
          'Engage the incoming fleet. Use guided missiles and strike drones to finish contacts quickly. Defeat leaves a derelict. Use reserve repairs at a shipyard if supplies run out.',
        ) +
        manual(
          'salvage',
          'Recover the wreckage.',
          'Collect the wreck before leaving. Intact modules enter storage. Spare hull kits replace basic sections. Alien cores unlock new technology.',
        ) +
        manual(
          'repair',
          'Keep your fleet flying.',
          'Hull and module damage survives victory and withdrawal. Press D on the map for Damage control. Select a damaged part to patch it first. Each repair run costs 1 alloy and 1 day. Any working drone bay in the fleet can help.',
        ) +
        manual(
          'yard',
          'Replace a missing section.',
          'Request a free tow when a drive goes down. Tow time advances production and raids. Earth always has a shipyard. Secured Mars, Jupiter, Saturn and unblocked outposts do too. Select a gap and fit a compatible spare. Reserve crews can rebuild for free if you can wait.',
        ) +
        manual(
          'system',
          'Select a destination.',
          'Select a planet on the chart or use Destinations. Set course advances the calendar. A fast burn saves time at an alloy cost.',
        ) +
        manual(
          'target',
          'Intercept a fleet.',
          'Press I at a hostile site or choose Intercept. Pick Above or Below and a Stern sweep. Let gravity bend your path and press X when the clock holds. Cut early for a different entry speed or finish the burn. Engage fleet starts the battle. Try the Fleet intercept drill in Menu to practice.',
        ) +
        manual(
          'target',
          'Meet a port.',
          'Select a reachable destination and press G or choose Plot course → Plot intercept. Launch, then press X to arm the flip or wait for the cue. Dock to save. Try a lunar flyby without changing your campaign in Menu → Orbital flight school.',
        ) +
        manual(
          'orbit',
          'See the orbits.',
          'Press O or tap 3D for the current orbital positions. Drag to rotate and pinch or scroll to zoom. Tap a selected body to center it up close. Home resets the view. Distances and planet sizes are compressed.',
        ) +
        manual(
          'mine',
          'Build supply lines.',
          'Fly to Luna or Bennu. Mine three deposits, then build outposts for weekly alloy. Defend them from raids to keep production running.',
        ) +
        manual(
          'tech',
          'Push outward.',
          'Study the ion drive to reach Mars. Research new drives and weapons as you fight toward Neptune. Commission a second carrier to fly escort.',
        ) +
        manual(
          'bookLog',
          'Follow the log.',
          'The campaign saves after actions. Open Menu → Cloud saves to continue on another device.',
        ) +
        manual(
          'orbit',
          'Inspect the hull.',
          'Press V on the chart or tap your flagship. In Exploded view, select a module and choose Isolate to see it up close.',
        ) +
        manual(
          'yard',
          'Build in orbit.',
          'Press B to build a hull from a command core. Choose a part and tap + to attach it. Press Y for a shipyard refit or a new standard frame. Recover wrecks for free alien parts at 2, 6, 12 and 20 total cores. Use Hull style to choose Orbital, Rampart, Delta or Halo. Try any design for free. Removed modules go into fleet storage.',
        ) +
        manual(
          'strike',
          'Command small craft.',
          'Open Air wing with A. Choose a frame and equipment, name it, then Assign. In combat press 2 to launch or open Air wing with K to recall, follow and cycle your craft. Low hull or an empty magazine triggers an automatic return. Keep a port intact for combat patches and rearming. Damage and losses persist. Fighters at 35% hull or less stay grounded. Open Wing service in Air wing to repair or rebuild with alloy. Use a working carrier anywhere or an open shipyard for faster work. Optional salvaged hull kits save 2 alloy per rebuild.',
        ) +
        manual(
          'pilot',
          'Recover your pilots.',
          'Press P on the map or choose Pilots in Fleet. Pilots earn XP in combat and gain 3% fire rate per rank. If a fighter breaks up, press B or tap Rescue to send drones from an intact deck. A pilot is safe once the drone clamps on. Missed beacons remain at that orbit. Send drones from Pilots for one day, rebuild in Wing service and assign the survivor to any craft. Try the Rescue drill from the menu.',
        ) +
        manual(
          'battle',
          'Play Skirmish.',
          'Choose any carrier for a stand-alone three-wave defense. Your campaign stays separate.',
        )) +
    `<footer class="buttons">${launch('close', 'Got it', 'check')}</footer>`
  )
}
function menu(s) {
  return (
    heading(
      'Orbital Vanguard',
      drillActive ? drillName() : workshopActive ? 'Workshop menu' : 'Campaign menu',
    ) +
    balance(s) +
    `<div class="menuList">
     ${cmd('help', 'Flight manual', 'help')}
     ${cmd('journal', 'Command log', 'bookLog')}
     ${cmd('rings', 'Into the Rings', 'strike', 'ringsLink', 'title="Saturn fighter expedition [R]"')}
     ${cmd('yard', 'Shipyard', 'yard') + cmd('foundry', 'Build hull', 'cube')}
     ${cmd('air', 'Air wing', 'strike') + cmd('pilots', 'Pilots', 'pilot')}
     ${s.airDamage ? cmd('wingService', 'Wing service', 'repair') : ''}
     ${cmd('repairs', 'Damage control', 'repair')}
     ${drillActive ? cmd('exitDrill', 'Return to campaign', 'left') : cmd('switchProfile', workshopActive ? 'Return to campaign' : 'Practice workshop', 'yard')}
     ${!drillActive && !workshopActive ? cmd('startDrill', 'Recovery drill', 'salvage') + cmd('startWingDrill', 'Wing drill', 'strike') + cmd('startPilotDrill', 'Rescue drill', 'beacon') : ''}
     ${cmd('ambush', 'Fleet intercept drill', 'crosshair')}
     ${cmd('orbit', 'Orbital flight school', 'orbit')}
     ${cmd('drift', 'Drift run', 'speed')}
     ${cmd('free', 'Free flight', 'ship')}
     ${cmd('skirmish', 'Play skirmish', 'battle')}
     ${document.fullscreenEnabled ? cmd('screen', document.fullscreenElement ? 'Exit full screen' : 'Full screen', document.fullscreenElement ? 'shrink' : 'expand') : ''}
     ${!drillActive ? cmd('cloud', 'Cloud saves', 'cloud') : ''}
     ${cmd('export', 'Export save', 'export')}
     ${cmd('import', 'Import save', 'import')}
     ${cmd('codes', 'Save codes', 'bookLog')}
     ${cmd('credits', 'Credits', 'core')}
     ${drillActive ? cmd('resetDrill', 'Reset drill', 'reset') : cmd('restart', workshopActive ? 'Reset workshop' : 'New campaign', 'reset', 'danger')}
    </div>${description(drillActive ? drillName() + ' runs in this tab. Your campaign and workshop are separate.' : workshopActive ? 'Workshop progress saves separately. Build hull → Plans opens twelve custom designs. Standard frames have eight examples in Shipyard.' : 'Progress autosaves here. Practice workshop opens a separate save at Neptune with all parts unlocked.')}`
  )
}
export function callout(s, page, arg, data, syncing = false) {
  const n = byId[s.here]
  switch (page) {
    case 'atlas':
      return atlas(s)
    case 'fleet':
      return hangar(s)
    case 'lab':
      return lab(s, arg)
    case 'journal':
      return log(s)
    case 'economy':
      return industry(s)
    case 'raids':
      return raids(s)
    case 'help':
      return help(arg)
    case 'menu':
      return menu(s)
    case 'codes':
      return (
        heading('Campaign transfer', 'Save codes') +
        description(
          'Copy this checkpoint to the Page version under Log → Save codes. To bring progress back, paste a code below and choose Review save.',
        ) +
        `<textarea id="solCode" autocomplete="off" spellcheck="false" aria-label="Campaign save code" maxlength="65536">${packSave(s)}</textarea>
     <p id="solCodeError" role="status"></p>
     <footer class="buttons">${sub('menu', 'Menu', 'left') + sub('copyCode', 'Copy code', 'export') + sub('reviewCode', 'Review save', 'import')}</footer>`
      )
    case 'credits':
      return (
        heading('Solar campaign', 'Credits') +
        description(
          'Orbital Vanguard is an original game inspired by the supplied modular drone carrier concept. The ships, asteroids and 3D flight scenes are procedural. The Earth horizon is generated artwork. Music and effects use Web Audio.',
        ) +
        description(
          'Worlds and sky use <a href="https://www.solarsystemscope.com/textures/" target="_blank" rel="noopener noreferrer">Solar System Scope</a> textures under <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>. Rendered with atmospheric shading, rings and a procedural star field.',
        ) +
        description(
          'Three.js · IBM Plex Mono · Oxanium · Orbitron · Space Grotesk. License texts are included in this file. The chart and missions use fictional scales, technology and time.',
        ) +
        sub('menu', 'Menu', 'left')
      )
    case 'resetDrill':
      return (
        heading(drillName(), 'Reset the drill?') +
        description(
          pilotDrill
            ? 'Return to Saturn with Echo awaiting rescue. Your campaign stays separate.'
            : wingDrill
              ? 'Return to Saturn with two damaged craft, one loss and five salvaged kits. Your campaign and workshop stay separate.'
              : 'Return to Mars with Calypso’s engine missing. Your main campaign and workshop are unaffected.',
        ) +
        '<footer class="buttons">' +
        sub(pilotDrill ? 'pilots' : wingDrill ? 'wingService' : 'repairs', 'Cancel', 'left') +
        launch('restartDrill', 'Reset drill', 'reset') +
        '</footer>'
      )
    case 'restart':
      return (
        heading('Replace current progress', workshopActive ? 'Reset workshop?' : 'New campaign?') +
        description(
          workshopActive
            ? 'Return to Neptune with all modules unlocked and empty berths. This replaces only your workshop ships, designs and progress. Export a save first to keep a copy.'
            : 'Return to the first attack on Earth. This replaces your current campaign. Export your save first to keep a copy.',
        ) +
        (syncing ? description('This reset also replaces the cloud save on your other devices.') : '') +
        `<footer class="buttons">${sub('menu', 'Cancel', 'left') + sub('export', 'Export save', 'export') + sub('confirmRestart', 'Start over', 'reset')}</footer>`
      )
    case 'restore':
      return (
        heading('Replace current progress', 'Import save?') +
        description(
          'Load the campaign at ' +
            byId[data.here].name +
            ' on ' +
            date(data.day) +
            (workshopActive
              ? '? This replaces only your workshop save.'
              : '? Your current campaign will be replaced.') +
            (syncing ? ' This change syncs to all your devices.' : ''),
        ) +
        `<footer class="buttons">${sub('menu', 'Cancel', 'left') + sub('confirmRestore', 'Load campaign', 'import')}</footer>`
      )
    case 'travelMode': {
      const path = route(s, arg)
      return (
        heading(drive(s) + '  /  ' + distance(path.au), 'Burn options') +
        balance(s) +
        description(
          'From ' +
            n.name +
            ' to ' +
            byId[arg].name +
            '. Plot an intercept and fly the leg yourself, or set the engine mode for quick travel.',
        ) +
        `<div class="menuList">${cmd('intercept', 'Plot intercept · G', 'target') + cmd('normal', 'Standard · ' + path.days + ' days', 'orbit') + (path.days > path.quick ? cmd('fast', 'Fast · ' + path.quick + ' days · ' + path.cost + ' alloy', 'speed', '', disabled(s.alloy < path.cost)) : '')}</div>`
      )
    }
    case 'buildInfo':
      return (
        heading(n.name + '  /  Industry', 'Build a mine') +
        balance(s) +
        description(
          'Spend ' +
            BASE_COST +
            ' alloy and six days to start production. This site will deliver ' +
            (n.rich + 2) * (has(s, 'fab') ? 1.5 : 1) +
            ' alloy per week while you travel, research and fight.',
        ) +
        `<footer class="buttons">${sub('close', 'Cancel', 'left') + launch('build', 'Build mine', 'base', disabled(s.alloy < BASE_COST))}</footer>`
      )
    case 'local':
      return (
        heading(n.kind, 'Operations at ' + n.name) +
        balance(s) +
        description(
          'Fly through the local debris field or launch an operation. Free flight is a training area with no time cost.',
        ) +
        damageNotice(s) +
        `<div class="menuList">${cmd('free', 'Free flight', 'ship')}
     ${n.ore && !hostile(s, n.id) ? cmd('extract', 'Mine in person', 'mine') + cmd('autoMine', 'Send mining drones', 'drone') : ''}
     ${n.ore && s.mined[n.id] && !s.bases.includes(n.id) ? cmd('buildInfo', 'Build mine', 'base') : ''}
     ${encounter(s) && !availableSalvage(s, n.id) ? cmd('fight', encounter(s).title, 'battle') : ''}
     ${availableSalvage(s, n.id) ? cmd('salvage', 'Fly salvage', 'salvage') + cmd('recover', 'Send salvage drones', 'drone') : ''}
     </div>`
      )
    case 'intel':
      return (
        heading(n.name + ' orbit', encounter(s).title) +
        description(n.desc) +
        description('Contact strength ' + encounter(s).grade + ' / 8. Recovery estimate after victory.') +
        amounts(encounter(s).reward) +
        `<footer class="buttons">${sub('help:combat', 'Flight manual', 'help') + sub(...interceptAction(s)) + launch('fight', 'Engage')}</footer>`
      )
  }
}
