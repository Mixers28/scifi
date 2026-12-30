import { fleet, number, pad } from '../fleet.js'
import { icon } from '../icons.js'
import { sound } from '../sound.js'
import { condition } from './integrity.js'
import { byId } from './atlas.js'
import { date } from './campaign.js'
import { amounts } from './dashboard.js'
import {
  plans,
  onFile,
  fromPlan,
  planIndex,
  maxPlans,
  fitFor,
  frameCost,
  frameLock,
  hardware,
  locked,
  modules,
  newFit,
  order,
  paint,
  partName,
  parts,
  profile,
  salvageParts,
  sameFit,
  shipName,
  sockets,
  spare,
  stock,
  validName,
} from './yard.js'
import { isGrid } from './grid.js'
import { newGrid, hullLabel, hullSize } from './yard.js'
import { yardView } from './yardView.js'
import { exportDesign } from './glb.js'
import { workshopActive, workshopLibrary, workshopDesign, untouchedExample } from './workshop.js'

const button = (op, ic, label, title = label, extra = '') =>
  `<button type="button" data-yd="${op}" title="${title}" aria-label="${title}" ${extra}>${ic ? icon(ic, 18) : ''}${label ? '<span>' + label + '</span>' : ''}</button>`
const ico = {
  battery: 'crosshair',
  rotary: 'battle',
  bastion: 'flak',
  spinal: 'rail',
  prism: 'beam',
  main: 'engine',
  boost: 'speed',
  vector: 'engine',
  cruise: 'orbit',
  rift: 'core',
  mixed: 'drone',
  strike: 'strike',
  drill: 'mine',
  hospital: 'repair',
  hive: 'drone',
  solar: 'system',
  slim: 'minus',
  double: 'plus',
  core: 'core',
  bare: 'plus',
  armor: 'shield',
  radiator: 'heat',
  ring: 'orbit',
  veil: 'shield',
}
const pinOrder = ['gun', 'extra', 'engine', 'power', 'bay']
export function yardHTML(s) {
  const place = byId[s.here].name
  return `<header class="ydTop">
   <div class="ydTitle">${icon('yard', 29)}<h2 id="modalHeading">${workshopActive ? 'Workshop' : 'Shipyard'}</h2><i></i><span>${place} orbit${workshopActive ? ' · Separate save' : ''}</span></div>
   <div class="ydBalances">${button('construct', 'cube', 'Build hull', 'Build a custom hull from scratch', 'id="yardConstruct"')}<span id="yardDate"></span><div id="yardStock"></div>${button('exit', 'close', '', 'Close shipyard')}</div>
 </header>
 <div class="ydBody">
   <section class="ydLeft">
    <div class="ydToolbar">
      <div class="ydShips"><label class="ydSelect"><select id="yardShip" aria-label="Ship to refit"></select><span id="berthLabel"></span>${icon('down', 15)}</label>
       ${button('new', 'plus', 'New ship', 'Start a new ship', 'id="yardNew"')}</div>
      <label class="ydFrame ydSelect" hidden><select id="yardFrame" aria-label="Carrier frame"></select><span id="frameLabel"></span>${icon('down', 15)}</label>
      <div class="ydViews">
       ${button('air', 'strike', 'Air wing', 'Design small craft and assign to this ship', 'id="yardAir"')}
       ${button('plans', 'bookLog', 'Plans', 'Save or load a blueprint', 'id="yardPlans"')}
       ${button('split', 'expand', 'Explode', 'Separate fitted modules', 'id="splitView" aria-pressed="false"')}
       ${button('glb', 'export', 'GLB', 'Download this 3D model as a GLB file', 'id="exportModel"')}
      </div>
    </div>
    <section class="ydConfig">
      <label class="ydName" title="Name this ship">${icon('pencil', 16)}<input id="yardName" type="text" spellcheck="false" maxlength="18" autocomplete="off" placeholder="Name your ship" aria-label="Ship name"></label>
      <span class="ydClass" id="currentFrame"></span>
      <div class="ydPaint" aria-label="Paint scheme">${paint.map((color, i) => button('paint:' + i, null, '', ['Signal orange', 'Turquoise', 'Crimson', 'Gold', 'Violet', 'Emerald'][i], 'style="--paint:' + color + '"')).join('')}</div>
    </section>
    <div id="dockScene">
     <div class="dockPlanet"></div>
     <div class="ydGrid"></div>
     <div id="dockCanvas" role="application" tabindex="0" aria-label="3D hull, drag or use arrows to rotate. Zoom with pinch or wheel. Select a module to edit it."></div>
     <svg id="dockWires" aria-hidden="true"></svg>
     <div id="buildStrip" hidden><div>${icon('yard', 19)}<b id="buildPhase"></b></div><div><span id="buildPercent"></span>${button('skipBuild', 'go', 'Skip', 'Skip construction animation')}</div></div>
     <div id="dockPins">${pinOrder
       .map((key) => {
         const sock = sockets.find((v) => v.id === key)
         return `<button data-yd="slot:${key}" data-hardpoint="${key}" aria-label="${sock.name} mount">${icon(sock.icon, 19)}<span><small>${sock.name}</small><b></b></span></button>`
       })
       .join('')}</div>
     <div class="yardControls"><div>${icon('orbit', 17)}<small id="dockNote">Drag to rotate · Select a mount</small></div>
     <div>${button('out', 'minus', '', 'Zoom out') + button('home', 'locate', '', 'Reset view') + button('in', 'plus', '', 'Zoom in')}</div></div>
    </div>
    <div class="ydComparison"><div class="ydMeters" id="designStats"></div>${button('spec', 'right', '', 'Compare detailed performance', 'id="yardDetails"')}</div>
   </section>
   <section class="ydRight">
      <div class="ydHead"><div><small class="eyebrow bars" id="yardCount"></small><h3 id="yardCategory"></h3></div><div>${button('remove', 'minus', '', 'Remove module from draft', 'id="clearSlot"') + button('prev', 'left', '', 'Previous mount') + button('next', 'right', '', 'Next mount')}</div></div>
      <div id="rack" tabindex="-1"></div>
      <div class="ydCargo" id="yardCargo"></div>
   </section>
 </div>
 <footer class="ydFoot">
  <div class="ydCost"><div class="ydCostTitle" id="yardMessage" role="status"></div><div id="yardCost"></div></div>
  <div class="ydCommit">
   ${button('reset', 'reset', 'Reset', 'Undo changes', 'id="yardReset"') + button('stock', 'plus', 'Fit basics', 'Fill all empty mounts with standard parts', 'id="yardStockFit"')}
   ${button('test', 'battle', 'Test flight', 'Combat simulation, no resources spent', 'id="yardTrial"')}
   ${button('apply', 'go', 'Refit', 'Review costs', 'id="yardApply" class="primary"')}
  </div>
 </footer>
 <div class="ydShield" id="yardConfirm" hidden><section aria-labelledby="confirmationTitle" role="alertdialog" aria-modal="true"></section></div>`
}

