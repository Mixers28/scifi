import { icon } from '../icons.js'
import { sound } from '../sound.js'
import { byId } from './atlas.js'
import { benchHTML, wingBench } from './wingBench.js'
import { assigned, needsWork, remapWing } from './airCondition.js'
import { airView } from './airView.js'
import { airModel } from './airModel.js'
import { exportCraft } from './glb.js'
import { isGrid } from './grid.js'
import { vessel } from './damage.js'
import { fitFor, profile, shipName, order } from './yard.js'
import { workshopActive, drillActive, drillName, wingDrill } from './workshop.js'
import {
  airframes,
  wingShapes,
  weapons,
  drives,
  fittings,
  colors,
  performanceOf,
  presets,
  validName,
  maxDesigns,
  maxFlights,
  designIndex,
  design,
  copyWing,
  occupied,
  berths,
} from './airframe.js'

const glyphs = [
  'M22 1 25 11 38 25 38 30 26 23 25 31 29 36 15 36 19 31 18 23 6 30 6 25 19 11Z',
  'M22 1 28 15 40 29 39 32 29 29 29 35 15 35 15 29 5 32 4 29 16 15Z',
  'M18 3H26L29 14 36 13 38 8 41 12 41 28 37 27 35 22 32 22 32 34 12 34 12 22 9 22 7 27 3 28 3 12 6 8 8 13 15 14Z',
]
export const craftIcon = (i) =>
  `<svg viewBox="0 0 44 39" aria-hidden="true"><path d="${glyphs[i]}" fill="currentColor"/><path d="M22 9V18M20 24V32M24 24V32" stroke="#0c1928" stroke-width="1.8"/></svg>`
const button = (op, ico, label, title = label, extra = '') =>
  `<button type="button" data-air="${op}" aria-label="${title}" title="${title}" ${extra}>${ico ? icon(ico, 17) : ''}${label ? '<span>' + label + '</span>' : ''}</button>`
const field = (index, ico, title, choices) => `<label class="awChoice"><span>${icon(ico, 14)}${title}</span>
<select data-part="${index}" aria-label="${title}">${choices.map((choice, i) => '<option value="' + i + '">' + (choice.name || choice) + '</option>').join('')}</select>${icon('down', 14)}</label>`

