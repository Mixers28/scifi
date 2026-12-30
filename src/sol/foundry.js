import { icon } from '../icons.js'
import { sound } from '../sound.js'
import { condition } from './integrity.js'
import { byId } from './atlas.js'
import { number } from '../fleet.js'
import { date } from './campaign.js'
import { textSafe, amounts } from './dashboard.js'
import {
  paint,
  parts,
  sockets,
  partName,
  locked,
  spare,
  carried,
  fitFor,
  shipName,
  validName,
  hullLabel,
  hullSize,
  newGrid,
  sameFit,
  onFile,
  plans,
  fromPlan,
  planIndex,
  maxPlans,
  profile,
  order,
} from './yard.js'
import {
  forms,
  formOf,
  isGrid,
  structure,
  systems,
  slotsById,
  cell,
  decode,
  installed,
  positionId,
  limit,
  faces,
  pitch,
} from './grid.js'
import { blockMass } from './balance.js'
import { Draft, categories } from './drafting.js'
import { snapView } from './snapView.js'
import { deckPlans, deckNotes, showcase, patterns as designs, descriptions as notes } from './ships.js'
import { exportDesign } from './glb.js'
import { workshopActive } from './workshop.js'
import { eligible, deckMarkup, manageDeck } from './deckPanel.js'
import { impactView } from './impactView.js'
import { readHull } from './impact.js'

const symbol = { structure: 'cube', ...Object.fromEntries(sockets.map((o) => [o.id, o.icon])) }
const options = { structure: Object.keys(structure).slice(1), ...systems }
const b = (op, ic, label = '', title = label, extra = '') =>
  `<button type="button" data-snap="${op}" aria-label="${title}" title="${title}" ${extra}>${ic ? icon(ic, 17) : ''}${label ? '<span>' + label + '</span>' : ''}</button>`
const push = (op, id, ic, label, title = label, on = false) =>
  b(op, ic, label, title, `id="${id}" aria-pressed="${on}"`)
const thumb = (k) => `<img alt="" draggable="false" src="${assets['part_' + k]}">`
const lights = ['Orange', 'Cyan', 'Red', 'Gold', 'Violet', 'Green']
const coords = (c) => [c.x, c.y, c.z].map((v) => (v > 0 ? '+' + v : String(v))).join(' / ')
const cellCount = (f) => decode(f.grid).length
const listItems = (arr) =>
  Object.entries(
    arr.reduce((o, k) => {
      o[k] = (o[k] || 0) + 1
      return o
    }, {}),
  )
    .map(([k, n]) => parts[k].name + (n > 1 ? ' ×' + n : ''))
    .join(', ')
const primary = 'class="primary"'

export function foundryHTML(s) {
  return `<header class="sfHeader">
    <div class="sfHeading">${icon('yard', 28)}<h2 id="modalHeading">Hull builder</h2><i></i><span>${byId[s.here].name} orbit${workshopActive ? ' · Workshop' : ''}</span></div>
    <div class="sfResources" id="snapStock"></div>
    <div class="sfFiles">${b('air', 'strike', 'Air wing', 'Design small craft and assign them to this hull', 'id="snapAir"')}${b('plans', 'bookLog', 'Plans', 'Examples and saved blueprints')}${b('save', 'save', 'Save', 'Save blueprint', 'id="snapSave"')}${b('export', 'export', 'GLB', 'Download editable 3D model')}${b('help', 'help', '', 'Building controls')}${b('exit', 'close', '', 'Close hull builder')}</div>
  </header>
  <div class="sfBody">
   <section class="sfBench">
    <div class="sfTools">
      <label class="sfName">${icon('pencil', 15)}<input type="text" id="snapName" spellcheck="false" maxlength="18" placeholder="Ship name" aria-label="Ship name" autocomplete="off"></label>
      <div class="sfPaint">${paint.map((col, i) => b('paint:' + i, null, '', lights[i] + ' livery', 'style="--color:' + col + '"')).join('')}</div>
      <i></i>
      ${b('undo', 'reset', '', 'Undo (Ctrl Z)', 'id="snapUndo"') + b('redo', 'reset', '', 'Redo (Ctrl Shift Z)', 'id="snapRedo"')}
      ${push('mirror', 'snapMirror', 'system', 'Mirror', 'Mirror across the centerline (M)')}
      ${push('split', 'snapSplit', 'expand', '', 'Separate the modules')}
      ${push('clean', 'snapClean', 'orbit', '', 'Hide construction guides (H)')}
    </div>
    <div id="snapScene">
      <div class="dockPlanet"></div>
      <div class="sfSceneInfo">
       ${b('manifest', 'cube', '', 'Select a module from the list', 'id="snapCount"')}
       ${b('styles', 'yard', '', 'Choose hull style', 'id="snapStyle" aria-haspopup="dialog"')}
       <div class="sfViews">${b('home', 'cube', '3D', 'Reset camera (Home)') + b('top', null, 'Top') + b('side', null, 'Side') + b('front', null, 'Bow')}</div>
      </div>
      <div id="snapStage" role="application" tabindex="0" aria-label="Orbiting 3D ship. Drag empty space to orbit. Select any part, then a plus sign to attach a neighboring part.">
       <canvas id="snapGuides" aria-hidden="true"></canvas>
       <div id="snapHandles"></div>
      </div>
      <div class="sfSceneBase">
        <span id="snapHint"></span>
        <div id="snapPreview" hidden></div>
        <div class="sfZoom">${b('deck', 'drone', 'Flight deck', 'Fit a hull port or test a launch (L)', 'id="snapDeck" aria-haspopup="dialog"')}${b('impact', 'battle', 'Test hit', 'Simulate damage on this draft (K)', 'id="snapImpact" hidden')}${push('stress', 'snapStress', 'system', 'Stress test', 'Show parts at risk if a module is destroyed (B)')}${b('out', 'minus', '', 'Zoom out')}<span id="snapZoom">100%</span>${b('in', 'plus', '', 'Zoom in') + b('home', 'locate', '', 'Fit whole ship')}</div>
      </div>
      <div id="snapConstruction" hidden><span id="snapProgress"></span>${b('skip', 'go', 'Skip')}</div>
    </div>
    <div class="sfSelected">
      <div class="sfPick">
       ${b('prev', 'left', '', 'Previous module')}<button id="snapSelected" data-snap="manifest" aria-label="Select installed module"></button>${b('next', 'right', '', 'Next module')}
      </div>
      <div class="sfActions">
       <label class="sfFace" title="Face direction">${icon('target', 16)}<select id="snapFacing" aria-label="Face direction">${faces.map((v, i) => `<option value="${i}">${v}</option>`).join('')}</select></label>
       ${b('turn', 'rotate', 'Rotate', 'Rotate to next face (R)') + b('roll', 'orbit', 'Roll', 'Roll a quarter turn (T)') + b('swap', 'yard', 'Swap', 'Replace selected part with the chosen module') + push('move', 'snapMove', 'locate', 'Move', 'Move this part to another port (G)') + b('remove', 'trash', '', 'Remove selected part (Delete)')}
      </div>
    </div>
    <div class="sfStats" id="snapStats"></div>
   </section>
   <aside class="sfRight">
    <div class="sfSource">
      <label>${icon('ship', 16)}<select id="snapBerth" aria-label="Choose a ship to refit"></select></label>
      ${b('new', 'plus', 'New hull', 'Start from a command core') + b('fixed', 'yard', 'Frames', 'Open the carrier shipyard')}
    </div>
    <div class="sfPartsHead"><h3>Modules</h3><small>Choose or drag a part</small></div>
    <div class="sfTabs">${Object.entries(categories)
      .map(([key, title], i) =>
        push('cat:' + key, 'sfTab-' + key, symbol[key], title, title + ' (' + (i + 1) + ')'),
      )
      .join('')}</div>
    <div id="snapRack" tabindex="-1"></div>
    <div id="snapDesc"></div>
    <div id="snapPorts" aria-label="Selected module ports"></div>
   </aside>
  </div>
  <footer class="sfFooter">
    <div class="sfLedger"><div id="snapStatus" role="status"></div><div id="snapCost"></div></div>
    <div id="snapCheck"></div>
    <div class="sfButtons">${b('align', 'rotate', 'Clear lanes', 'Rotate obstructed modules', 'id="snapAlign" hidden') + b('fit', 'plus', 'Fit basics', 'Add missing systems to free faces', 'id="snapFit"') + b('test', 'battle', 'Test flight', 'Run a no-cost weapons trial', 'id="snapTest"') + b('apply', 'go', 'Build ship', 'Review order', 'id="snapApply" ' + primary)}</div>
  </footer>
  <div id="snapDrag" hidden></div>
  <aside class="ydShield" id="snapDialog" hidden><section role="dialog" aria-modal="true" aria-labelledby="snapTitle"></section></aside>
  <input type="file" accept=".ovhull,.json" hidden id="snapInput">`
}

