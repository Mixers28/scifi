import { q } from '../intro.js'
import { mapLayers } from './orrery.js'
import { icon } from '../icons.js'
import { sound } from '../sound.js'
import { fleet } from '../fleet.js'
import { sites, byId, campaign, techs } from './atlas.js'
import { cloudPanel } from './cloudPanel.js'
import { unpackSave } from './portable.js'
import { openProfile } from './profile.js'
import {
  SAVE_KEY,
  manifest,
  gate,
  newCampaign,
  readSave,
  act,
  route,
  canFastBurn,
  availableSalvage,
  objective,
  encounter,
  raid,
  clear,
  has,
  hostile,
} from './campaign.js'
import { chart, fillArt } from './chart.js'
import {
  mapView,
  traveling,
  updateDashboard,
  control,
  launch,
  cmd,
  amounts,
  damageNotice,
  wingNotice,
  audioIcons,
} from './dashboard.js'
import { roomHTML, damageControl } from './damageControl.js'
import { barred, stranded, interceptBlocker } from './recovery.js'
import { condition, hullPercent } from './integrity.js'
import { callout } from './panels.js'
import { sortie } from './sortie.js'
import { fleetDeck } from './fleetDeck.js'
import { orbitalDeck } from './orbitalDeck.js'
import { intoRings } from './rings/index.js'
import { inspection, attachModel } from './inspector.js'
import { yardHTML, shipyard } from './shipyard.js'
import { pilotHTML, pilotRoom } from './pilotRoom.js'
import { callsign, ranks, survivors } from './pilots.js'
import { airSummary } from './airCondition.js'
import { hangar, hangarHTML } from './hangar.js'
import { asteria, fromPlan, trialState, parts, chassisCost, fitFor, newGrid, sameFit } from './yard.js'
import { foundry, foundryHTML } from './foundry.js'
import { isGrid, positionId } from './grid.js'
import { incidentLog, vessel } from './damage.js'
import { showcase } from './ships.js'

import {
  drillActive,
  wingDrill,
  pilotDrill,
  pilotDrillKey,
  wingDrillKey,
  drillName,
  changeDrill,
  drillKey,
  drillSeed,
  approachSeed,
  workshopActive,
  changeProfile,
  workshopKey,
  workshopSeed,
  workshopEntry,
} from './workshop.js'

const currentKey = () =>
  pilotDrill
    ? pilotDrillKey
    : wingDrill
      ? wingDrillKey
      : drillActive
        ? drillKey
        : workshopActive
          ? workshopKey
          : SAVE_KEY
const seedGame = () => (drillActive ? drillSeed() : workshopActive ? workshopSeed() : newCampaign())
function load(cloud) {
  if (!cloud || drillActive) return openProfile(currentKey(), seedGame, window, drillActive)
  // The private service owns its own revisions and offline queue. Capture the
  // slot now so switching screens cannot redirect an in-flight checkpoint.
  const slot = workshopActive ? 'workshop' : 'campaign'
  return {
    state: readSave(cloud.read(slot)) || seedGame(),
    warning: '',
    get saving() {
      return cloud.slots[slot].busy
    },
    async save() {
      try {
        await cloud.save(slot, this.state)
        this.warning = ''
      } catch {
        this.warning = 'Could not save this checkpoint. Export this game from the menu.'
      }
    },
  }
}
const button = (a, t, i) => cmd(a, t, i, 'smallButton')
const top = (label, title, exit = 'close') =>
  `<header class="dialogHead"><div><div class="eyebrow bars">${label}</div><h2 id="modalHeading">${title}</h2></div>${control(exit, 'Close', 'close')}</header>`
const text = (p) => `<p class="panelText">${p}</p>`
const tags = (details) =>
  `<div class="missionStats">${details.map(([title, val]) => `<div><small>${title}</small><strong>${val}</strong></div>`).join('')}</div>`
const foot = (html) => `<footer class="buttons">${html}</footer>`