export function shipyard(panel, s, seed, events) {
  const q = (id) => panel.querySelector('#' + id)
  const trigger = new AbortController()
  const listen = (el, type, fn) => el.addEventListener(type, fn, { signal: trigger.signal })
  const yard = yardView(panel, s.here, go)
  let id = seed?.id === undefined ? s.hull : seed.id
  let fit = seed?.fit ? { ...seed.fit } : id === null ? newFit(s) : { ...fitFor(s, id) }
  let slot = seed?.slot || 'gun',
    decide = null,
    undo = null,
    notice = '',
    feedback = 0
  const initial = () => (id === null ? newFit(s) : fitFor(s, id))
  const dirty = () => !sameFit(fit, initial())
  const safe = () => hardware(s, { ...fit, name: validName(fit.name) ? fit.name : 'Prototype' })
  function go(k) {
    if (!sockets.find((j) => j.id === k)) return
    slot = k
    sound('select')
    refresh()
    scrollToChoice()
  }
  function headline() {
    q('yardShip').innerHTML =
      (id === null ? '<option value="new">New build</option>' : '') +
      s.owned
        .map(
          (i) =>
            `<option value="${i}">${s.hull === i ? 'Flagship' : s.escort === i ? 'Escort' : 'Reserve'} · ${shipName(s, i)}</option>`,
        )
        .join('')
    q('yardShip').value = id === null ? 'new' : String(id)
    q('berthLabel').textContent = id === null ? 'New' : shipName(s, id)
    q('yardShip').title = q('yardShip').selectedOptions[0].textContent
    q('yardFrame').innerHTML = fleet
      .map(
        (h, i) =>
          `<option value="${i}">${h.name} · ${h.length} m${id === null ? ' · ' + (frameLock(s, i) || frameCost(i) + ' alloy') : ''}</option>`,
      )
      .join('')
    q('yardFrame').value = String(fit.frame)
    q('yardFrame').disabled = id !== null
    q('yardFrame').parentElement.hidden = id !== null
    q('currentFrame').hidden = id === null
    q('currentFrame').textContent = fleet[fit.frame].name + ' · ' + fleet[fit.frame].length + ' m'
    q('yardName').value = fit.name
    q('yardStock').innerHTML =
      amounts([s.alloy, s.cores], s) +
      (s.cores ? '' : '<span class="violet">' + icon('core', 16) + ' 0</span>')
    q('yardDate').textContent = date(s.day)
    q('yardNew').hidden = id === null
    panel.classList.toggle('newBuild', id === null)
  }
  const compare = () => profile(s, id === null ? { ...stock, frame: fit.frame } : fitFor(s, id))
  function metrics() {
    const spec = profile(s, fit),
      base = compare()
    q('frameLabel').textContent = fleet[fit.frame].name
    q('yardFrame').title = q('yardFrame').selectedOptions[0].textContent
    q('clearSlot').disabled = !fit[slot] || fit[slot] === 'bare'
    const values = [
      ['Hull', 'shield', spec.hull, base.hull],
      ['Thrust', 'engine', fit.engine ? Math.round(spec.thrust) : 0, Math.round(base.thrust)],
      ['Gun hit', 'crosshair', fit.gun ? +spec.firepower.toFixed(1) : 0, +base.firepower.toFixed(1)],
      ['Fighters', 'drone', fit.bay ? spec.fighters : 0, base.fighters],
      ['Mass', 'alloy', spec.mass, base.mass, -1],
    ]
    const power = spec.draw + ' / ' + spec.supply
    q('designStats').innerHTML =
      values
        .map(([label, ic, n, b, d = 1]) => {
          const diff = (n - b) * d
          return `<div title="${label} · was ${b}"><small>${icon(ic, 13)}${label}</small><strong class="${diff > 0 ? 'good' : diff < 0 ? 'loss' : ''}">${number(n)}${diff ? '<em>' + (n > b ? '↑' : '↓') + '</em>' : ''}</strong></div>`
        })
        .join('') +
      `<div class="ydPower ${spec.draw > spec.supply ? 'over' : ''}"><small>${icon('arc', 14)}Power</small><strong>${power}</strong><i><b style="width:${Math.min(100, (100 * spec.draw) / Math.max(1, spec.supply))}%"></b></i></div>`
  }
  function inventory() {
    const list = modules.filter((p) => p.slot === slot)
    const existing = id === null ? null : fitFor(s, id)
    const n = sockets.findIndex((v) => v.id === slot)
    q('yardCount').textContent = 'Mount ' + pad(n + 1) + ' / 05'
    q('yardCategory').textContent = sockets[n].name
    const pos = q('rack').scrollTop
    q('rack').innerHTML = list
      .map((p) => {
        const lock = locked(s, p),
          num = spare(s, p),
          mounted = existing?.[slot] === p.id
        const current = fit[slot] === p.id
        const status = lock
          ? '<span class="ydLock">' + icon('lock', 13) + ' ' + lock + '</span>'
          : mounted
            ? '<span class="good">Installed</span>'
            : num
              ? '<span class="good">' + num + ' in storage</span>'
              : p.alloy
                ? amounts([p.alloy, p.cores], s)
                : '<span>Standard</span>'
        return `<button type="button" data-yd="equip:${p.id}" aria-pressed="${current}" aria-label="${partName(s, p)}" class="ydCard ${lock ? 'locked' : ''}">
     <div class="ydPict ${p.need && p.need !== 'mars' ? 'alien' : ''}">${icon(ico[p.id], 25)}</div>
     <div class="ydDetails"><div class="ydLine"><strong>${partName(s, p)}</strong><small>${p.draw < 0 ? '+' : ''}${Math.abs(p.draw)}${icon('arc', 14)}</small></div>
     <p>${p.text}</p>
     <div class="ydPrice">${status}<span class="ydChosen">${current ? icon('check', 14) + (mounted ? '' : 'Selected') : ''}</span></div></div>
    </button>`
      })
      .join('')
    q('rack').scrollTop = pos
    const found = salvageParts.find((p) => p.need > s.drops)
    const outfit = modules.filter((p) => spare(s, p) > 0)
    q('yardCargo').innerHTML =
      `<button data-yd="manifest" title="Storage and alien salvage" aria-label="Storage and alien salvage">${icon('salvage', 20)}
   <div><small>Storage · ${outfit.reduce((a, b) => a + spare(s, b), 0)} spare</small><span>${found ? 'Next · ' + found.name + '  ' + s.drops + '/' + found.need + ' cores' : 'All alien parts recovered'}</span></div>${icon('right', 15)}</button>`
  }
  function cost() {
    q('yardPlans').classList.toggle('onFile', onFile(s, fit))
    q('yardPlans').title = onFile(s, fit) ? 'Blueprint saved · Open plans' : 'Save or load a blueprint'
    const bill = order(s, id, fit)
    const noChange = id !== null && !dirty()
    const incomplete = bill.missing.length > 0
    q('yardStockFit').hidden = !incomplete
    q('yardReset').hidden = incomplete
    q('yardReset').disabled = !dirty()
    q('yardTrial').disabled = !bill.trial
    q('exportModel').disabled = !bill.trial
    q('yardApply').disabled = incomplete
      ? bill.missing.length === 1 && bill.missing[0] === slot
      : !!bill.error
    q('yardApply').querySelector('span').textContent = incomplete
      ? 'Next mount'
      : id === null
        ? 'Build ship'
        : bill.days
          ? 'Apply refit'
          : 'Save'
    if (noChange) q('yardApply').querySelector('span').textContent = 'Apply refit'
    q('yardApply').title = incomplete ? 'Find the next empty mount' : bill.error || 'Review order'
    if (condition(s, id)) {
      q('yardApply').querySelector('span').textContent = 'Repair ship'
      q('yardApply').title = 'Open Damage control'
      q('yardApply').disabled = false
    }
    q('yardApply').setAttribute('aria-label', q('yardApply').querySelector('span').textContent)
    const message =
      notice ||
      (incomplete && bill.missing.includes(slot)
        ? 'Choose ' + sockets.find((o) => o.id === slot).name.toLowerCase()
        : bill.error) ||
      (id === null ? 'Ready to build' : bill.days ? 'Refit ready' : 'Update name and paint')
    q('yardMessage').textContent = message
    q('yardMessage').className =
      'ydCostTitle ' +
      (notice ? 'good' : noChange ? '' : bill.error ? (incomplete ? 'gold' : 'danger') : '')
    q('yardCost').innerHTML = noChange
      ? 'Test a design before spending resources.'
      : `${bill.days ? icon('clock', 15) + ' ' + bill.days + 'd <i></i>' : ''}${bill.alloy || bill.cores ? amounts([bill.alloy, bill.cores], s) : 'No material cost'}${incomplete ? ' · ' + (4 - bill.missing.length) + '/4 fitted' : ''}`
  }
  function refresh(attach = false) {
    for (const v of panel.querySelectorAll('[data-yd^="paint:"]'))
      v.setAttribute('aria-pressed', v.dataset.yd === 'paint:' + fit.paint)
    for (const el of panel.querySelectorAll('[data-hardpoint]')) {
      const key = el.dataset.hardpoint
      el.setAttribute('aria-pressed', key === slot)
      const p = parts[fit[key]]
      el.classList.toggle('empty', !p)
      el.classList.toggle('pending', !!p && !!locked(s, p))
      el.querySelector('b').textContent = p ? partName(s, p) : 'Empty'
    }
    metrics()
    inventory()
    cost()
    yard.update(safe(), slot, attach)
  }
  function note(text) {
    notice = text
    cost()
    clearTimeout(feedback)
    feedback = setTimeout(() => {
      notice = ''
      cost()
    }, 4500)
  }
  function hideCheck() {
    const back = undo
    q('yardConfirm').hidden = true
    for (const n of panel.children) n.inert = false
    decide = undo = null
    back?.isConnected && back.focus({ preventScroll: true })
  }
  function ask(title, body, yes, fn, alert = false) {
    undo = document.activeElement
    decide = fn
    const mask = q('yardConfirm')
    for (const node of panel.children) node.inert = node !== mask
    mask.hidden = false
    mask.firstElementChild.innerHTML = `<small class="eyebrow bars">Orbital shipyard</small><h3 id="confirmationTitle">${title}</h3>${body}
  <div class="ydAskActions">${button('back', 'left', yes ? 'Go back' : 'Close') + (yes ? button('confirm', alert ? 'trash' : 'check', yes, yes, 'class="primary"') : '')}</div>`
    mask.firstElementChild.scrollTop = 0
    mask.querySelector('button:enabled').focus({ preventScroll: true })
  }
  function spec() {
    const z = profile(s, fit),
      base = compare()
    const fmt = (v) => Math.round(v * 100) / 100
    const rows = [
      ['Hull', (a) => a.hull],
      ['Shield', (a) => Math.round(a.shield * a.hull)],
      ['Mass', (a) => a.mass],
      ['Thrust', (a) => Math.round(a.thrust), 'engine'],
      ['Transfer time', (a) => Math.round(a.transit * 100) + '%', 'engine'],
      ['Cannon hit', (a) => fmt(a.firepower), 'gun'],
      ['Railgun', (a) => (a.rail ? (a.twin ? '2 × ' : '') + a.railDamage : '—'), 'gun'],
      ['Lance', (a) => (a.lance ? a.lanceDamage : '—'), 'gun'],
      ['Missiles', (a) => (a.flak ? 6 : 4), 'gun'],
      ['Flak reload', (a) => (a.flak ? '3.3' : '6.6') + ' s', 'gun'],
      ['Cooling', (a) => fmt(a.cooling) + '/s'],
      ['Fighters', (a) => a.fighters, 'bay'],
      ['Strike reload', (a) => fmt((fleet[fit.frame].cycle + 2.7) * a.reload) + ' s', 'bay'],
      ['Repair per drone', (a) => fmt(17.9 * a.repair) + '/s', 'bay'],
      ['Mining bonus', (a) => '+' + a.mining + ' alloy', 'bay'],
      ['Power', (a) => a.draw + ' / ' + a.supply],
    ]
    ask(
      'Ship performance',
      `<p>${fleet[fit.frame].name} frame · Transfers are relative to a standard build. Mining bonuses apply to each deposit.</p>
   <table class="ydSpec"><thead><tr><th>System</th><th>${id === null ? 'Standard' : 'Installed'}</th><th>Draft</th></tr></thead><tbody>
    ${rows
      .map(([label, get, key]) => {
        const before = get(base),
          after = key && !fit[key] ? '—' : get(z)
        return `<tr><td>${label}</td><td>${before}</td><td class="${before === after ? '' : 'cyan'}">${after}</td></tr>`
      })
      .join('')}
   </tbody></table>`,
    )
  }
  function library() {
    const saved = plans(s)
    const chosen = planIndex(s, fit)
    const label = onFile(s, fit) ? 'Saved' : chosen >= 0 ? 'Update plan' : 'Save plan'
    const why = !validName(fit.name)
      ? 'Enter a valid ship name first.'
      : chosen < 0 && saved.length >= maxPlans
        ? 'Delete a plan to free a slot.'
        : ''
    const items = saved
      .map((f, i) => {
        const rig = fleet[f.frame]
        const row = sockets.map(({ id }) => (f[id] ? partName(s, parts[f[id]]) : 'Empty')).join(' · ')
        const buttons =
          button('load:' + i, 'plus', 'New ship', 'Load as a new ship') +
          (id !== null && f.frame === fit.frame && !isGrid(f)
            ? button('retrofit:' + i, 'yard', 'Refit', 'Load onto ' + shipName(s, id))
            : '') +
          button('forget:' + i, 'trash', '', 'Delete ' + f.name + ' blueprint')
        return `<article class="ydRecord"><strong>${f.name}</strong> <small>${hullLabel(f)} · ${hullSize(f)} m</small>
      <p>${row}</p><div>${buttons}</div></article>`
      })
      .join('')
    ask(
      'Blueprints · ' + saved.length + ' / ' + maxPlans,
      `<p>Save unfinished plans or try any example for free. Building uses your fleet’s inventory and requires unlocked equipment.</p>
     <div class="ydRecord head"><div><strong>${validName(fit.name) ? fit.name : 'Draft'}</strong>
     ${button('record', 'save', label, label, why || onFile(s, fit) ? 'disabled' : '')}</div>${why ? '<p>' + why + '</p>' : ''}</div>
     ${items}
     ${workshopLibrary()}`,
    )
  }
  function planCommand(key, arg) {
    const selected = key === 'sample' ? workshopDesign(arg) : plans(s)[+arg]
    hideCheck()
    if (key === 'record') {
      const save = () => {
        if (events.plan('plan', fit)) {
          sound('refit')
          note('Blueprint saved · ' + fit.name)
        }
      }
      if (planIndex(s, fit) === -1) return save()
      return ask(
        'Update ' + fit.name + '?',
        '<p>The current draft will replace the saved blueprint. Ships in service will keep their equipment.</p>',
        'Update',
        save,
      )
    }
    if (!selected) return
    if (key === 'forget')
      return ask(
        'Delete ' + selected.name + '?',
        '<p>Only this blueprint will be removed. Ships already built from it stay in your fleet.</p>',
        'Delete',
        () => {
          events.plan('forget', +arg)
          cost()
          library()
        },
        true,
      )
    const next = key === 'load' || key === 'sample' ? null : id
    const copy = fromPlan(s, next, selected)
    if (!copy) return
    replace(() => {
      if (isGrid(copy)) return events.open({ id: next, fit: copy })
      id = next
      fit = copy
      notice = ''
      slot = sockets.find((v) => !fit[v.id])?.id || 'gun'
      headline()
      yard.view('home')
      refresh(true)
      scrollToChoice()
    })
  }
  function manifest() {
    const loose = modules.filter((p) => spare(s, p) > 0)
    const list = loose
      .map(
        (p) =>
          `<button class="ydSpare" data-yd="pick:${p.id}">${icon(ico[p.id])}<b>${p.name}</b> ×${spare(s, p)}${icon('right', 15)}</button>`,
      )
      .join('')
    ask(
      'Module storage',
      `<p>Removing a fitted part returns it here after you commit. Select a spare to preview it on this ship.</p>
   ${list || '<p class="muted">No loose parts. Replace a module or recover a wreck.</p>'}
   <h4>Alien salvage · ${s.drops} cores recovered</h4>
   <p>The first copy of each recovered module is free. Spending cores does not reset progress.</p>
   ${salvageParts.map((p) => `<div class="ydLoot ${s.drops >= p.need ? 'good' : ''}">${icon(ico[p.id], 18)}<strong>${p.name}</strong><span>${s.drops >= p.need ? 'Recovered' : s.drops + ' / ' + p.need}</span></div>`).join('')}`,
    )
  }
  function replace(fn) {
    if (!dirty() || onFile(s, fit) || (id === null && untouchedExample(s, fit))) return fn()
    ask(
      'Discard draft?',
      `<p>The current design has uncommitted changes. Discarding it keeps your existing ships and resources intact.</p>`,
      'Discard',
      fn,
      true,
    )
  }
  function cancel() {
    if (!q('yardConfirm').hidden) return hideCheck()
    replace(events.close)
  }
  function swap(k) {
    if (k !== null && isGrid(fitFor(s, k))) return events.open({ id: k })
    id = k
    fit = { ...initial() }
    slot = 'gun'
    notice = ''
    headline()
    yard.view('home')
    refresh()
    scrollToChoice()
  }
  function scrollToChoice() {
    const rack = q('rack'),
      el = rack.querySelector('[aria-pressed=true]')
    rack.scrollTop = 0
    if (el) {
      const a = rack.getBoundingClientRect(),
        b = el.getBoundingClientRect()
      if (b.bottom > a.bottom) rack.scrollTop = b.bottom - a.bottom + 10
    }
  }
  function select(k) {
    const p = parts[k]
    slot = p.slot
    const change = fit[p.slot] !== k
    fit[p.slot] = k
    notice = ''
    if (change) sound('refit')
    refresh(change)
    panel.querySelector('[data-yd="equip:' + k + '"]').focus({ preventScroll: true })
  }
  function review() {
    const bill = order(s, id, fit)
    if (bill.missing.length) {
      const next = (bill.missing.indexOf(slot) + 1) % bill.missing.length
      return go(bill.missing[next])
    }
    if (bill.error) return
    const label = (list) => list.map((k) => parts[k].name).join(', ')
    const verb = id === null ? 'Build' : 'Refit'
    const end =
      id === null
        ? 'This ship will take command. ' + shipName(s) + ' will escort it.'
        : 'Your ship keeps its current fleet assignment.'
    const alerts = s.raiders
      .filter((r) => r.eta > s.day && r.eta <= s.day + bill.days)
      .map((r) => byId[r.id].name)
    const inventory = bill.make.length ? `<p><b>Fabricate</b> · ${label(bill.make)}</p>` : ''
    const stow = bill.stow.length ? `<p><b>To storage</b> · ${label(bill.stow)}</p>` : ''
    ask(
      verb + ' ' + fit.name + '?',
      `<p>${fleet[fit.frame].name} frame · ${byId[s.here].name} orbit</p>
   ${sockets.map((o) => `<div class="ydLoot">${icon(o.icon, 16)}<strong>${o.name}</strong><span>${partName(s, parts[fit[o.id]])}</span></div>`).join('')}
   ${inventory}${stow}<p>${end}</p>
   ${alerts.length ? '<p class="danger">A raid will reach ' + alerts.join(', ') + ' during construction.</p>' : ''}
   <div class="ydBill">${bill.days + ' days'} · ${bill.alloy + ' alloy'} · ${bill.cores + ' cores'}</div>`,
      id === null ? 'Commission' : 'Confirm refit',
      () => {
        const result = events.apply(id, fit)
        if (!result) {
          refresh()
          return note('Unable to commit. Review your design.')
        }
        id = result.id
        fit = { ...fitFor(s, id) }
        headline()
        refresh(!result.build)
        if (result.build) yard.assemble()
        sound('victory')
        note(fit.name + (result.build ? ' commissioned · Flagship' : ' refitted'))
      },
    )
  }
  const draft = () => ({ id, fit: { ...fit }, slot })
  async function action(raw) {
    const [key, arg] = raw.split(':')
    if (key === 'back') return hideCheck()
    if (key === 'confirm') {
      const fn = decide
      hideCheck()
      fn?.()
      return
    }
    if (key === 'exit') return cancel()
    if (key === 'construct') return replace(() => events.open({ id: null, fit: newGrid(s) }))
    if (key === 'new') return replace(() => swap(null))
    if (key === 'slot') return go(arg)
    if (key === 'prev' || key === 'next')
      return go(sockets[(sockets.findIndex((o) => o.id === slot) + (key === 'prev' ? 4 : 1)) % 5].id)
    if (key === 'air') return events.hangar(draft())
    if (key === 'plans') return library()
    if (['record', 'load', 'retrofit', 'forget', 'sample'].includes(key)) return planCommand(key, arg)
    if (key === 'manifest') return manifest()
    if (key === 'spec') return spec()
    if (key === 'remove') {
      fit[slot] = slot === 'extra' ? 'bare' : null
      notice = ''
      sound('refit')
      return refresh()
    }
    if (key === 'stock') {
      const first = sockets.find((k) => !fit[k.id])
      for (const k of sockets) if (!fit[k.id]) fit[k.id] = k.standard
      slot = first?.id || slot
      notice = ''
      sound('refit')
      return refresh(true)
    }
    if (key === 'reset') {
      fit = { ...initial() }
      notice = ''
      headline()
      refresh()
      return
    }
    if (key === 'pick') {
      hideCheck()
      select(arg)
      panel.querySelector('[data-yd="equip:' + arg + '"]').scrollIntoView({ block: 'nearest' })
      return
    }
    if (key === 'equip') return select(arg)
    if (key === 'paint') {
      fit.paint = +arg
      notice = ''
      return refresh()
    }
    if (key === 'apply') return condition(s, id) ? replace(() => events.repair(id)) : review()
    if (key === 'test') return events.trial(draft())
    if (key === 'glb') {
      const el = q('exportModel')
      el.disabled = true
      try {
        await exportDesign(safe())
        if (!trigger.signal.aborted) note('3D model exported · GLB')
      } catch {
        if (!trigger.signal.aborted) note('Download failed. Try again.')
      }
      if (!trigger.signal.aborted) cost()
      return
    }
    yard.view(key)
  }
  listen(panel, 'click', (e) => {
    if (e.target === q('yardConfirm')) return hideCheck()
    const b = e.target.closest('[data-yd]')
    if (!b || b.disabled) return
    sound('click')
    action(b.dataset.yd)
  })
  listen(q('yardName'), 'input', (e) => {
    fit.name = e.target.value.trim()
    notice = ''
    cost()
  })
  listen(q('yardName'), 'change', () => {
    q('yardName').value = fit.name
    yard.update(safe(), slot)
  })
  listen(q('yardFrame'), 'change', (e) => {
    if (id !== null) return
    fit.frame = +e.target.value
    notice = ''
    yard.view('home')
    refresh()
  })
  listen(q('yardShip'), 'change', (e) => {
    if (e.target.value === 'new') return
    const k = +e.target.value
    e.target.value = id === null ? 'new' : String(id)
    replace(() => swap(k))
  })
  listen(panel, 'keydown', (e) => {
    if (e.target.matches('input,select') || !q('yardConfirm').hidden) return
    if (/^[1-5]$/.test(e.key)) go(sockets[+e.key - 1].id)
    if (e.key === '[' || e.key === ']') action(e.key === '[' ? 'prev' : 'next')
    if (['-', '+', '=', 'Home'].includes(e.key))
      yard.view(e.key === '-' ? 'out' : e.key === 'Home' ? 'home' : 'in')
  })
  headline()
  refresh()
  if (seed?.equip) select(seed.equip)
  scrollToChoice()
  return {
    cancel,
    dispose() {
      trigger.abort()
      clearTimeout(feedback)
      yard.dispose()
    },
  }
}