export function hangarHTML(s) {
  return `<header class="awHeader">
 <div class="awBrand">${icon('strike', 28)}<h2 id="modalHeading">Air wing</h2><small>${byId[s.here].name} orbit · ${workshopActive ? 'Workshop' : drillActive ? drillName() : 'Campaign'}</small></div>
 <div class="awTools">
 ${wingDrill ? '<button data-cmd="exitDrill" id="wbLeave" title="Exit drill" aria-label="Exit drill">' + icon('left', 16) + '<span>Exit drill</span></button>' : ''}
 ${button('pilots', 'pilot', 'Pilots', 'Pilots', 'id="awPilots"')}
 ${button('bench', 'repair', 'Wing service', 'Wing service', 'id="awService"')}
 <label id="awLibrary">${icon('bookLog', 17)}<span>Designs</span>${icon('down', 14)}<select aria-label="Load a small craft design" id="awPlans"></select></label>
 ${button('save', 'save', 'Save design', 'Save design', 'id="awSave"')}
 ${button('delete', 'trash', '', 'Delete saved design', 'id="awDelete" hidden')}
 ${button('glb', 'export', 'GLB', 'Download 3D craft model', 'id="awGlb"')}
 ${button('exit', 'close', '', 'Close air wing', 'id="awExit"')}</div>
 </header>
 <div class="awContent">
  <section class="awHero" aria-label="Small craft preview">
    <div class="awStage"><div class="dockPlanet"></div>
      <div id="awViewport" role="application" tabindex="0" aria-label="3D craft. Drag or use arrow keys to orbit. Scroll or pinch to zoom."></div>
      <div class="awName"><span id="awClass"></span><b id="wbSerial"></b><label>${icon('pencil', 16)}<input id="awName" spellcheck="false" autocomplete="off" maxlength="18" aria-label="Craft name" placeholder="Craft name"></label></div>
      <div id="wbSweep"></div>
      <div class="awAngles">${['home', 'top', 'side', 'stern'].map((v, i) => button('view:' + v, null, ['3D', 'Top', 'Side', 'Aft'][i])).join('')}</div>
      <div class="awOrbit">${icon('orbit', 16)}Drag to orbit</div>
      <div class="awZoom">${button('out', 'minus', '', 'Zoom out') + button('view:home', 'locate', '', 'Reset view') + button('in', 'plus', '', 'Zoom in')}</div>
    </div>
    <div id="awStats"></div>
  </section>
  <div class="awRight">
    <section class="awKit">
      <div class="awHeading"><h3>Airframe</h3><small id="awCost"></small></div>
      <div class="awFrames">${airframes.map(({ name }, i) => `<button data-air="frame:${i}" aria-label="${name}">${craftIcon(i)}<span>${name}</span></button>`).join('')}</div>
      <div class="awLoadout">
      ${field(1, 'strike', 'Wings', wingShapes)}${field(2, 'crosshair', 'Weapon', weapons)}
      ${field(3, 'engine', 'Engine', drives)}${field(4, 'repair', 'Equipment', fittings)}
      </div>
      <div class="awLivery"><span>Livery</span>${colors.map(([label, tint], idx) => button('paint:' + idx, null, '', label, 'style="--chip:' + tint + '"')).join('')}</div>
      <p id="awDescription"></p>
    </section>
    <section class="awBay" aria-label="Carrier assignment">
      <div class="awHeading"><h3>Carrier</h3><small id="awCount"></small></div>
      <label class="awHome">${icon('ship', 19)}<select id="awCarrier" aria-label="Carrier"></select>${icon('down', 16)}</label>
      <button data-air="bench" id="awRepairLink" hidden></button>
      <div id="awBerths"></div>
      <div id="awRoster"></div>
      ${benchHTML}
    </section>
  </div>
 </div>
 <footer class="awFooter"><div class="awNoticeArea"><span id="awSync" hidden></span><div id="awNotice" role="status"></div></div>
  <div>${button('test', 'battle', 'Test craft', 'Test craft', 'id="awTest"')}
  ${button('assign', 'plus', 'Assign', 'Assign', 'id="awAssign" class="primary"')}
  <button type="button" data-air="restore" id="wbAll" hidden></button><button type="button" data-air="single" id="wbOne" class="primary" hidden></button>
  ${button('exit', 'check', 'Done', 'Done', 'id="wbDone" hidden')}</div>
 </footer>
 <div id="awQuestion" hidden><div role="alertdialog" aria-labelledby="awPrompt"><h3 id="awPrompt"></h3>
 <p id="awDetail"></p><div>${button('cancel', null, 'Cancel') + button('confirm', null, 'Confirm', 'Confirm', 'id="awConfirm" class="primary"')}</div></div></div>`
}

const advice = [
  [
    'Fast pursuit with a light hull.',
    'Balanced thrust and weapon damage.',
    'Heavy guns and armor use two berths.',
  ],
  [
    'Swept wings raise top speed.',
    'Delta wings trade speed for hull strength.',
    'Split tails turn and brake more quickly.',
  ],
  [
    'Rapid bursts for close passes.',
    'Long-range projectiles pierce armor.',
    'Guided warheads can be intercepted.',
  ],
  [
    'Vector thrusters improve braking and turns.',
    'Sprint engines raise speed and shed armor.',
    'Armored drives add hull strength at a speed cost.',
  ],
  [
    'Faster deck repairs with less lasting damage.',
    'Extra hull plating slows the craft.',
    'More rounds per flight take longer to reload.',
  ],
]
const same = (a, b) => a?.name === b.name && a.kit === b.kit
const plural = (n) => (n === 1 ? ' berth' : ' berths')
function label(button, value) {
  button.querySelector('span').textContent = value
  button.setAttribute('aria-label', value)
  button.title = value
}