function pilotReport(g) {
  const rows = g.pilotReport
  if (!rows?.length) return ''
  const count = rows.filter((r) => r.status === 'adrift').length
  const spread = rows
    .map(({ id, earned, tail, rank, promoted, status }) => {
      const change = promoted ? ' · Promoted to ' + ranks[rank] : ''
      const note = status === 'adrift' ? ' · Ejected' : status === 'rescued' ? ' · Rescued' : ''
      return `<button data-cmd="pilots:${id}" class="prLog ${status}"><span><strong>${callsign(id)}</strong> · ${tail}${note}${change}</span><b>+${earned} XP</b></button>`
    })
    .join('')
  return `<div class="prDebrief">${spread}${button('pilots', count ? 'Rescue pilots · ' + count : 'Pilots', count ? 'beacon' : 'pilot')}</div>`
}
function wingReport(g) {
  if (!g.air) return ''
  const { units } = g.air
  const sum = (key) => units.reduce((n, d) => n + d[key], 0)
  const { damaged, lost } = airSummary(units)
  const total = sum('sorties')
  const figures = [
    [total, 'launch'],
    [sum('recoveries'), 'recovery'],
    [sum('shots'), 'shot'],
  ]
    .map(
      ([n, k]) =>
        n + ' ' + (n === 1 ? k : k === 'recovery' ? 'recoveries' : k === 'launch' ? 'launches' : 'shots'),
    )
    .join(' · ')
  return (
    '<div class="wingResult"><b>Air wing · ' +
    damaged +
    ' damaged · ' +
    lost +
    ' lost</b><span>' +
    figures +
    '</span>' +
    (g.test
      ? ''
      : damaged + lost
        ? '<small>' +
          (g.phase === 'victory'
            ? lost
              ? 'Recover the wreck for alloy. Lost craft need replacements.'
              : 'Recover the wreck for alloy to repair your wing.'
            : 'Service your wing between battles.') +
          '</small>' +
          button('wingService', 'Wing service', 'repair')
        : '') +
    '</div>' +
    pilotReport(g)
  )
}
function report(g) {
  const air = wingReport(g)
  const rows = incidentLog(g)
  if (!rows.length) return air
  const total = rows.filter((r) => r.cause).length
  const detail = rows
    .map(({ side, a, q, t, cause, state }) => {
      const label = q.cell ? q.label + ' · ' + [q.cell.x, q.cell.y, q.cell.z].join('/') : q.label
      const tag = q.cell ? 'button' : 'div'
      const open = q.cell
        ? ' type="button" data-cmd="inspectDamage:' +
          side +
          '-' +
          q.i +
          '" title="Inspect this mount in the shipyard"'
        : ''
      return `<${tag}${open}><time>${t.toFixed(1)}s</time><span><b>${label}</b><small>${g.humans.length > 1 ? a.name + ' · ' : ''}${state}</small></span>${q.cell ? icon('right', 16) : ''}</${tag}>`
    })
    .join('')
  return (
    air +
    `<details class="lossReport" ${g.test ? 'open' : ''}><summary>Damage report · ${rows.length} affected${total ? ' · ' + total + ' lost in combat' : ''}</summary>
 ${rows.some((r) => r.q.cell) ? '<p>Choose a mount to inspect its connections in the yard.</p>' : ''}
 <section>${detail}</section></details>`
  )
}
function cargo(bag, install = false) {
  const entries = Object.entries(bag)
  if (!entries.length) return ''
  const tag = install ? 'button' : 'div'
  return `<section class="prizes">
    <h3>${install ? 'In storage · Select a part to fit' : 'Intact modules'} </h3>
    <div>${entries
      .map(
        ([
          k,
          n,
        ]) => `<${tag} ${install ? 'data-cmd="yard:fit-' + k + '" aria-label="Fit ' + parts[k].name + '"' : ''}>
    <img alt="" src="${assets['part_' + k]}"><span>${parts[k].name}</span><strong>×${n}</strong>${install ? icon('right', 15) : ''}
    </${tag}>`,
      )
      .join('')}</div></section>`
}
export function solarGame({ skirmish, audio, screen, cloud }) {
  let otherProfile = null,
    campaignBeforeDrill = null
  let profile = load(cloud),
    s = profile.state,
    selected = s.here,
    fast = false,
    transit = null,
    orbit = null,
    mission = null
  let design = null
  let panel = '',
    payload = null,
    returnScreen = '',
    toastId = 0,
    inspector = null
  q('app').insertAdjacentHTML('beforeend', mapView)
  const sol = q('sol'),
    strategy = q('strategy'),
    modal = q('solDialog'),
    content = q('solPanel')
  strategy.style.backgroundImage = 'url("' + assets.world_galaxy + '")'
  const pick = (id) => {
    if (!orbit && !mission && !transit) choose(id)
  }
  const map = mapLayers(chart(pick), pick)
  const sync = cloudPanel({
    cloud,
    read(slot) {
      if (cloud) return cloud.read(slot)
      try {
        const raw = localStorage.getItem(slot === 'campaign' ? SAVE_KEY : workshopKey)
        return raw && readSave(raw) ? raw : null
      } catch {
        return null
      }
    },
    show(html) {
      dialog(
        'cloud',
        top(cloud ? '<span id="syncTitle">' + cloud.status + '</span>' : 'Device storage', 'Cloud saves') +
          html,
      )
    },
    isOpen: () => panel === 'cloud' && modal.open,
    notify: (message) => toast(message, 4100),
    canResume: () => !drillActive && !modal.open && !orbit && !mission && !transit && !sol.hidden,
    reload() {
      profile = load(cloud)
      s = profile.state
      saveStatus()
      selected = s.here
      otherProfile = campaignBeforeDrill = payload = design = null
      fast = false
      update(true)
      map.reset()
    },
  })
  function saveStatus() {
    const warning = q('saveWarning')
    warning.setAttribute('aria-busy', String(profile.saving))
    warning.textContent = profile.warning
    warning.hidden = !warning.textContent
  }
  window.addEventListener('storage', (e) => {
    if (e.key === null || e.key === profile.key) saveStatus()
  })
  function saved() {
    profile.state = s
    profile.save().then(saveStatus)
    saveStatus()
  }
  function toast(message, duration = 2400) {
    clearTimeout(toastId)
    const el = q('solToast')
    el.textContent = message
    el.hidden = false
    toastId = setTimeout(() => (el.hidden = true), duration)
  }
  function update(center = false) {
    if (sol.hidden) return
    // A refit can change both the available alloy and the route duration.
    if (fast && !canFastBurn(s, route(s, selected))) {
      fast = false
      toast('Fast burn unavailable · Standard course selected')
    }
    updateDashboard(s, selected, fast)
    map.select(s, selected, center, fast)
  }
  function apply(action, arg) {
    const r = act(s, action, arg)
    if (!r) return null
    saved()
    if (r.news?.length) toast(r.news[0], 3800)
    return r
  }
  function choose(id, center = false, silent = false) {
    if (!Object.hasOwn(byId, id)) return
    if (!silent) sound('select')
    if (selected !== id) fast = false
    selected = id
    update(center)
    // Keep the command hit area fixed even if the player selects a destination during another transition.
  }
  function dialog(name, html, width = '') {
    inspector?.dispose()
    inspector = null
    const prev = panel === name ? content.scrollTop : 0
    panel = name
    content.innerHTML = html
    content.className = width
    fillArt(content)
    if (!modal.open) modal.showModal()
    content.scrollTop = prev
    content.tabIndex = -1
    content.focus({ preventScroll: true })
    audioIcons()
  }
  function openPilots(seed) {
    if (mission) bridge()
    dialog('pilots', pilotHTML(s), 'pilotPanel')
    sync.markSave()
    inspector = pilotRoom(content, s, seed, {
      apply(type, arg) {
        const r = apply(type, arg)
        if (r) update()
        return r
      },
      plot(at) {
        hide()
        choose(at, true)
      },
      hangar(id) {
        openHangar({ pilot: { id } })
      },
      service(id, d) {
        openHangar({ id: d.ship, service: true, preferred: d.index, pilot: { id, post: d.post } })
      },
    })
  }
  function openWingService(id) {
    if (mission) bridge()
    const target =
      id ??
      (s.airDamage?.[s.hull] ? s.hull : s.owned.find((i) => s.airDamage?.[i])) ??
      (fitFor(s).wing?.length ? s.hull : s.owned.find((i) => fitFor(s, i).wing?.length)) ??
      s.hull
    openHangar({
      id: target,
      service: !!fitFor(s, target).wing?.length,
      returnTo: ['fleet', 'repairs'].includes(panel) ? panel : null,
    })
  }
  function openHangar(seed = {}) {
    dialog('air', hangarHTML(s), 'airPanel')
    sync.markSave()
    inspector = hangar(content, s, seed, {
      pilots() {
        openPilots(seed.pilot)
      },
      apply(type, arg) {
        const receipt = apply(type, arg)
        if (receipt && type === 'serviceWing') update()
        return receipt
      },
      close(draft) {
        if (seed.yard) {
          const back = seed.yard
          if (!draft) return openYard({ ...back, fit: fitFor(s, back.id) })
          if (back.cursor && !sameFit(back.fit, draft.fit)) {
            draft.undo = [...(back.undo || []).slice(-79), { fit: back.fit, ...back.cursor }]
            draft.redo = []
          }
          return openYard(draft)
        }
        if (seed.pilot) return openPilots(seed.pilot)
        if (seed.returnTo === 'repairs') return repairs(seed.id)
        if (seed.returnTo) return open(seed.returnTo)
        hide()
        update()
      },
      trial(next) {
        if (!trialState(s, next.id, next.fit)) return
        design = { ...next, airSeed: { ...seed, ...next.airSeed } }
        start('trial')
      },
    })
  }
  function openYard(seed) {
    if (mission) bridge()
    design = null
    const id = seed?.id === undefined ? s.hull : seed.id
    const grid = isGrid(seed?.fit || (id !== null ? fitFor(s, id) : null))
    dialog('yard', grid ? foundryHTML(s) : yardHTML(s), grid ? 'yardPanel foundry' : 'yardPanel')
    const editor = grid ? foundry : shipyard
    inspector = editor(
      content,
      s,
      { id, ...seed },
      {
        open: openYard,
        hangar(yard) {
          const active = yard.id !== null && sameFit(fitFor(s, yard.id), yard.fit)
          openHangar({ id: yard.id, yard, draft: active ? undefined : { ...yard, fit: { ...yard.fit } } })
        },
        markSave: sync.markSave,
        repair: repairs,
        plan(type, data) {
          return apply(type, data)
        },
        apply(id, fit) {
          const bill = apply('outfit', { id, fit })
          if (bill) update()
          return bill
        },
        close() {
          hide()
          update()
        },
        trial(draft) {
          if (!trialState(s, draft.id, draft.fit)) return
          design = draft
          start('trial')
        },
      },
    )
  }
  function returnToYard() {
    const draft = design
    design = null
    bridge()
    if (draft?.airSeed) return openHangar(draft.airSeed)
    openYard(draft)
  }
  function repairs(id, mount, requested) {
    if (mission) bridge()
    dialog('repairs', roomHTML(), 'dcRoom')
    inspector = damageControl(
      content,
      s,
      id,
      apply,
      () => {
        fast = false
        selected = s.here
        update(true)
      },
      mount,
      requested,
    )
  }
  function open(name, arg) {
    if (name === 'yard' && arg?.startsWith('fit-') && condition(s)) {
      const slot = parts[arg.slice(4)]?.slot
      const match = vessel(s).sections.find((q) => q.lost && q.slot === slot)
      return repairs(s.hull, match?.i, arg.slice(4))
    }
    if (name === 'repairs') return repairs(arg == null ? undefined : +arg)
    if (name === 'pilots') return openPilots(arg == null ? undefined : { id: +arg })
    if (name === 'wingService') return openWingService(arg == null ? undefined : +arg)
    if (name === 'air')
      return openHangar({ id: arg == null ? s.hull : +arg, returnTo: panel === 'fleet' ? 'fleet' : null })
    if (name === 'foundry') return openYard({ id: null, fit: newGrid(s) })
    if (name === 'yard')
      return openYard(
        arg === 'new'
          ? { id: null }
          : arg?.startsWith('fit-')
            ? { equip: arg.slice(4) }
            : { id: arg == null ? s.hull : +arg },
      )
    if (name === 'recycle') {
      const id = +arg
      if (!s.owned.includes(id) || condition(s, id) || id < 4 || s.escort === id || s.hull === id) return
      const f = fitFor(s, id)
      dialog(
        'recycle',
        top('Decommission reserve', 'Recycle ' + f.name + '?') +
          text(
            'Dismantling this ship permanently frees its berth. Recover ' +
              Math.floor(chassisCost(f) / 2) +
              ' alloy and return all modules to storage.',
          ) +
          foot(button('fleet', 'Cancel', 'left') + button('scrap:' + id, 'Recycle', 'trash')),
      )
      return
    }
    if (name === 'inspect') {
      const id = arg == null ? s.hull : +arg
      if (condition(s, id)) return repairs(id)
      dialog(name, inspection(s, id), 'wide')
      inspector = attachModel(content, s, id)
      return
    }
    const large = ['lab', 'fleet', 'atlas']
    const html = callout(s, name, arg, payload, !!cloud && !drillActive)
    if (!html) return
    dialog(
      name,
      html,
      large.includes(name)
        ? 'wide'
        : ['help', 'journal', 'economy', 'raids'].includes(name)
          ? 'medium'
          : '',
    )
    if (name === 'lab' && arg && q('tech-' + arg)) q('tech-' + arg).scrollIntoView({ block: 'nearest' })
  }
  function hide() {
    inspector?.dispose()
    inspector = null
    modal.close()
    panel = ''
    returnScreen = ''
  }
  function dismiss() {
    if (panel === 'yard' || panel === 'air') return inspector?.cancel()
    if (mission) {
      if (panel === 'help') return interrupt(false)
      if (panel === 'interrupt') {
        hide()
        mission.plan(false)
        return
      }
      if (panel === 'returnCheck') return interrupt(false)
      return bridge()
    }
    if (returnScreen) {
      const prev = returnScreen
      returnScreen = ''
      open(prev)
    } else hide()
  }
  function interrupt() {
    if (!mission) return
    const g = mission.g
    dialog(
      'interrupt',
      top(byId[s.here].name + ' orbit', 'Flight paused') +
        text('Time is stopped. Resume piloting or open tactical pause to plot your next burn.') +
        `<div class="menuList">
        ${cmd('resume', 'Resume', 'play') + cmd('planAgain', 'Plan orders', 'target')}
        ${cmd('help:combat', 'Flight manual', 'help') + (g.mode === 'fight' ? '' : cmd('retry', 'Retry', 'reset'))}
        ${(g.test ? cmd('backYard', 'End trial', 'yard') : cmd('leave', g.mode === 'fight' ? 'Withdraw' : 'System map', 'system')) + cmd('audio', 'Sound', 'sound')}
        ${cmd('cinema', 'Hide controls', 'expand')}
       </div>`,
    )
  }
  function bridge() {
    if (design && mission?.g.test) return returnToYard()
    if (mission) {
      mission.destroy()
      mission = null
    }
    hide()
    strategy.hidden = false
    selected = s.here
    fast = false
    update()
    map.resize()
    document.activeElement?.blur()
  }
  let drillApproach
  function fleetIntercept(practice = false, retry = false) {
    if (!practice) {
      if (!encounter(s) || availableSalvage(s, s.here)) return
      const blockedBy = interceptBlocker(s)
      if (blockedBy != null) return repairs(blockedBy)
    }
    if (mission) bridge()
    hide()
    strategy.hidden = true
    q('solToast').hidden = true
    const current = practice
      ? {
          ...structuredClone(s),
          here: retry ? drillApproach.here : 'earth',
          day: 0,
          damage: undefined,
          airDamage: undefined,
          escort: null,
        }
      : s
    const leave = () => {
      orbit.destroy()
      orbit = null
    }
    orbit = fleetDeck(q('orbital'), current, {
      practice,
      preset: retry ? drillApproach.settings : null,
      exit: () => {
        leave()
        bridge()
      },
      engage(entry, settings) {
        if (practice) drillApproach = { here: current.here, settings }
        leave()
        start(practice ? 'ambush' : 'fight', false, entry, current)
      },
    })
  }
  function openRings() {
    hide()
    strategy.hidden = true
    q('solToast').hidden = true
    orbit = intoRings(q('ringFlight'), s, () => {
      orbit = null
      strategy.hidden = false
      update()
      map.resize()
      q('solHead').querySelector('[data-cmd="menu"]').focus({ preventScroll: true })
    })
    document.activeElement?.blur()
  }
  function openOrbit(practice) {
    if (!practice && barred(s, 'fly')) return repairs(stranded(s))
    if (!practice && (selected === s.here || gate(s, selected))) return
    const origin = selected
    const boost = fast
    hide()
    strategy.hidden = true
    q('solToast').hidden = true
    orbit = orbitalDeck(q('orbital'), s, {
      practice,
      selected,
      fast,
      commit: apply,
      intercept() {
        orbit.destroy()
        orbit = null
        fleetIntercept(true)
      },
      exit(arrival) {
        orbit.destroy()
        orbit = null
        bridge()
        if (arrival) {
          choose(s.here, true, true)
          if (!arrival.news?.length)
            toast('Docked at ' + byId[s.here].name + ' · ' + arrival.days + ' days')
        } else {
          selected = origin
          fast = boost
          update()
        }
      },
    })
  }
  function start(mode, guide = false, entry = null, formation = s) {
    const n = byId[s.here]
    if (mode !== 'ambush' && mode !== 'drift' && barred(s, mode)) return repairs(s.hull)
    if (mode === 'fight' && (!encounter(s) || availableSalvage(s, s.here))) return
    if (mode === 'extract' && (!n.ore || hostile(s, n.id))) return
    if (mode === 'salvage' && !availableSalvage(s, n.id)) return
    mission?.destroy()
    q('solToast').hidden = true
    hide()
    strategy.hidden = true
    const state = mode === 'trial' ? trialState(s, design.id, design.fit) : formation
    mission = sortie(state, mode, {
      insertion: entry || (mode === 'fight' && !guide && !pilotDrill),
      range: !!design?.airSeed,
      guide,
      finish,
      menu: interrupt,
      settle: (g) => apply('battle', g),
    })
    document.activeElement?.blur()
  }
  function planAttack(mode = 'fight') {
    start(mode)
    if (!mission?.g.target) return
    mission.g.part = 5
    mission.handle('watch')
    mission.handle('inspectSystems')
  }
  function finish(g) {
    if (g.mode === 'ambush') {
      const entry = g.orbit.entry
      const won = g.phase === 'victory'
      dialog(
        'result',
        top('Flight school · ' + g.site.name, won ? 'Fleet intercepted' : 'Carrier disabled', 'bridge') +
          text(
            (entry.position.x < 0 ? 'Stern sweep' : 'Head-on') +
              ' · ' +
              (entry.bank
                ? Math.abs(entry.bank) + '° ' + (entry.bank > 0 ? 'above' : 'below') + ' the enemy plane'
                : 'In the enemy plane') +
              '. Your campaign is unchanged.',
          ) +
          tags([
            ['Gravity turn', Math.round((entry.bend * 180) / Math.PI) + '°'],
            ['Time masked', Math.round(entry.cover) + ' s'],
            ['Enemies down', g.kills + g.boarded],
            ['Hull', Math.max(0, Math.ceil((100 * g.ship.hp) / g.ship.max)) + '%'],
          ]) +
          report(g) +
          foot(button('bridge', 'System map', 'system') + launch('retry', 'Fly again', 'reset')),
      )
      return
    }
    if (g.mode === 'drift') {
      const success = g.phase === 'victory'
      dialog(
        'result',
        top('Flight school · Drift run', success ? 'Velocity matched' : 'Wreck out of reach', 'bridge') +
          text(
            success
              ? 'Your carrier held its position alongside the drifting wreck for 1.6 seconds.'
              : 'The 65-second exercise window closed. Use the blue stopping marker to plan your braking burn.',
          ) +
          tags([
            ['Peak speed', Math.round(g.peak) + ' u/s'],
            ['Contacts', g.impacts],
            ['Final slip', success ? g.slip.toFixed(2) + ' u/s' : '—'],
            ['Time', (g.elapsed - g.started).toFixed(1) + ' s'],
          ]) +
          text(
            'Your campaign is unchanged. Try holding A or D as you coast to turn without changing your path.',
          ) +
          foot(
            button('bridge', 'System map', 'system') +
              button('free', 'Free flight', 'ship') +
              launch('retry', 'Fly again', 'reset'),
          ),
      )
      return
    }
    if (g.test) {
      dialog(
        'trialResult',
        top(
          design?.airSeed ? 'Air wing simulation' : 'Shipyard simulation',
          g.phase === 'defeat' ? 'Trial ended' : 'Trial complete',
          'backYard',
        ) +
          text(
            g.ship.name +
              ' · Your draft is ready for further changes. The simulation used no campaign time or resources.',
          ) +
          (manifest(g.prizes) ? text('Intact in simulation · ' + manifest(g.prizes)) : '') +
          tags([
            ['Damage', Math.round(g.damage)],
            ['Intercepts', g.intercepts],
            ['Hull', Math.ceil((g.ship.hp / g.ship.max) * 100) + '%'],
            ['Flight', Math.ceil(g.elapsed) + ' s'],
          ]) +
          report(g) +
          foot(
            button('retry', 'Retry', 'reset') +
              launch('backYard', design?.airSeed ? 'Air wing' : 'Shipyard', 'yard'),
          ),
      )
      return
    }
    const n = byId[s.here]
    if (g.phase === 'defeat') {
      const tip =
        !has(s, 'coil') && clear(s, 'earth')
          ? 'A railgun can punch through a line of enemies. Research it at the lab or commission an escort at the yard.'
          : g.grade >= 3
            ? 'A red targeting line stops tracking before the beam fires. Jam the emitter, or burn sideways to evade the shot.'
            : 'Use a salvo and strike drones together. Save flak for incoming missiles, then repair before the next pass.'
      dialog(
        'result',
        top(n.name + ' orbit', 'Carrier disabled', 'bridge') +
          text(tip) +
          tags([
            ['Disabled', g.kills + g.boarded],
            ['Intercepts', g.intercepts],
            ['Flight time', Math.ceil(g.elapsed) + 's'],
          ]) +
          report(g) +
          text(
            'The wreck needs a shipyard. A tug and reserve rebuild are available even with no alloy. No salvage was collected.',
          ) +
          foot(
            button('bridge', 'System map', 'system') +
              launch('repairs:' + s.hull, 'Damage control', 'repair'),
          ),
      )
      return
    }
    if (!g.combat) {
      const r = g.mine ? apply('extract', g.collected) : apply('dock')
      if (!r) return bridge()
      const title = g.mine ? 'Cargo secured' : 'Wreck recovered'
      const extra = g.mine
        ? 'Your mining drones refined ' + r.amount + ' alloy in five campaign days.'
        : 'Docking preserved extra hardware. The cargo includes a bonus core.'
      const action =
        g.mine && !s.bases.includes(s.here)
          ? button('buildInfo', 'Build mine', 'base')
          : button('bridge', 'Map', 'system')
      const hint = objective(s)
      dialog(
        'result',
        top(n.name, title, 'bridge') +
          text(extra + (r.frames ? ' Hull kits recovered · ' + r.frames + '.' : '')) +
          damageNotice(s) +
          wingNotice(s) +
          tags([
            ['Alloy', '+' + (r.amount || r.gain[0])],
            ['Cores', '+' + (r.gain?.[1] || 0)],
            ['From outposts', '+' + r.extra],
          ]) +
          (r.loot?.length
            ? cargo(
                Object.fromEntries(
                  r.loot.map((k) => [k, (r.intact[k] || 0) + Number(r.unlocks.includes(k))]),
                ),
                true,
              ) + (r.scrap ? text('Recycled ' + r.scrap + ' surplus modules for alloy.') : '')
            : text('Next order · ' + hint.task)) +
          foot(action + launch('next', 'Next order')),
      )
      return
    }
    const r = g.receipt ?? apply('battle', g)
    if (!r) return bridge()
    const result = r.ending
      ? 'Sol liberated'
      : g.info.type === 'patrol'
        ? 'Patrol complete'
        : g.info.type === 'raid'
          ? 'Raid stopped'
          : 'Orbit secured'
    const line = r.ending
      ? 'The invasion fleet has lost its command ship. Earth is safe. Freely explore the system or face the remnant at Pluto.'
      : g.info.type === 'siege'
        ? n.after
        : 'The remaining contacts have withdrawn. Recovery ships are standing by.'
    const reward = s.wreck[s.here]
    dialog(
      'result',
      top(n.name + ' / ' + (r.ending ? 'Campaign complete' : 'After action'), result, 'bridge') +
        text(line) +
        tags([
          ['Destroyed', g.kills],
          ['Captured', g.boarded],
          ['Intercepts', g.intercepts],
          ['Hull', hullPercent(s) + '%'],
        ]) +
        `<div class="loot">${icon('salvage', 22)} Wreck estimate ${amounts(reward)}</div>` +
        cargo(g.prizes) +
        text(
          (manifest(g.prizes) ? '' : 'No intact equipment. ') +
            'Flying salvage adds a core and 10 alloy. ' +
            (r.lost ? 'Lost ' + r.lost + ' module' + (r.lost === 1 ? '' : 's') + '. ' : '') +
            (r.frames ? 'Hull kits in wreck · ' + r.frames + '. ' : '') +
            (manifest(r.returns) ? 'Own parts adrift · ' + manifest(r.returns) + '. ' : '') +
            (s.damage
              ? 'Damage carries into the next battle.'
              : s.airDamage
                ? 'Carrier hulls intact.'
                : 'Fleet intact.'),
        ) +
        report(g) +
        damageNotice(s) +
        foot(button('recover', 'Salvage drones', 'drone') + launch('salvage', 'Fly salvage', 'go')),
    )
  }
  function next() {
    if (mission) bridge()
    else hide()
    const g = objective(s)
    if (g.kind === 'research') {
      choose(s.here)
      open('lab', g.project)
    } else if (g.kind === 'explore') open('atlas')
    else choose(g.id)
  }
  function saveFile() {
    const blob = new Blob([JSON.stringify(s, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'Orbital-Vanguard-Day-' + (s.day + 1) + '.json'
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
  }
  q('importSave').onchange = async (e) => {
    const f = e.target.files[0]
    if (!f) return
    e.target.value = ''
    try {
      payload = f.size <= 262144 ? readSave(await f.text()) : null
    } catch {
      payload = null
    }
    if (payload) open('restore')
    else
      dialog(
        'invalid',
        top('Invalid file', 'Import failed') +
          text(
            'Choose a JSON save exported by this version of Orbital Vanguard. Your current progress is unchanged.',
          ) +
          foot(button('menu', 'Menu', 'left')),
      )
  }
  function travel() {
    if (barred(s, 'fly')) return repairs(stranded(s))
    const r = apply('fly', { id: selected, fast })
    if (!r) return update()
    fast = false
    sound('launch')
    const duration = map.reduced.matches ? 230 : clampDuration(r.days)
    const start = performance.now()
    transit = r
    traveling(s, r)
    const fly = (t) => {
      if (transit !== r) return
      const u = Math.min(1, Math.max(0, (t - start) / duration))
      map.crossing(r, u * u * (3 - 2 * u))
      q('transitDays').textContent = Math.ceil(r.days * (1 - u)) + ' days to arrival'
      q('transitProgress').style.transform = 'scaleX(' + u + ')'
      if (u < 1) requestAnimationFrame(fly)
      else arrive()
    }
    requestAnimationFrame(fly)
  }
  function clampDuration(days) {
    return Math.min(4400, 1650 + days * 38)
  }
  function arrive() {
    if (!transit) return
    const r = transit
    transit = null
    strategy.classList.remove('transferring')
    q('flightInfo').hidden = true
    map.landed()
    choose(s.here, false, true)
    sound('select')
    toast(
      'Arrived at ' +
        byId[s.here].name +
        ' · ' +
        r.days +
        ' days' +
        (r.extra ? ' · +' + r.extra + ' alloy' : ''),
    )
  }
  function action(raw) {
    const [type, arg] = raw.split(':')
    if (transit) {
      if (type === 'skip') arrive()
      return
    }
    if (type === 'audio') {
      audio()
      audioIcons()
      return
    }
    if (type === 'screen') {
      screen()
      return
    }
    if (orbit) return
    if (mission && !modal.open) {
      if (type === 'leave' && mission.g.mode !== 'fight') bridge()
      else mission.handle(type, arg)
      return
    }
    if (type !== 'select') sound('click')
    switch (type) {
      case 'pilotBrief':
        if (pilotDrill && !mission) {
          dialog(
            'pilotBrief',
            top('Rescue drill   /   Saturn', 'Rescue under fire', 'pilots') +
              text(
                'The bridge crew will fly the Phalanx and launch your fighters. Watch Echo’s interceptor. If a pilot ejects, the battle will pause.',
              ) +
              '<div class="prTutorial">' +
              icon('beacon', 24) +
              '<div><b>Tap Rescue or press B</b><span>Follow the drone until the pilot is safe. You can also resume with Space to try a late pickup.</span></div></div>' +
              text(
                'Start from the approach to Saturn. This replaces only the rescue drill in this tab. Your campaign and workshop stay separate.',
              ) +
              foot(
                button('pilots', 'Orbital rescue', 'left') + launch('pilotFlight', 'Begin drill', 'battle'),
              ),
          )
        }
        break
      case 'pilotFlight':
        if (pilotDrill && !mission && panel === 'pilotBrief') {
          s = approachSeed()
          saved()
          try {
            history.replaceState(null, '', '#rescue-drill')
          } catch {}
          bridge()
          start('fight', true)
        }
        break
      case 'startPilotDrill':
      case 'startWingDrill':
      case 'startDrill':
      case 'exitDrill':
      case 'restartDrill': {
        if (mission || workshopActive) return
        if (
          (type === 'startDrill' || type === 'startWingDrill' || type === 'startPilotDrill') &&
          !drillActive
        ) {
          campaignBeforeDrill = profile
          changeDrill(type === 'startWingDrill', type === 'startPilotDrill')
          profile = load(cloud)
          s = profile.state
        } else if (type === 'exitDrill' && drillActive) {
          changeDrill()
          profile = campaignBeforeDrill || load(cloud)
          s = profile.state
          campaignBeforeDrill = null
        } else if (type === 'restartDrill' && drillActive) {
          s = drillSeed()
          saved()
        } else return
        saveStatus()
        payload = design = null
        clearTimeout(toastId)
        q('solToast').hidden = true
        q('profileTitle').textContent = drillActive ? drillName() : 'Vanguard'
        bridge()
        map.reset()
        if (pilotDrill) openPilots()
        else if (wingDrill) openWingService()
        else if (drillActive) repairs()
        else toast('Returned to your campaign')
        break
      }
      case 'drillMars':
        if (drillActive && s.here === 'earth' && !barred(s, 'fly')) {
          hide()
          choose('mars')
          travel()
        }
        break
      case 'switchProfile': {
        if (mission || drillActive || panel !== 'menu') return
        const previous = profile
        changeProfile()
        profile = otherProfile || load(cloud)
        s = profile.state
        otherProfile = previous
        payload = design = null
        clearTimeout(toastId)
        q('solToast').hidden = true
        saveStatus()
        q('profileTitle').textContent = workshopActive ? 'Workshop' : 'Vanguard'
        bridge()
        map.reset()
        if (workshopActive) openYard(workshopEntry(s))
        else toast('Returned to your campaign')
        break
      }
      case 'inspectDamage': {
        const [side, n] = arg.split('-').map(Number)
        const ship = mission?.g.humans[side],
          hit = ship?.sections[n]
        if (!hit?.cell || mission.g.phase === 'active') return
        const cursor = { ...design?.cursor, active: positionId(hit.cell), move: false }
        if (design && mission.g.test) {
          design = { ...design, stress: true, cursor, camera: null }
          returnToYard()
        } else if (condition(s, ship.fleetId)) repairs(ship.fleetId, n)
        else openYard({ id: ship.fleetId, stress: true, cursor })
        break
      }
      case 'backYard':
        returnToYard()
        break
      case 'scrap': {
        const r = apply('recycle', +arg)
        if (r) {
          update()
          open('fleet')
          toast('Recovered ' + r.amount + ' alloy and stored parts')
        }
        break
      }
      case 'close':
        dismiss()
        break
      case 'resume':
        hide()
        mission.plan(false)
        break
      case 'cinema':
        hide()
        mission.plan(false)
        mission.handle('cinema')
        break
      case 'planAgain':
        hide()
        mission.plan(true)
        break
      case 'retry':
        if (mission.g.mode === 'ambush') return fleetIntercept(true, true)
        if (mission.g.mode !== 'fight') start(mission.g.mode)
        break
      case 'withdraw':
        if (mission && apply('withdraw', mission.g)) {
          bridge()
          if (survivors(s).length) openPilots()
          else if (s.damage) repairs()
          else if (s.airDamage) openWingService()
          else toast('Withdrew · Fleet intact')
        }
        break
      case 'leave':
        if (mission?.g.mode === 'fight') {
          dialog(
            'returnCheck',
            top('Disengage', 'Withdraw from battle?') +
              text(
                'Return to orbit with the damage you have taken. One campaign day will pass. You can recover the wreck only after a victory.',
              ) +
              foot(button('interrupt', 'Go back', 'left') + button('withdraw', 'Withdraw', 'system')),
          )
          break
        }
        dialog(
          'returnCheck',
          top('Disengage', 'End this flight?') +
            text('Return to the pre-launch checkpoint. You will lose only this flight’s progress.') +
            foot(button('interrupt', 'Go back', 'left') + button('bridge', 'Leave flight', 'system')),
        )
        break
      case 'interrupt':
        interrupt()
        break
      case 'bridge':
        bridge()
        break
      case 'overview':
      case 'locate':
        hide()
        choose(s.here)
        map.reset()
        break
      case 'select':
        hide()
        if (selected === arg && s.here === arg && clear(s, 'earth')) open('local')
        else choose(arg)
        break
      case 'model':
        inspector?.model(arg)
        break
      case 'orbits':
        if (map.change()) toast('Drag to rotate · Tap a planet twice to zoom', 2950)
        break
      case 'zoomIn':
        map.zoom(1)
        break
      case 'zoomOut':
        map.zoom(-1)
        break
      case 'next':
        next()
        break
      case 'help':
        open('help', arg)
        break
      case 'unlock': {
        const t = techs[arg]
        if (!clear(s, t.need)) {
          hide()
          choose(t.need)
        } else open('lab', t.prev)
        break
      }
      case 'study':
        if (apply('research', arg)) {
          sound('refit')
          hide()
          choose(s.here, false, true)
          toast(techs[arg].name + ' installed · ' + techs[arg].days + ' days')
        }
        break
      case 'commission':
      case 'escort':
      case 'flag':
      case 'unassign':
        if (apply(type === 'unassign' ? 'escort' : type, type === 'unassign' ? null : +arg)) {
          sound(type === 'commission' ? 'refit' : 'select')
          update()
          open('fleet')
        }
        break
      case 'defend':
        if (apply('defend', arg)) {
          update()
          open('raids')
          sound('blocked')
        }
        break
      case 'ambush':
        fleetIntercept(true)
        break
      case 'rings':
        openRings()
        break
      case 'flank':
        fleetIntercept()
        break
      case 'planAttack':
        planAttack()
        break
      case 'drift':
      case 'free':
      case 'fight':
      case 'salvage':
      case 'extract':
        start(type)
        break
      case 'recover': {
        const r = apply('recover')
        if (!r) return
        bridge()
        sound('refit')
        toast(
          '+' +
            r.gain[0] +
            ' alloy · +' +
            r.gain[1] +
            (r.gain[1] === 1 ? ' core' : ' cores') +
            (r.frames ? ' · ' + r.frames + ' hull kit' + (r.frames === 1 ? '' : 's') : '') +
            (r.loot.length
              ? ' · ' +
                r.loot.map((k) => (r.intact[k] > 1 ? r.intact[k] + '× ' : '') + parts[k].name).join(', ') +
                ' delivered to Shipyard'
              : ''),
          r.loot.length ? 5300 : 2400,
        )
        break
      }
      case 'autoMine': {
        const r = apply('extract', [0, 0, 0])
        if (!r) return
        bridge()
        sound('refit')
        toast('Drones returned · +' + r.amount + ' alloy')
        break
      }
      case 'buildInfo':
        if (mission) bridge()
        open(type)
        break
      case 'build':
        if (apply('build')) {
          bridge()
          sound('refit')
          toast('Mine online at ' + byId[s.here].name)
        }
        break
      case 'orbit':
        openOrbit(true)
        break
      case 'intercept':
        openOrbit(false)
        break
      case 'travelMode':
        open(type, selected)
        break
      case 'fly':
        travel()
        break
      case 'normal':
      case 'fast':
        fast = type === 'fast'
        hide()
        update()
        break
      case 'skirmish':
        hide()
        sol.hidden = true
        skirmish()
        break
      case 'copyCode': {
        const out = q('solCode')
        out.focus()
        out.select()
        let copied = false
        try {
          copied = document.execCommand('copy')
        } catch {}
        q('solCodeError').textContent = copied ? 'Code copied.' : 'Code selected. Use Copy on your device.'
        break
      }
      case 'reviewCode': {
        payload = unpackSave(q('solCode').value)
        if (payload) open('restore')
        else q('solCodeError').textContent = 'Check the code. Your current progress is unchanged.'
        break
      }
      case 'cloud':
        if (!drillActive && !mission) sync.open()
        break
      case 'sync':
        sync.handle(arg)
        break
      case 'export':
        saveFile()
        break
      case 'import':
        q('importSave').click()
        break
      case 'confirmRestore':
      case 'confirmRestart':
        s = type === 'confirmRestore' ? payload : seedGame()
        payload = null
        saved()
        bridge()
        map.reset()
        if (workshopActive && type === 'confirmRestart') openYard(workshopEntry(s))
        else toast(type === 'confirmRestore' ? 'Campaign restored' : 'New campaign started')
        break
      default:
        open(type, arg)
    }
  }
  sol.addEventListener('click', (e) => {
    const b = e.target.closest('[data-cmd]')
    if (!b || b.disabled) return
    action(b.dataset.cmd)
  })
  modal.oncancel = (e) => {
    e.preventDefault()
    dismiss()
  }
  modal.onclick = (e) => {
    if (e.target === modal) dismiss()
  }
  function key(e) {
    if (orbit) return orbit.key(e)
    if (modal.open) {
      if (panel === 'travelMode' && e.code === 'KeyG' && !e.repeat) openOrbit(false)
      return
    }
    if (transit) {
      if (['Escape', 'Enter', 'Space'].includes(e.code)) {
        e.preventDefault()
        arrive()
      }
      return
    }
    if (mission) {
      mission.input(e)
      return
    }
    if (e.repeat) return
    if (e.code === 'Escape') {
      if (selected !== s.here) choose(s.here)
      else open('menu')
    }
    if (e.code === 'Enter' && document.activeElement === document.body)
      q('briefing').querySelector('.solLaunch')?.click()
    if (e.key === '+' || e.key === '=') map.zoom(1)
    if (e.key === '-') map.zoom(-1)
    if (e.key === 'Home') {
      choose(s.here)
      map.reset()
    }
    if (e.code === 'KeyI') return fleetIntercept(!encounter(s) || !!availableSalvage(s, s.here))
    if (e.code === 'KeyG') openOrbit(selected === s.here || !!gate(s, selected))
    if (e.code === 'KeyR') openRings()
    if (e.code === 'KeyO') action('orbits')
    if (e.code === 'KeyD') repairs()
    if (e.code === 'KeyP') openPilots()
    if (e.code === 'KeyA') open('air')
    if (e.code === 'KeyY') open('yard')
    if (e.code === 'KeyB') open('foundry')
    if (e.code === 'KeyL') open('lab')
    if (e.code === 'KeyF') open('fleet')
    if (e.code === 'KeyV') open('inspect')
    if (e.code === 'KeyN') next()
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault()
      const i = sites.findIndex((n) => n.id === selected)
      choose(sites[(i + sites.length + (e.key === 'ArrowRight' ? 1 : -1)) % sites.length].id)
    }
  }
  const pause = () => {
    mission?.autoPause()
    orbit?.autoPause()
  }
  window.addEventListener('blur', pause)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause()
  })
  function show() {
    sol.hidden = false
    saveStatus()
    update()
    map.resize()
    audioIcons()
  }
  show()
  if (cloud && location.pathname === '/transfer') sync.receive()
  else if (
    workshopActive &&
    location.hash === '#workshop/breach' &&
    trialState(s, null, fromPlan(s, null, showcase[1]))
  ) {
    design = { id: null, fit: fromPlan(s, null, showcase[1]) }
    planAttack('trial')
  } else if (location.hash === '#workshop/wing') openHangar()
  else if (workshopActive) openYard(workshopEntry(s))
  else {
    if (location.hash === '#breach' && encounter(s) && !availableSalvage(s, s.here)) {
      planAttack()
    }
    if (pilotDrill && location.hash === '#rescue-flight') action('pilotBrief')
    else if (pilotDrill || location.hash === '#pilots') openPilots()
    else if (wingDrill || location.hash === '#wing-service') openWingService()
    else if (drillActive || location.hash === '#damage') repairs()
    if (['#orbit', '#gravity'].includes(location.hash)) openOrbit(true)
    if (location.hash === '#drift') start('drift')
    if (location.hash === '#rings' || (!location.hash && document.body.hasAttribute('data-rings')))
      openRings()
    if (['#ambush', '#flank', '#intercept'].includes(location.hash)) fleetIntercept(true)
    if (location.hash === '#wing') openHangar()
    if (location.hash === '#cloud') sync.open()
    if (location.hash === '#plans') openYard({ id: null, fit: newGrid(s), library: true })
    if (location.hash === '#shipyard') openYard()
    if (location.hash === '#build') open('foundry')
    if (location.hash === '#asteria') openYard({ id: null, fit: fromPlan(s, null, asteria) })
  }
  return {
    show,
    key,
    get active() {
      return !sol.hidden
    },
  }
}