export function foundry(panel, s, seed, events) {
  const draft = new Draft(s, seed)
  const q = (id) => panel.querySelector('#' + id),
    btn = (op) => panel.querySelector('[data-snap="' + op + '"]')
  const box = q('snapDialog'),
    page = box.firstElementChild
  const listeners = new AbortController(),
    listen = (el, type, fn) => el.addEventListener(type, fn, { signal: listeners.signal })
  const name = (k) => structure[k]?.name ?? partName(s, parts[k])
  let balance = false,
    stress = !!seed.stress,
    notice = '',
    warn = false,
    timeout = 0,
    callback,
    lab,
    focusTarget,
    section = '',
    launching = false
  const viewer = snapView(panel, draft, seed, {
    name,
    select,
    tool,
    drop,
    overlay: () => !box.hidden,
    balance: () => balance,
    stress: () => stress,
    miss() {
      refresh()
      tip('Drag onto a cyan port to snap', true)
    },
  })
  function header() {
    q('snapStock').innerHTML = `<time>${date(s.day)}</time>${amounts([s.alloy, s.cores])}`
    q('snapName').value = draft.fit.name
    q('snapBerth').innerHTML =
      (draft.id === null ? '<option value="">New build</option>' : '') +
      s.owned
        .map(
          (k) =>
            `<option value="${k}">${shipName(s, k)}${s.hull === k ? ' · Flagship' : s.escort === k ? ' · Escort' : ''}</option>`,
        )
        .join('')
    q('snapBerth').value = draft.id ?? ''
  }
  function tools() {
    for (let i = 0; i < paint.length; i++)
      btn('paint:' + i).setAttribute('aria-pressed', i === draft.fit.paint)
    q('snapStyle').innerHTML =
      '<small>Hull style</small><span>' + forms[formOf(draft.fit)].name + '</span>' + icon('down', 14)
    q('snapStress').setAttribute('aria-pressed', stress)
    q('snapImpact').hidden = !stress
    q('snapImpact').disabled = draft.cells.length < 2
    q('snapImpact').querySelector('span').textContent =
      draft.selection.k === 'bridge' ? 'Pick target' : 'Test hit'
    q('snapUndo').disabled = !draft.undo.length
    q('snapRedo').disabled = !draft.redo.length
    q('snapMirror').setAttribute('aria-pressed', draft.mirror)
    const pos = draft.selection,
      anchor = pos.k === 'bridge'
    q('snapSelected').innerHTML =
      `<strong>${name(pos.k)}</strong><small>${coords(pos)}${anchor ? '' : ' · ' + faces[pos.d % 6] + (pos.d >= 6 ? ' · ' + Math.floor(pos.d / 6) * 90 + '°' : '')}</small>`
    const loss = draft.risks.get(draft.active)?.length || 0
    q('snapSelected').title =
      'Installed modules · ' + name(pos.k) + (loss ? ' · Destruction releases ' + loss + ' more' : '')
    const { size } = draft.stats.grid.span
    q('snapCount').innerHTML =
      icon('cube', 15) +
      '<span>' +
      draft.cells.length +
      ' / ' +
      limit +
      '<span> parts</span></span><small>' +
      size.map((x) => x * pitch).join(' × ') +
      ' m</small>'
    q('snapDeck').classList.toggle('fdActive', !!pos.port || draft.kind === 'bay')
    if (pos.port) {
      q('snapSelected').querySelector('small').textContent = faces[pos.port.d] + ' · ' + name(pos.port.k)
      q('snapSelected').title += ' · ' + faces[pos.port.d] + ' launch port'
    }
    q('snapFacing').value = String(pos.d % 6)
    q('snapFacing').disabled = anchor
    for (const key of ['turn', 'roll', 'move', 'swap', 'remove']) btn(key).disabled = anchor
    btn('swap').disabled = anchor || pos.k === draft.tool
    btn('swap').title = 'Replace ' + name(pos.k) + ' with ' + name(draft.tool)
    btn('move').setAttribute('aria-pressed', draft.move)
    for (const key of ['prev', 'next']) btn(key).disabled = draft.cells.length === 1
  }
  function rack() {
    const category = draft.kind
    if (category !== section) {
      section = category
      for (const key of Object.keys(categories))
        btn('cat:' + key).setAttribute('aria-pressed', key === category)
      q('snapRack').innerHTML = options[category]
        .map(
          (k) =>
            `<button type="button" data-tool="${k}" data-snap="tool:${k}" aria-label="${name(k)}" class="sfPart">${thumb(k)}<div><strong>${name(k)}</strong><small></small></div><em></em></button>`,
        )
        .join('')
      q('snapRack').scrollTo(0, 0)
    }
    for (const k of options[category]) {
      const el = btn('tool:' + k),
        part = parts[k] || structure[k]
      const need = locked(s, part)
      const owned = part.alloy
        ? Math.max(
            0,
            spare(s, part) +
              (draft.id === null ? 0 : carried(draft.original, part)) -
              carried(draft.fit, part),
          )
        : 0
      el.setAttribute('aria-pressed', !draft.move && draft.tool === k)
      el.classList.toggle('locked', !!need)
      el.title =
        name(k) +
        ' · Each new mount costs 2 alloy. Costs include the mount. Swaps reuse it. · ' +
        part.text +
        (need ? ' · ' + need : '')
      const detail = el.querySelector('small')
      const cost = need
        ? icon('lock', 13) + ' Locked'
        : owned
          ? '<span class="sfGood">' + owned + ' spare</span>'
          : part.alloy
            ? amounts([part.alloy + 2, part.cores])
            : amounts([2, 0])
      detail.innerHTML = cost
      el.querySelector('em').innerHTML = part.draw
        ? `<span class="${part.draw < 0 ? 'sfGood' : ''}">${part.draw > 0 ? '−' : '+'}${Math.abs(part.draw)} ${icon('arc', 13)}</span>`
        : '+' + part.hp + ' HP'
      if (need) el.classList.add('prototype')
    }
    const part = structure[draft.item] || parts[draft.item]
    const reason = locked(s, part)
    q('snapDesc').innerHTML =
      `<div><strong>${draft.move ? 'Moving · ' : ''}${name(draft.item)}</strong><small>${blockMass(cell(draft.item), parts)} mass</small></div><p>${part.text}</p>${reason ? '<p class="sfWarn">' + reason + ' · Trial available</p>' : ''}`
    const neighbors = draft.neighbors
    const focused = q('snapPorts').contains(document.activeElement)
      ? document.activeElement.dataset.snap
      : null
    q('snapPorts').innerHTML =
      `<div class="sfMini">${draft.move ? 'To ' + name(draft.anchor.k) : 'Attach or select'}</div><div>${faces
        .map((face, d) => {
          const p = neighbors[d]
          return b(
            'step:' + d,
            p ? 'cube' : 'plus',
            face,
            (p ? 'Select ' + name(p.k) : 'Snap ' + name(draft.item)) + ' on ' + face,
            p ? 'class="used"' : draft.full ? 'disabled' : '',
          )
        })
        .join('')}</div>`
    if (focused) btn(focused)?.focus({ preventScroll: true })
  }

  function stats() {
    const z = draft.stats,
      grid = z.grid
    q('snapStats').innerHTML =
      [
        ['shield', 'Hull', number(z.hull)],
        ['engine', 'Thrust', Math.round(z.thrust)],
        ['rotate', 'Turn', Math.round(grid.turn * 100) + '%'],
        ['crosshair', 'Guns', grid.guns.length],
        ['drone', 'Wing', z.fighters],
        ['alloy', 'Mass', z.mass],
        ['arc', 'Power', z.draw + ' / ' + z.supply, z.draw > z.supply ? 'sfWarn' : 'sfGood'],
      ]
        .map(
          ([ic, label, val, cls]) =>
            `<div><small>${icon(ic, 13)}${label}</small><strong class="${cls || ''}">${val}</strong></div>`,
        )
        .join('') +
      push(
        'balance',
        'snapBalance',
        'target',
        '',
        'Center of mass, exhaust, gun and bay directions',
        balance,
      ) +
      b('stats', 'right', '', 'Performance and handling details')
  }
  function ledger() {
    const bill = draft.bill,
      status = q('snapStatus')
    const missing = bill.missing.length > 0,
      issue = !!bill.issues?.length
    const shortage = bill.draw > bill.supply
    const check = issue
      ? bill.issues[0].reason
      : missing
        ? 'Install ' + bill.missing.length + ' more system' + (bill.missing.length > 1 ? 's' : '')
        : bill.error
    const saved = onFile(s, draft.fit)
    const ready = draft.id === null ? 'Ready to build' : 'Ready for refit'
    status.textContent =
      notice ||
      (balance
        ? 'Thrust offset · ' +
          (draft.stats.grid.offset * pitch).toFixed(1) +
          ' m · ' +
          Math.round(draft.stats.grid.trim * 100) +
          '% trim loss'
        : check || ready)
    status.className = notice
      ? warn
        ? 'sfWarn'
        : 'sfGood'
      : issue
        ? 'sfWarn'
        : missing
          ? ''
          : check
            ? bill.error === 'No changes to apply'
              ? ''
              : 'sfWarn'
            : 'sfGood'
    status.title = status.textContent
    q('snapCost').innerHTML =
      `<span>${icon('clock', 14)}${bill.days}d</span>${amounts([bill.alloy, bill.cores], s)}${bill.refund ? '<span class="sfGood">+' + bill.refund + ' returned</span>' : ''}`
    q('snapCheck').innerHTML = sockets
      .slice(0, 4)
      .map(({ id, icon: ic, name: title }) => {
        const no = !draft.fit[id],
          more = id === 'power' && shortage
        return b(
          'cat:' + id,
          no ? ic : more ? 'hazard' : 'check',
          title,
          (no ? 'Choose ' : more ? 'Add ' : 'Installed · ') + title,
          'class="' + (no ? 'missing' : more ? 'short' : 'complete') + '"',
        )
      })
      .join('')
    q('snapTest').disabled = !bill.trial
    q('snapTest').title = bill.trial ? 'Simulate combat at no cost' : bill.error
    q('snapAlign').hidden = !issue
    q('snapFit').hidden = issue || (!missing && !shortage)
    q('snapFit').querySelector('span').textContent = missing ? 'Fit basics' : 'Add power'
    q('snapApply').querySelector('span').textContent = draft.id === null ? 'Build ship' : 'Refit ship'
    q('snapApply').disabled = !!bill.error
    q('snapApply').title = bill.error || 'Review cost and time'
    if (condition(s, draft.id)) {
      q('snapApply').querySelector('span').textContent = 'Repair ship'
      q('snapApply').title = 'Open Damage control'
      q('snapApply').disabled = false
    }
    q('snapApply').setAttribute('aria-label', q('snapApply').querySelector('span').textContent)
    q('snapSave').disabled = !validName(draft.fit.name) || saved
    q('snapSave').querySelector('span').textContent = saved ? 'Saved' : 'Save'
    q('snapSave').title = saved ? 'Blueprint saved' : 'Save this blueprint'
    events.markSave?.()
  }
  function tip(message, bad = false) {
    if (listeners.signal.aborted) return
    clearTimeout(timeout)
    notice = message
    warn = bad
    ledger()
    timeout = setTimeout(() => {
      notice = ''
      ledger()
    }, 3200)
  }
  function refresh(target, source) {
    notice = ''
    tools()
    stats()
    rack()
    ledger()
    viewer.refresh(target, source)
  }
  function result(error, target, source) {
    if (error) {
      refresh()
      tip(error, true)
      return
    }
    sound('refit')
    refresh(target, source)
  }
  function tool(k, drag = false) {
    draft.brush(k)
    refresh()
    if (!drag) {
      const el = btn('tool:' + k)
      el?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      sound('select')
    }
  }
  function select(id) {
    draft.select(id)
    viewer.view('edit')
    refresh()
    sound('select')
  }
  function drop(target, move = draft.move, source = draft.active) {
    const change = draft.candidate(target, move, source)
    result(draft.commit(change), target, move ? source : null)
  }
  function hide() {
    if (box.hidden) return
    if (lab) {
      lab.dispose()
      lab = null
      page.replaceChildren()
      viewer.resume()
    }
    box.hidden = true
    for (const el of panel.querySelectorAll('.sfHeader,.sfBody,.sfFooter')) el.inert = false
    callback = null
    if (focusTarget?.isConnected) focusTarget.focus({ preventScroll: true })
    else panel.focus({ preventScroll: true })
  }
  function ask(title, body, approve, fn) {
    if (box.hidden) focusTarget = document.activeElement
    callback = fn
    box.hidden = false
    for (const el of panel.querySelectorAll('.sfHeader,.sfBody,.sfFooter')) el.inert = true
    page.innerHTML = `<div class="eyebrow bars">Orbital shipyard</div><h3 id="snapTitle">${title}</h3>${body}
    <div class="ydAskActions">${b('back', null, approve ? 'Cancel' : 'Close')}${approve ? b('confirm', 'go', approve, approve, primary) : ''}</div>`
    page.scrollTop = 0
    btn('back').focus({ preventScroll: true })
  }
  function permit(fn) {
    const sample = [...designs, ...deckPlans].some((f) => sameFit(fromPlan(s, null, f), draft.fit))
    if (
      !draft.dirty ||
      onFile(s, draft.fit) ||
      sample ||
      (draft.id === null && plans(s).some((f) => sameFit(fromPlan(s, null, f), draft.fit)))
    )
      return fn()
    ask(
      'Discard this draft?',
      `<p>${textSafe(draft.fit.name) || 'This draft'} has unsaved changes. Your fleet will keep its current ships and equipment.</p>${validName(draft.fit.name) ? b('save', 'save', 'Save blueprint') : ''}`,
      'Discard',
      fn,
    )
  }
  function cancel() {
    if (!box.hidden) return hide()
    if (viewer.building) return viewer.stopBuild()
    if (draft.move) {
      draft.move = false
      return refresh()
    }
    permit(events.close)
  }
  function save() {
    if (!validName(draft.fit.name)) return tip('Use a valid name first', true)
    const index = planIndex(s, draft.fit)
    if (index < 0 && plans(s).length >= maxPlans) return library('Delete a plan to free a slot.')
    const commit = () => {
      if (events.plan('plan', draft.fit)) {
        refresh()
        sound('refit')
        tip(draft.fit.name + ' saved')
      } else tip('Unable to save plan', true)
    }
    if (index < 0) return commit()
    ask(
      'Update ' + draft.fit.name + '?',
      '<p>The draft will replace the saved blueprint. Ships in service keep their installed modules.</p>',
      'Update',
      commit,
    )
  }
  function chooseStyle() {
    const cards = Object.entries(forms)
      .map(([key, form], i) => {
        const req = locked(s, form),
          fit = { ...draft.fit, form: key }
        const stats = profile(s, fit)
        return `<button type="button" data-snap="style:${key}" aria-pressed="${formOf(draft.fit) === key}">
        ${thumb(showcase[i].name.toLowerCase())}
        <span><strong>${form.name}</strong><small>${form.text}</small>
        <b>${number(stats.hull)} hull · ${stats.mass} mass · ${Math.round(stats.shield * 100)}% shield</b>
        <em>${req ? icon('lock', 13) + req : formOf(draft.fit) === key ? 'In use' : 'Available'}</em></span></button>`
      })
      .join('')
    ask(
      'Hull style',
      `<p>Keep every mount in place and change how the yard builds your hull. Preview and test any style before research.</p><div class="sfStyles">${cards}</div>`,
    )
  }
  function choosePaint() {
    ask(
      'Choose livery',
      `<div class="sfPaint sfPicker">${paint.map((col, i) => b('livery:' + i, null, '', lights[i] + ' paint', 'style="--color:' + col + '" aria-pressed="' + (draft.fit.paint === i) + '"')).join('')}</div>`,
    )
  }
  function deckCards() {
    return (
      '<div class="shopLibrary sfExamples fdPlans"><header><strong>Flight decks</strong><small>Hull-mounted ports</small></header><div>' +
      deckPlans
        .map(
          (f, i) =>
            `<button type="button" data-snap="carrier:${i}" aria-label="Use ${f.name} hull">${thumb(f.name.toLowerCase())}<span><strong>${f.name}</strong><small>${deckNotes[i]}</small><em>${cellCount(f)} parts · ${hullSize(f)} m</em></span></button>`,
        )
        .join('') +
      '</div></div>'
    )
  }
  function deck() {
    if (lab) return
    if (!draft.cells.some(eligible)) {
      ask(
        'Flight deck',
        `<p>Fit a launch port inside a hull section, pressure drum, sphere or cargo hold. Attach one first or try a carrier below.</p>
        <div class="sfImport">${b('pressure:hull', 'cube', 'Hull section') + b('pressure:drum', 'cube', 'Pressure drum')}</div>${deckCards()}`,
      )
      return
    }
    let controls
    const commit = (change) => {
      if (!change) return
      const error = draft.commit(change)
      result(error)
      if (!error)
        tip(
          draft.selection.port
            ? faces[draft.selection.port.d] + ' port fitted · Save to keep this plan'
            : 'Port removed · Hull intact',
        )
    }
    ask('Flight deck', deckMarkup(), 'Fit port', () => commit(controls.apply()))
    viewer.pause()
    controls = lab = manageDeck(q, btn, draft, {
      name,
      remove(change) {
        hide()
        commit(change)
      },
    })
  }
  function library(warning = '') {
    const list = plans(s)
    const rows = list
      .map(
        (
          f,
          i,
        ) => `<article class="ydRecord"><strong>${f.name}</strong><small>${hullLabel(f)} · ${hullSize(f)} m</small>
      <div>${b('load:' + i, 'bookLog', 'Open plan', 'Open this blueprint as an editable draft') + (draft.id !== null && isGrid(f) ? b('retrofit:' + i, 'yard', 'Refit') : '') + b('forget:' + i, 'trash', '', 'Delete ' + f.name + ' blueprint')}</div></article>`,
      )
      .join('')
    const cards = designs
      .map(
        (f, i) =>
          `<button type="button" data-snap="sample:${i}" aria-label="Use ${f.name} hull">${thumb(f.name.toLowerCase())}<span><strong>${f.name}</strong><small>${notes[i]}</small><em>${cellCount(f)} parts · ${hullSize(f)} m</em></span></button>`,
      )
      .join('')
    ask(
      'Blueprints',
      `<p>Try any design for free. Build when you have the materials and technology.</p>
      <div class="sfImport sfMobileSource">${b('new', 'plus', 'New hull') + b('fixed', 'yard', 'Frames') + b('export', 'export', 'GLB') + b('picker', 'paint', 'Paint')}</div>
      ${warning ? '<p class="sfWarn">' + warning + '</p>' : ''}
      ${rows ? '<h4>My plans · ' + list.length + ' / ' + maxPlans + '</h4>' + rows : ''}
      ${deckCards()}
      <div class="shopLibrary sfExamples"><header><strong>Editable hulls</strong><small>Open as a new draft</small></header><div>${cards}</div></div>
      <div class="sfImport">${b('import', 'import', 'Open file', 'Open an .ovhull file') + b('file', 'export', 'Save file', 'Download this blueprint as an .ovhull file', validName(draft.fit.name) ? '' : 'disabled')}</div>
      ${rows ? '' : '<h4>My plans · 0 / ' + maxPlans + '</h4><p>Save even an unfinished design to return to it later.</p>'}`,
    )
  }
  function copy(f, refit = false) {
    const id = refit ? draft.id : null,
      next = fromPlan(s, id, f)
    if (!next) return tip('Invalid plan', true)
    permit(() => {
      if (id === draft.id && isGrid(next)) {
        draft.load(next)
        header()
        viewer.view('home')
        refresh()
      } else events.open({ id, fit: next })
    })
  }
  async function loadFile(file) {
    if (!file) return
    try {
      if (file.size > 4096) throw Error()
      const f = readHull(await file.text())
      if (!f) throw Error()
      if (listeners.signal.aborted) return
      hide()
      copy(f)
    } catch {
      if (!listeners.signal.aborted) library('Choose a valid .ovhull design.')
    }
  }
  function download() {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([JSON.stringify(draft.fit)], { type: 'application/json' }))
    a.download = draft.fit.name.replaceAll(' ', '-') + '.ovhull'
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  }

  function manifest() {
    const list = draft.cells
      .map((c, i) => {
        const id = positionId(c),
          issue = draft.bill.issues.find((p) => p.at === id),
          loss = draft.risks.get(id)?.length || 0
        return `<button type="button" data-snap="select:${id}" aria-pressed="${id === draft.active}">${thumb(c.k)}<div><strong>${name(c.k)}${c.port ? ' · ' + name(c.port.k) : ''}</strong><small>${coords(c)} · ${c.port ? faces[c.port.d] + ' launch' : faces[c.d % 6]}</small></div>${issue ? '<em>' + issue.reason + '</em>' : loss ? '<em>Releases ' + loss + '</em>' : ''}${icon('right', 16)}</button>`
      })
      .join('')
    ask(
      'Installed modules · ' + draft.cells.length,
      `<p>Select a module to edit it. Each grid step is 20 m. Orange counts show how many other parts detach if that module is destroyed. A second support path can save them.</p><div class="sfList">${list}</div>`,
    )
  }
  function details() {
    const stats = draft.stats,
      g = stats.grid
    const source = profile(s, draft.id === null ? fitFor(s) : draft.original)
    const percent = (v) => Math.round(v * 100) + '%'
    const rows = [
      ['Hull', (z) => number(z.hull)],
      ['Reserve shield', (z) => number(Math.round(z.hull * z.shield))],
      ['Mass', (z) => z.mass],
      ['Thrust', (z) => Math.round(z.thrust)],
      ['Turn rate', (z) => percent(z.grid?.turn || 1)],
      ['Trim loss', (z) => percent(z.grid?.trim || 0)],
      ['Transfer time', (z) => (z.thrust ? percent(z.transit) : '—')],
      ['Gun damage / volley', (z) => z.firepower.toFixed(1)],
      ['Rail damage', (z) => (z.rail ? Math.round(z.railDamage) : '—')],
      ['Lance damage', (z) => (z.lance ? Math.round(z.lanceDamage) : '—')],
      ['Cooling per second', (z) => z.cooling.toFixed(1)],
      ['Strike wing', (z) => z.fighters],
      ['Mining bonus', (z) => '+' + z.mining],
      ['Power draw', (z) => z.draw + ' / ' + z.supply],
    ]
    ask(
      'Performance',
      `<table class="ydSpec"><thead><tr><th>System</th><th>${draft.id === null ? 'Flagship' : 'Fitted'}</th><th>Draft</th></tr></thead><tbody>${rows.map(([k, get]) => `<tr><td>${k}</td><td>${get(source)}</td><td class="cyan">${get(stats)}</td></tr>`).join('')}</tbody></table>
     <p>Center of mass · ${g.center.map((v) => (v * pitch).toFixed(1)).join(' / ')} m from the core.</p>
     <p>Aft engines supply forward thrust. Other engines help the ship turn. Your thrust line is ${(g.offset * pitch).toFixed(1)} m off center, which costs ${percent(g.trim)} of forward thrust.</p>
     <p>Heavy parts far from the center slow turns. Mirror your engines to balance the ship. Use the target button to see engine exhaust, gun and bay directions.</p>`,
    )
  }
  function impact() {
    if (lab || draft.cells.length < 2) return
    let remaining
    ask(
      'Damage test',
      `<div class="sfImpact">
        <div class="sfHitView">
          <div id="dockModel" class="fcStage"></div>
          <div class="sfHitCamera">
            <button type="button" id="separate" aria-pressed="false" hidden>Separate</button>
            <button type="button" id="restoreHull" title="Reset the hull and camera">Reset</button>
          </div>
          <span>Drag to rotate · Tap a module</span>
        </div>
        <div class="sfHitPanel">
          <div class="sfHitName"><b>${textSafe(draft.fit.name) || 'Untitled'}</b><span id="partCount"></span></div>
          <div id="equipment" aria-label="Connected systems"></div>
          <div id="impactPower"></div>
          <div class="sfHitFire">
            <select id="mount" aria-label="Select a module"></select>
            <button id="testHit" type="button" disabled>${icon('battle', 15)} Test hit</button>
          </div>
          <p id="dockStatus" role="status"></p>
        </div>
      </div>
      <small class="sfHitNote">Simulation only. Rebuild hull keeps the attached parts in your draft. Undo restores the design.</small>`,
      'Rebuild hull',
      () => {
        if (!remaining) return
        draft.load(remaining)
        stress = false
        viewer.view('home')
        refresh()
        sound('refit')
        tip('Surviving hull · Undo restores your draft')
      },
    )
    btn('back').querySelector('span').textContent = 'Close'
    btn('back').setAttribute('aria-label', 'Close damage test')
    btn('back').title = 'Return to the original draft'
    viewer.pause()
    lab = impactView(
      q,
      s.tech,
      (test) => {
        const { stats, disabled, bus } = test.ship
        const drive = disabled[2] ? 'Maneuvering jets' : 'Thrust ' + Math.round(stats.thrust)
        q('impactPower').textContent = drive + ' · Power ' + stats.draw + ' / ' + stats.supply
        q('impactPower').classList.toggle('off', bus < 1 || disabled[2])
        remaining = test.changed ? test.remaining : null
        btn('confirm').disabled = !remaining
      },
      () => sound('kill'),
    )
    const direct = draft.selection.k !== 'bridge'
    lab.load(draft.fit, direct ? draft.active : 'critical')
    if (direct) lab.fire()
  }
  function help() {
    ask(
      'Build a hull',
      `<p><b>1. Lay the keel.</b> Choose a part, then select a glowing + on the core. Repeat to grow a branch. Each port is 20 m from the next. Try Mirror to place matching parts on the opposite side.</p>
      <p><b>Flight deck [L]</b> fits a launch port inside a hull section, pressure drum, sphere or cargo hold. Pick a clear face and test a launch. Strike and swarm ports send fighters. Press 2 in battle to launch your wing.</p>
      <p><b>2. Set the layout.</b> Click a fitted part to expose its ports. Drag a part onto a free port to move it. Or choose Move, select another module and tap one of its free faces. The module count opens the full list.</p>
      <p><b>3. Choose the direction.</b> Aim engine exhaust aft. Clear the whole launch lane for an integrated port. Leave the next cell clear in front of each weapon or dedicated bay. Turrets track targets in flight. Roll turns a module around its own axis.</p>
      <p><b>4. Fit for flight.</b> Install a gun, a flight port or bay, an engine and enough power. Fit basics fills missing systems. Clear lanes tries to rotate blocked parts. Test flight is free, even with locked gear.</p>
      <p><b>5. Stress test.</b> Press B. Numbers show how many other modules each joint supports. Select a numbered joint and choose Test hit (K) to break it. Reset, try another shot, or edit the surviving hull. Undo restores the original draft. A second truss path can prevent separation.</p>
      <p><b>6. Commission.</b> A core costs 10 alloy. Each additional mount costs 2 alloy plus the part. Refit reuses parts first. Shrinking a frame returns 1 alloy per removed mount.</p>
      <p>Drag empty space or the core to orbit. Pinch or scroll to zoom. Shift-drag or right-drag to pan. Home resets the view.</p>
      <p>R rotates · T rolls · M mirrors · G moves · Delete removes · H hides the guides · Ctrl Z undoes · Ctrl Shift Z redoes.</p>`,
    )
  }
  function review() {
    const { bill, fit, id, stats } = draft
    if (bill.error) return tip(bill.error, true)
    const alerts = s.raiders
      .filter((r) => r.eta > s.day && r.eta <= s.day + bill.days)
      .map((r) => byId[r.id].name)
    ask(
      (id === null ? 'Build ' : 'Refit ') + fit.name + '?',
      `<p>${byId[s.here].name} orbit · ${draft.cells.length} modules · ${hullSize(fit)} m span</p>
      ${sockets
        .map((o) => {
          const qty = draft.cells.filter((c) => slotsById[installed(c)] === o.id).length
          return qty
            ? `<div class="ydLoot">${icon(o.icon, 16)}<strong>${o.name}</strong><span>${qty}</span></div>`
            : ''
        })
        .join('')}
      ${bill.make.length ? '<p><b>Fabricate</b> · ' + listItems(bill.make) + '</p>' : ''}
      ${bill.stow.length ? '<p><b>Return to storage</b> · ' + listItems(bill.stow) + '</p>' : ''}
      ${bill.refund ? '<p>Recover ' + bill.refund + ' alloy from removed mounts.</p>' : ''}
      ${alerts.length ? '<p class="sfWarn">Raid due at ' + alerts.join(', ') + ' during construction.</p>' : ''}
      <p>${id === null ? fit.name + ' takes command. ' + shipName(s) + ' will escort it.' : 'The ship will keep its current assignment.'}</p>
      <div class="ydBill">${bill.days} days · ${bill.alloy} alloy · ${bill.cores} cores</div>`,
      id === null ? 'Commission' : 'Confirm refit',
      () => {
        const result = events.apply(id, fit)
        if (!result) {
          draft.update()
          refresh()
          return tip('Review your resources', true)
        }
        draft.id = result.id
        draft.original = fitFor(s, result.id)
        draft.update()
        draft.undo = []
        draft.redo = []
        header()
        refresh()
        sound('victory')
        tip(fit.name + (result.build ? ' commissioned · Flagship' : ' refitted'))
        if (result.days) viewer.startBuild()
      },
    )
  }
  async function action(raw) {
    const [op, arg] = raw.split(':')
    if (op === 'back') return hide()
    if (op === 'confirm') {
      const fn = callback
      hide()
      fn?.()
      return
    }
    if (op === 'exit') return cancel()
    if (op === 'help') return help()
    if (op === 'skip') return viewer.stopBuild()
    if (op === 'impact') return impact()
    if (op === 'air') return events.hangar({ ...draft.seed, camera: viewer.camera })
    if (op === 'deck') return deck()
    if (op === 'pressure') {
      hide()
      tool(arg)
      tip('Snap this section to a free face, then open Flight deck')
      return
    }
    if (op === 'carrier') {
      hide()
      return copy(deckPlans[+arg])
    }
    if (op === 'manifest') return manifest()
    if (op === 'stats') return details()
    if (op === 'styles') return chooseStyle()
    if (op === 'style') {
      hide()
      const fit = { ...draft.fit, form: arg }
      if (arg === 'orbital') delete fit.form
      draft.load(fit, draft.active)
      refresh()
      tip(forms[arg].name + ' · ' + (locked(s, forms[arg]) || forms[arg].text))
      sound('refit')
      return
    }
    if (op === 'plans') return library()
    if (op === 'import') return q('snapInput').click()
    if (op === 'file') return download()
    if (op === 'save') {
      hide()
      return save()
    }
    if (op === 'export') {
      btn('export').disabled = true
      try {
        await exportDesign({
          ...draft.model,
          name: validName(draft.fit.name) ? draft.fit.name : 'Prototype',
        })
        tip('GLB model exported')
      } catch {
        tip('Export failed. Try again.', true)
      }
      if (!listeners.signal.aborted) btn('export').disabled = false
      return
    }
    if (op === 'load' || op === 'retrofit' || op === 'sample') {
      hide()
      return copy(op === 'sample' ? designs[+arg] : plans(s)[+arg], op === 'retrofit')
    }
    if (op === 'forget') {
      const plan = plans(s)[+arg]
      return ask(
        'Delete ' + plan.name + '?',
        '<p>Only this blueprint will be removed. Installed parts and ships will stay in your fleet.</p>',
        'Delete',
        () => {
          events.plan('forget', +arg)
          ledger()
          library()
        },
      )
    }
    if (op === 'select') {
      hide()
      select(+arg)
      viewer.view('home')
      return
    }
    if (op === 'new' || op === 'fixed') {
      hide()
      return permit(() => events.open({ id: null, ...(op === 'new' ? { fit: newGrid(s) } : {}) }))
    }
    if (op === 'tool') return tool(arg)
    if (op === 'cat') return tool(draft.kind === arg ? draft.tool : options[arg][0])
    if (op === 'stress') {
      stress = !stress
      if (stress) {
        if (q('snapClean').getAttribute('aria-pressed') === 'true') viewer.view('clean')
        balance = false
      }
      return refresh()
    }
    if (op === 'balance') {
      stress = false
      balance = !balance
      return refresh()
    }
    if (
      (op === 'paint' && panel.querySelector('.sfTools .sfPaint button:nth-child(6)').offsetWidth === 0) ||
      op === 'picker'
    )
      return choosePaint()
    if (op === 'livery') hide()
    if (op === 'paint' || op === 'livery') {
      draft.load({ ...draft.fit, paint: +arg }, draft.active)
      return refresh()
    }
    if (op === 'mirror') {
      draft.mirror = !draft.mirror
      refresh()
      return tip(draft.mirror ? 'Mirror on · Port and starboard' : 'Mirror off')
    }
    if (op === 'move') {
      draft.move = !draft.move
      refresh()
      if (draft.move) tip('Tap a module, then a free port · Esc cancels')
      return
    }
    if (op === 'prev' || op === 'next') {
      const arr = draft.cells,
        i = arr.indexOf(draft.anchor)
      return select(positionId(arr[(i + arr.length + (op === 'prev' ? -1 : 1)) % arr.length]))
    }
    if (op === 'step') {
      const occupied = draft.neighbors[+arg]
      if (occupied) return select(positionId(occupied))
      const p = draft.ports.find((c) => c.d === +arg)
      if (!p)
        return tip(
          draft.full ? '48 parts · Swap or remove a module first' : 'Reached the hull boundary',
          true,
        )
      return drop(p)
    }
    if (op === 'undo' || op === 'redo') {
      draft.back(op === 'redo')
      header()
      return refresh()
    }
    if (op === 'turn' || op === 'roll') return result(draft.turn(op === 'roll' ? 'roll' : undefined))
    if (op === 'swap' && draft.kind === 'bay' && eligible(draft.selection)) return deck()
    if (op === 'swap') return result(draft.edit('replace', { kind: draft.tool }))
    if (['fit', 'align', 'remove'].includes(op)) return result(draft.edit(op))
    if (op === 'apply') return condition(s, draft.id) ? permit(() => events.repair(draft.id)) : review()
    if (op === 'test' && !launching) {
      launching = true
      return events.trial({ ...draft.seed, camera: viewer.camera })
    }
    viewer.view(op)
  }
  listen(panel, 'click', (e) => {
    if (e.target === box) return hide()
    const el = e.target.closest('[data-snap],[data-side]')
    if (!el || el.disabled) return
    if (el.dataset.side) return action('step:' + el.dataset.side)
    sound('click')
    action(el.dataset.snap)
  })
  listen(q('snapName'), 'input', (e) => {
    draft.fit.name = e.target.value.trim()
    draft.update()
    notice = ''
    ledger()
  })
  listen(q('snapName'), 'change', () => {
    q('snapName').value = draft.fit.name
  })
  listen(q('snapInput'), 'change', (e) => {
    loadFile(e.target.files[0])
    e.target.value = ''
  })
  listen(q('snapFacing'), 'change', (e) => result(draft.turn(+e.target.value)))
  listen(q('snapBerth'), 'change', (e) => {
    const id = +e.target.value
    e.target.value = draft.id ?? ''
    permit(() => events.open({ id }))
  })
  // Module buttons and handles are rebuilt after a snap. The next hotkey
  // may arrive on the document before a new socket has focus.
  listen(document, 'keydown', (e) => {
    if (!panel.isConnected || e.target.matches('input,select,textarea') || !box.hidden || e.altKey) return
    const key = e.key.toLowerCase()
    const code =
      e.ctrlKey || e.metaKey
        ? { z: e.shiftKey ? 'redo' : 'undo', y: 'redo', s: 'save' }[key]
        : {
            '[': 'prev',
            ']': 'next',
            '+': 'in',
            '=': 'in',
            '-': 'out',
            home: 'home',
            g: 'move',
            m: 'mirror',
            r: 'turn',
            t: 'roll',
            h: 'clean',
            b: 'stress',
            k: 'impact',
            l: 'deck',
            delete: 'remove',
            backspace: 'remove',
          }[key] || (/^[1-6]$/.test(key) ? 'cat:' + Object.keys(categories)[+key - 1] : null)
    if (code) {
      e.preventDefault()
      if (e.repeat && ['mirror', 'move', 'clean', 'stress', 'remove', 'save'].includes(code)) return
      if (!btn(code)?.disabled) action(code)
    }
  })
  header()
  refresh()
  if (seed?.equip && slotsById[seed.equip]) tool(seed.equip)
  if (seed?.library) library()
  return {
    cancel,
    dispose() {
      lab?.dispose()
      listeners.abort()
      clearTimeout(timeout)
      viewer.dispose()
    },
  }
}