export function hangar(
  panel,
  s,
  { id = s.hull, draft, craft, dirty: unsaved = false, service = false, preferred, pilot },
  events,
) {
  const q = (k) => panel.querySelector('#' + k)
  const ac = new AbortController()
  const listen = (el, type, fn) => el.addEventListener(type, fn, { signal: ac.signal })
  const view = airView(q('awViewport'), s.here)
  const name = q('awName'),
    carrier = q('awCarrier'),
    plans = q('awPlans'),
    assign = q('awAssign'),
    test = q('awTest')
  const fit = () => draft?.fit || fitFor(s, id)
  const library = () => s.hangar || []
  const roster = () => fit().wing || []
  const capacity = () => {
    const f = fit()
    if (!f.bay && !isGrid(f)) return 0
    return draft ? profile(s, f).fighters : vessel(s, id).stats.fighters
  }
  let selected = design(craft || roster()[0] || library()[0] || presets[1])
  let dirty = false,
    confirm,
    previousFocus,
    part = 0
  const notice = (message, bad = false) => {
    q('awNotice').textContent = message
    q('awNotice').classList.toggle('awWarn', bad)
  }
  q('awPilots').hidden = !!draft
  const bench = wingBench(s, { panel, q, view, apply: events.apply, notice, ask, craftIcon, pilot })
  let servicing = false
  function showService(on) {
    servicing = on
    panel.classList.toggle('inService', on)
    q('modalHeading').textContent = on ? 'Wing service' : 'Air wing'
    q('awService').innerHTML = on
      ? icon('pencil', 17) + '<span>Designer</span>'
      : icon('repair', 17) + '<span>Wing service</span>'
    label(q('awService'), on ? 'Designer' : 'Wing service')
    if (on) bench.open(id, preferred)
    else {
      for (const k of ['wbOne', 'wbAll', 'wbDone']) q(k).hidden = true
      delete panel.querySelector('.awStage').dataset.state
      q('awViewport').setAttribute(
        'aria-label',
        '3D craft. Drag or use arrow keys to orbit. Scroll or pinch to zoom.',
      )
      refresh()
    }
    panel.querySelector('.awContent').scrollTop = panel.querySelector('.awRight').scrollTop = 0
  }
  function options() {
    plans.replaceChildren(new Option('Choose design', ''))
    for (const [label, list, key] of [
      ['My designs', library(), 's'],
      ['Flight school', presets, 'p'],
    ]) {
      if (!list.length) continue
      const group = document.createElement('optgroup')
      group.label = label
      for (const [i, c] of list.entries())
        group.append(new Option(c.name + ' · ' + airframes[c.kit[0]].name, key + i))
      plans.append(group)
    }
  }
  function ask(message, detail, action, fn) {
    previousFocus = document.activeElement
    confirm = fn
    q('awQuestion').hidden = false
    q('awPrompt').textContent = message
    q('awDetail').textContent = detail
    label(q('awConfirm'), action)
    panel.querySelector('[data-air="cancel"]').focus({ preventScroll: true })
  }
  function hide() {
    q('awQuestion').hidden = true
    confirm = null
    previousFocus?.focus({ preventScroll: true })
  }
  function replace(fn) {
    if (dirty)
      return ask(
        'Discard design changes?',
        'Save a design or assign it to a carrier to keep it.',
        'Discard',
        fn,
      )
    fn()
  }
  function choose(c) {
    dirty = false
    selected = design(c)
    part = 0
    name.value = selected.name
    panel.querySelector('.awContent').scrollTop = 0
    refresh()
  }
  function change(index, value) {
    const out = [...selected.kit]
    out[index] = String(value)
    selected.kit = out.join('')
    part = index
    dirty = true
    refresh()
  }
  function stats(spec) {
    const data = [
      ['shield', 'Hull', spec.hp],
      ['speed', 'Speed', spec.speed],
      ['engine', 'Thrust', spec.force],
      ['crosshair', 'Damage', spec.damage],
      ['missile', 'Ammo', spec.ammo],
      ['clock', 'Rearm', spec.service.toFixed(1) + 's'],
    ]
    q('awStats').innerHTML = data
      .map(([id, key, num]) => `<div><span>${icon(id, 14)}${key}</span><b>${num}</b></div>`)
      .join('')
  }
  function paintDeck() {
    const list = roster(),
      space = capacity(),
      used = occupied(list)
    const damaged = !draft && !!s.airDamage?.[id]
    const service = q('awService')
    service.hidden = !!draft
    service.classList.toggle('awAlert', damaged)
    q('awRepairLink').hidden = !damaged
    if (damaged) {
      const pending = assigned(s, id).filter(needsWork).length
      q('awRepairLink').innerHTML =
        icon('repair', 16) +
        'Wing service · ' +
        pending +
        ' need' +
        (pending === 1 ? 's' : '') +
        ' work' +
        icon('right', 16)
    }
    q('awCount').textContent = used + ' / ' + space + ' berths'
    q('awCount').classList.toggle('awWarn', used > space)
    const slots = list.flatMap((c) => Array(c.n * berths(c.kit)).fill(colors[c.kit[5]][1]))
    q('awBerths').innerHTML = Array.from(
      { length: Math.max(space, used) },
      (_, i) => '<i style="background:' + (i >= space ? '#ff685f' : slots[i] || '#2c4055') + '"></i>',
    ).join('')
    q('awRoster').innerHTML =
      list
        .map(
          (c, i) => `<div class="awRow" style="--ink-wing:${colors[c.kit[5]][1]}">
   <button data-air="edit:${i}" aria-label="Edit ${c.name}">${craftIcon(c.kit[0])}<span>${c.name}<small>${airframes[c.kit[0]].name} · ${weapons[c.kit[2]].name}</small></span></button>
   ${button('minus:' + i, 'minus', '', 'Remove one ' + c.name)}
   <strong>×${c.n}</strong>
   ${button('plus:' + i, 'plus', '', 'Add one ' + c.name, used + berths(c.kit) > space ? 'disabled' : '')}</div>`,
        )
        .join('') ||
      '<p class="awEmpty">' +
        (space
          ? 'Standard strike group. Assign your own craft to replace it.'
          : 'Fit a working flight port or drone bay to embark craft.') +
        '</p>'
  }
  function controls() {
    const list = roster(),
      space = capacity(),
      used = occupied(list),
      index = designIndex(list, selected)
    const present = list[index],
      blueprint = library()[designIndex(library(), selected)]
    const update = present && present.kit !== selected.kit
    const replacing = update ? present.n : 0
    const required =
      berths(selected.kit) * (replacing || 1) - (update ? replacing * berths(present.kit) : 0)
    const bad = !validName(selected.name)
    const trial = order(s, id, fit()).trial
    const tooMany = index < 0 && list.length >= maxFlights
    const full = used + required > space
    const locked =
      !draft &&
      update &&
      !remapWing(
        s,
        id,
        list.map((c, i) => (i === index ? { ...c, kit: selected.kit } : c)),
      )
    assign.disabled = bad || tooMany || full || !space || locked
    label(
      assign,
      update ? 'Refit ×' + present.n : full && space ? 'Deck full' : present ? 'Assign +1' : 'Assign',
    )
    test.disabled = !trial || !space || (!list.length && (bad || full)) || used > space
    label(test, list.length ? 'Test wing' : 'Test craft')
    q('awDelete').hidden = !blueprint
    q('awSave').disabled =
      bad || (!blueprint && library().length >= maxDesigns) || same(blueprint, selected)
    q('awGlb').disabled = bad
    label(q('awSave'), blueprint ? (same(blueprint, selected) ? 'Saved' : 'Update design') : 'Save design')
    name.setAttribute('aria-invalid', bad)
    const recorded =
      same(blueprint, selected) || same(present, selected) || presets.some((c) => same(c, selected))
    dirty = !recorded
    let msg = draft
      ? 'This roster belongs to the hull draft. Build or refit to deploy.'
      : 'Assign craft to a carrier. Use 2 to launch in combat.'
    if (!trial) msg = 'Complete the carrier before flight testing.'
    if (!list.length && trial) msg = 'Test this craft for free or assign it for battle.'
    if (update) msg = 'Refit replaces all ' + present.n + ' copies aboard this carrier.'
    if (full && space)
      msg = s.airDamage?.[id]
        ? 'Use Wing service before replacing damaged or lost craft.'
        : 'Remove a craft with − to free a berth.'
    if (tooMany) msg = 'This carrier can support six designs.'
    if (used > space) msg = 'Berths offline. Excess craft stay in reserve.'
    if (!space)
      msg = draft
        ? 'Add a drone bay or a flight port in the yard.'
        : 'Repair the flight deck to launch this wing.'
    if (locked) msg = 'Repair or rebuild this flight in Wing service before refitting.'
    if (bad) msg = 'Enter a name starting with a letter or number.'
    notice(msg, bad || used > space || !space || locked)
  }
  function refresh() {
    const { kit } = selected,
      spec = performanceOf(kit)
    const frame = airframes[spec.frame]
    q('awClass').textContent = frame.name + '   /   ' + spec.size.toFixed(1) + ' m'
    q('awCost').textContent = spec.cost + plural(spec.cost) + ' each'
    for (const el of panel.querySelectorAll('[data-part]')) el.value = kit[el.dataset.part]
    for (const el of panel.querySelectorAll('.awFrames button,.awLivery button')) {
      const [op, i] = el.dataset.air.split(':')
      el.setAttribute('aria-pressed', kit[op === 'frame' ? 0 : 5] === i)
    }
    q('awDescription').textContent =
      part === 5 ? colors[spec.paint][0] + ' squadron markings.' : advice[part][kit[part]]
    stats(spec)
    paintDeck()
    controls()
    view.fit(kit)
  }
  function update(list, message) {
    if (draft) {
      if (list.length) draft.fit.wing = copyWing(list)
      else delete draft.fit.wing
    } else if (!remapWing(s, id, list))
      return notice('Service this craft before removing or refitting it.', true)
    else if (!events.apply('assignWing', { id, wing: list })) return notice('Check available berths.', true)
    sound('refit')
    refresh()
    notice(message + (draft ? ' · Draft only' : ''))
    q('awRoster').lastElementChild?.scrollIntoView({ block: 'nearest' })
  }
  function add() {
    const list = copyWing(roster())
    const found = list[designIndex(list, selected)]
    if (found) {
      if (found.kit === selected.kit) found.n++
      else {
        Object.assign(found, selected)
        return update(list, selected.name + ' flight refitted')
      }
    } else list.push({ ...selected, n: 1 })
    update(list, selected.name + ' assigned · ' + occupied(list) + ' of ' + capacity() + ' berths')
  }
  function save() {
    if (!events.apply('craft', selected)) return notice('Could not save this design.', true)
    dirty = false
    sound('refit')
    options()
    refresh()
    notice(selected.name + ' saved to Designs')
  }
  function close() {
    if (confirm) return hide()
    replace(() => events.close(draft))
  }
  async function handle(action) {
    const [op, arg] = action.split(':')
    if (confirm) {
      const fn = confirm
      if (op === 'cancel' || op === 'confirm') hide()
      if (op === 'confirm') fn()
      return
    }
    if (op === 'exit') return close()
    if (op === 'pilots' && !draft) return replace(events.pilots)
    if (op === 'view') return view.view(arg)
    if (op === 'out' || op === 'in') return view.scale(op === 'out' ? 0.85 : 1.18)
    if (op === 'bench') return showService(!servicing)
    if (servicing) return bench.handle(op, arg)
    if (op === 'frame' || op === 'paint') return change(op === 'frame' ? 0 : 5, +arg)
    if (op === 'assign') return add()
    if (op === 'edit') return replace(() => choose(roster()[+arg]))
    if (op === 'plus' || op === 'minus') {
      const list = copyWing(roster()),
        entry = list[+arg]
      entry.n += op === 'plus' ? 1 : -1
      if (!entry.n) list.splice(+arg, 1)
      return update(
        list,
        !list.length ? 'Standard strike group restored' : entry.name + ' · ' + entry.n + ' assigned',
      )
    }
    if (op === 'save') {
      if (designIndex(library(), selected) < 0) return save()
      return ask(
        'Update ' + selected.name + '?',
        'This replaces the saved design. Embarked craft keep their current equipment.',
        'Update',
        save,
      )
    }
    if (op === 'delete') {
      const index = designIndex(library(), selected)
      return ask(
        'Delete ' + selected.name + '?',
        'This removes the library entry. Craft already on a carrier stay aboard.',
        'Delete',
        () => {
          if (events.apply('scrapCraft', index)) {
            options()
            refresh()
            notice('Design removed')
          }
        },
      )
    }
    if (op === 'test') {
      const f = { ...fit(), wing: copyWing(roster().length ? roster() : [{ ...selected, n: 1 }]) }
      events.trial({ id, fit: f, airSeed: { id, craft: design(selected), draft, dirty } })
    }
    if (op === 'glb') {
      q('awGlb').disabled = true
      try {
        await exportCraft(airModel(selected.kit), selected.name)
        if (!ac.signal.aborted) notice('3D model exported · GLB')
      } catch {
        if (!ac.signal.aborted) notice('Model export unavailable.', true)
      } finally {
        if (!ac.signal.aborted) controlsAfterExport()
      }
    }
  }
  function controlsAfterExport() {
    q('awGlb').disabled = !validName(selected.name)
  }
  options()
  if (draft) carrier.add(new Option((draft.fit.name || 'Untitled') + ' · Hull draft', String(id)))
  else
    for (const i of s.owned)
      carrier.add(
        new Option(
          shipName(s, i) + (s.hull === i ? ' · Flagship' : s.escort === i ? ' · Escort' : ' · Reserve'),
          i,
        ),
      )
  carrier.disabled = !!draft
  carrier.value = String(id)
  listen(carrier, 'change', () => {
    id = +carrier.value
    if (servicing) return bench.open(id)
    paintDeck()
    controls()
  })
  listen(plans, 'change', () => {
    const [kind, ...number] = plans.value
    const c = (kind === 's' ? library() : presets)[+number.join('')]
    plans.value = ''
    if (c && kind) replace(() => choose(c))
  })
  listen(name, 'input', () => {
    selected.name = name.value.trim()
    dirty = true
    controls()
  })
  listen(name, 'keydown', (e) => {
    if (e.key === 'Enter') name.blur()
  })
  listen(name, 'focus', () => name.select())
  listen(name, 'blur', () => {
    name.value = selected.name
  })
  for (const el of panel.querySelectorAll('[data-part]'))
    listen(el, 'change', () => change(+el.dataset.part, el.value))
  listen(panel, 'click', (e) => {
    const b = e.target.closest('[data-air]')
    if (!b || b.disabled) return
    sound('click')
    handle(b.dataset.air)
  })
  listen(panel, 'keydown', (e) => {
    if (confirm && e.key === 'Tab') {
      e.preventDefault()
      const cancel = panel.querySelector('[data-air="cancel"]')
      ;(document.activeElement === cancel ? q('awConfirm') : cancel).focus()
    }
  })
  choose(selected)
  dirty = unsaved
  if (service && !draft) showService(true)
  return {
    cancel: close,
    dispose() {
      ac.abort()
      view.dispose()
    },
  }
}
