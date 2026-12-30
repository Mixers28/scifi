// Service shares Fire control's 3D orbit controls. Membership, stock and
// quotes come from the campaign instead of a second UI inventory.
import { icon } from '../icons.js'
import { sound } from '../sound.js'
import { byId, body } from './atlas.js'
import { availableSalvage, towRoutes, date, manifest } from './campaign.js'
import { vessel, patches, casualties } from './damage.js'
import { cmd, control } from './dashboard.js'
import { assigned, airSummary } from './airCondition.js'
import { parts, shipName, partName, spare } from './yard.js'
import { condition, hullPercent, wounded, needed, partPercent } from './integrity.js'
import { canReach, donorParts, port, priorityPart, repairOrder, role, stranded } from './recovery.js'
import { scope } from './scope.js'
import { rescueRig } from './rescueRig.js'
import { drillActive, drillName, wingDrill } from './workshop.js'

const pad = (i) => String(i + 1).padStart(2, '0')
const dname = (s, k) => (parts[k] ? partName(s, parts[k]) : '')
const label = (s, p) => dname(s, p.k) || p.label
const severity = (p) => (p.lost ? 'gone' : p.hp < p.max ? 'hurt' : 'ok')
const status = (p) => (p.lost ? 'Missing' : p.hp === p.max ? 'Intact' : partPercent(p) + '%')
const button = (key, title, ic, cls = '', attrs = '') =>
  `<button type="button" data-dc="${key}" class="${cls}" ${attrs}>${ic ? icon(ic, 17) : ''}${title}</button>`
const subhead = (ic, title, other = '') =>
  `<div class="dcSub">${icon(ic, 18)}<h3>${title}</h3>${other}</div>`
const span = (count, word) => count + ' ' + word + (count === 1 ? '' : 's')
const cost = (r) =>
  r.alloy + ' alloy' + (r.cores ? ' · ' + span(r.cores, 'core') : '') + ' · ' + span(r.days, 'day')
const daytag = (r) => '<small>' + span(r.days, 'day') + '</small>'
const kitText = (n) => (n ? span(n, 'hull kit') : '')
const stock = (r) => [manifest(r.spares), kitText(r.frames)].filter(Boolean).join(', ')
const receipt = (msg) =>
  `<div class="dcReceipt" role="status">${icon('check', 16)}<span>${msg}</span></div>`
export const roomHTML = () => `
  <header class="dcHead">
    <div><div class="eyebrow bars" id="dcLabel"></div><h2 id="modalHeading">Damage control</h2></div>
    <aside id="dcAssets"></aside>
    ${control('close', 'Close damage control', 'close')}
  </header>
  <section class="dcBody">
    <div class="dcShip">
      <div class="dcSpace">
        <img class="dcWorld" alt="">
        <div class="dcCamera">
          <div id="dcIdentity"></div>
          <div class="dcTools">
            ${button('ghosts', '<span>Gaps</span>', 'cube', '', 'title="Show missing parts" aria-label="Show missing parts" aria-pressed="true"')}
            ${button('split', '<span>Separate</span>', 'expand', '', 'title="Separate modules" aria-label="Separate modules" aria-pressed="false"')}
            ${button('center', '', 'locate', '', 'aria-label="Reset view" title="Reset view"')}
          </div>
        </div>
        <div id="dcScene"></div>
        <div id="dcReadout"></div>
        <div id="dcProgress" hidden></div>
      </div>
      <div class="dcLedger">
        <div class="dcLegend"></div>
        <div id="dcParts"></div>
      </div>
    </div>
    <aside id="dcOrders" aria-label="Repair orders"></aside>
  </section>
  <footer class="dcFoot">
    <div id="dcFleet"></div>
    <div>${drillActive ? cmd('resetDrill', 'Reset drill', 'reset') + cmd('exitDrill', 'Exit drill', 'left') : cmd('fleet', 'Fleet', 'ship')}
    ${cmd('close', 'System map', 'system')}</div>
  </footer>`

export function damageControl(root, s, initial, apply, refresh, focus, requested) {
  const sel = (q) => root.querySelector(q)
  const scene = sel('#dcScene')
  const fx = rescueRig(scene)
  const view = scope(scene, choose, null, fx)
  const orders = sel('#dcOrders')
  const reduced = matchMedia('(prefers-reduced-motion:reduce)')
  const events = new AbortController()
  const clicked = (k) => sel('[data-dc="' + k + '"]')
  let id,
    a,
    q,
    job,
    frame,
    note = '',
    showAll = false,
    expanded = false,
    towDest
  const statusLine = () => {
    if (!a.hp) return ['Derelict', 'gone']
    const faults = ['', 'Guns', 'Drive', 'Power', 'Bays'].filter((v, i) => i && a.disabled[i])
    if (faults.length) return [faults.join(' + ') + ' offline', 'gone']
    if (condition(s, id)) return ['Flight capable', 'hurt']
    return ['Ready for flight', 'ok']
  }
  function updateSupplies() {
    sel('#dcAssets').innerHTML =
      `<span>${icon('clock', 16)}${date(s.day)}</span><span>${icon('alloy', 16)}${s.alloy} alloy</span><span>${icon('core', 16)}${span(s.cores, 'core')}</span>`
  }
  function change(which, focus) {
    id = which
    a = vessel(s, id, false)
    const issues = a.sections.filter((p) => p.lost || p.hp < p.max)
    showAll = !issues.length
    q = a.sections[focus] || priorityPart(a)
    if (!issues.includes(q)) showAll = true
    const station = port(s)
    sel('#dcLabel').textContent =
      (drillActive ? drillName() : 'Fleet service') +
      ' / ' +
      byId[s.here].name +
      (station ? ' shipyard' : ' orbit')
    updateSupplies()
    const planet = body(s.here)
    sel('.dcSpace').style.backgroundImage =
      'linear-gradient(180deg,#06101ee8,transparent 32%,#040b1580),url("' + assets.world_galaxy + '")'
    sel('.dcWorld').src = assets['world_' + planet] || assets.world_earth
    const [readiness, c] = statusLine()
    sel('#dcIdentity').innerHTML = `<b>${a.name}</b><span class="${c}">${readiness}</span>`
    sel('#dcReadout').innerHTML =
      `<div><label>Hull integrity</label><b>${hullPercent(s, id)}%</b></div><div class="dcBar"><i style="width:${hullPercent(s, id)}%"></i></div>
      <div><span>${Math.ceil(a.hp)} / ${a.max} HP</span><span>${a.hp ? Math.round(a.bus * 100) : 0}% power</span><span>${a.hp ? Math.round(a.stats.thrust) : 0} thrust</span></div>`
    sel('#dcFleet').innerHTML =
      s.owned.length === 1
        ? `<small>${role(s, id)} · ${a.name}</small>`
        : '<label for="dcChoose">Vessel</label><select id="dcChoose">' +
          [s.hull, ...s.owned.filter((i) => i !== s.hull)]
            .map(
              (i) =>
                `<option value="${i}"${i === id ? ' selected' : ''}>${shipName(s, i)} · ${role(s, i)} · ${hullPercent(s, i)}%${needed(s, i) ? ' / ' + needed(s, i) + ' missing' : ''}</option>`,
            )
            .join('') +
          '</select>'
    root.dataset.ship = id
    view.show(a, q.i)
    if (!view.isGL) clicked('split').hidden = true
    paint()
  }
  function choose(p) {
    if (job || !p) return
    q = p
    if (!q.lost && q.hp === q.max) showAll = true
    view.select(q.i)
    paint()
    sound('select')
  }
  function list() {
    const hurt = patches(a),
      missing = casualties(a)
    const active = missing.length + hurt.length
    const entries = showAll
      ? a.sections
      : [...missing.sort((x, y) => Number(canReach(a, y)) - Number(canReach(a, x))), ...hurt]
    sel('.dcLegend').innerHTML =
      `<div><span class="gone">${missing.length} missing</span><span class="hurt">${hurt.length} damaged</span><span class="ok">${a.sections.length - active} intact</span></div>` +
      (active
        ? button(
            'all',
            showAll ? 'Damage only' : 'All ' + a.sections.length,
            showAll ? 'hazard' : 'destination',
          )
        : '')
    const box = sel('#dcParts')
    box.innerHTML = entries
      .map(
        (p) => `
     <button class="dcModule ${severity(p)}" type="button" data-dc="pick:${p.i}" aria-pressed="${p.i === q.i}">
       <img src="${assets['part_' + p.k]}" alt="">
       <span><b>${label(s, p)}</b><small>${pad(p.i)} · ${status(p)}</small></span>
     </button>`,
      )
      .join('')
    const picked = clicked('pick:' + q.i)
    if (picked) box.scrollLeft = picked.offsetLeft - (box.clientWidth - picked.clientWidth) / 2
  }
  function patchUI() {
    const r = repairOrder(s, { id, mode: 'drones', i: q.i })
    if (!r.days) {
      if (!a.hp || (!patches(a).length && a.hp === a.max)) return ''
      return '<article>' + subhead('drone', 'Repair drones') + '<p>' + r.error + '</p></article>'
    }
    const patch = [
      r.hull ? '+' + r.hull + ' hull HP' : '',
      r.work.length ? span(r.work.length, 'module') : '',
    ]
      .filter(Boolean)
      .join(' · ')
    return `<article>${subhead('drone', 'Repair drones', daytag(r))}
      <p><b>${patch}</b> with ${r.tender.name}’s drones. ${q.hp > 0 && q.hp < q.max ? label(s, q) + ' first.' : needed(s, id) ? 'Missing parts need a yard.' : ''}</p>
      ${button('drones', 'Deploy drones <em>1 alloy</em>', 'repair', 'dcCommit', r.error ? 'disabled' : '')}
      ${r.error ? '<p class="gone">Need 1 alloy. Reserve repairs are free at a yard.</p>' : ''}</article>`
  }
  function towUI() {
    const routes = towRoutes(s)
    if (!routes.length) return ''
    const target = routes.find((r) => r.to === towDest) || routes[0]
    towDest = target.to
    const pick =
      routes.length > 1
        ? '<select aria-label="Tow destination" id="dcDest">' +
          routes
            .map(
              (r) =>
                `<option value="${r.to}" ${r === target ? 'selected' : ''}>${byId[r.to].name} shipyard · ${r.days}d</option>`,
            )
            .join('') +
          '</select>'
        : ''
    const risk = s.raiders.find((r) => r.eta > s.day && r.eta <= s.day + target.days)
    return `<article>${subhead('yard', 'Recovery tug', daytag(target))}
      <p>${stranded(s) != null ? 'Normal transfers are grounded. ' : ''}Tow the fleet to a shipyard. <b>No alloy cost.</b></p>${pick}
      ${risk ? '<p class="hurt">Raid at ' + byId[risk.id].name + ' before arrival.</p>' : ''}
      ${availableSalvage(s, s.here) ? '<p class="hurt">Uncollected salvage stays here.</p>' : ''}
      ${button('tow', 'Tow to ' + byId[target.to].name + ' <em>' + target.days + 'd</em>', 'go', !patches(a).length || !a.hp ? 'dcCommit' : 'dcSecondary')}
    </article>`
  }
  function replaceUI() {
    if (!q.lost) return ''
    const title = subhead('cube', 'Replace section', '<small>' + pad(q.i) + '</small>')
    if (!canReach(a, q)) {
      const root = priorityPart(a)
      return (
        '<article>' +
        title +
        '<p>Reconnect the mount to the command core first.</p>' +
        button('pick:' + root.i, 'Go to ' + label(s, root), 'target', 'dcSecondary') +
        '</article>'
      )
    }
    const donor = donorParts(s, q)
    const option = (k) => {
      const r = repairOrder(s, { id, i: q.i, k, mode: 'part' })
      const stored = !!r.spares?.[k] || !!r.frames
      const name = dname(s, k) || label(s, q)
      const caption = !r.days
        ? r.error
        : (stored ? (r.frames ? 'From hull kit' : 'In storage ×' + spare(s, parts[k])) : 'Fabricate') +
          ' · ' +
          cost(r)
      return `<button type="button" data-dc="part:${k}" aria-label="Fit ${name}" ${r.error ? 'disabled' : ''} class="dcDonor ${stored ? 'stocked' : ''}"><img alt="" src="${assets['part_' + k]}"><span><b>${stored ? 'Fit ' : 'Build '}${name}</b><small>${caption}</small></span>${icon('right', 16)}</button>`
    }
    const exact = parts[q.k]?.alloy && spare(s, parts[q.k])
    return `<article>${title}<div class="dcDonors">${exact ? option(q.k) : ''}${donor.map((p) => option(p.id)).join('')}${exact ? '' : option(q.k)}</div></article>`
  }
  function overhaul() {
    const r = repairOrder(s, { id, mode: 'dock' })
    if (!r.days) return ''
    const slow = repairOrder(s, { id, mode: 'reserve' })
    const used = stock(r)
    const clean = needed(s, id) === 1 && r.work.length === 1 && q.lost && !r.hull
    if (clean && !r.alloy && !r.cores) return ''
    return `<article>${subhead('yard', 'Full overhaul', daytag(r))}
      <p>${r.slots ? 'Restore the current design and patch the hull.' : 'Repair all attached systems and the hull.'}${used ? ' Uses ' + used + '.' : ''}</p>
      ${!clean ? button('dock', 'Restore ship <em>' + r.alloy + ' alloy' + (r.cores ? ' · ' + span(r.cores, 'core') : '') + '</em>', 'yard', !q.lost ? 'dcCommit' : 'dcSecondary', r.error ? 'disabled' : '') : ''}
      ${r.alloy || r.cores ? button('reserve', 'Reserve rebuild <em>Free · ' + slow.days + 'd</em>', 'clock', 'dcQuiet') : ''}
      ${r.error ? '<p class="hurt">Short on supplies. Reserve crews take longer.</p>' : ''}</article>`
  }
  function paint() {
    list()
    const clean = !condition(s, id)
    const docked = port(s)
    const next = wounded(s).find((i) => i !== id)
    const salvage = availableSalvage(s, s.here)
    const history = note ? receipt(note) : ''
    const wing = s.airDamage?.[id] && airSummary(assigned(s, id))
    const serviceLink = wing
      ? cmd(
          'wingService:' + id,
          'Wing service · ' + wing.damaged + ' damaged · ' + wing.lost + ' lost',
          'strike',
          'dcSecondary',
        )
      : ''
    const extra = salvage
      ? `<article>${subhead('salvage', 'Wreck in orbit')}<p>${manifest(s.crates?.[s.here]) || 'Recover parts and alloy before you leave.'}</p>${button('recover', 'Send recovery drones', 'salvage', 'dcSecondary')}</article>`
      : ''
    const hint = q.lost
      ? docked
        ? 'Vacant mount'
        : 'Requires a shipyard'
      : q.hp === q.max
        ? 'Operational'
        : 'Attached · Can be patched'
    const active = `<div class="dcFocus ${severity(q)}"><img src="${assets['part_' + q.k]}" alt=""><div><small>SECTION ${pad(q.i)} · ${status(q)}</small><strong>${label(s, q)}</strong><span>${hint}</span></div></div>`
    const held = id === initial && parts[requested] && spare(s, parts[requested]) > 0
    const reservation =
      held && !clean && !a.sections.some((p) => p.lost && p.slot === parts[requested].slot)
        ? '<div class="dcStocks">' +
          icon('salvage', 15) +
          dname(s, requested) +
          ' stored. Finish repairs to refit.</div>'
        : ''
    const done = clean
      ? `<article>${subhead('check', 'All systems online')}<p>${a.name} is cleared for flight. ${a.sections.length} modules connected. ${label(
          s,
          a.sections.find((p) => p.slot === 'engine'),
        )} online.</p>
    ${next != null ? button('ship:' + next, 'Service ' + shipName(s, next), 'repair', 'dcCommit') : drillActive && !wingDrill && id === 4 && s.here === 'earth' ? cmd('drillMars', 'Return to Mars', 'go', 'dcCommit') : cmd('close', 'Return to map', 'system', 'dcCommit')}
    ${held ? cmd('yard:fit-' + requested, 'Fit ' + dname(s, requested), 'cube', 'dcSecondary') : cmd('yard:' + id, 'Refit ship', 'yard', 'dcQuiet')}</article>`
      : ''
    orders.innerHTML =
      history +
      serviceLink +
      reservation +
      (clean
        ? done + active
        : active +
          extra +
          (docked
            ? replaceUI() + (!q.lost ? patchUI() : '') + overhaul() + (q.lost ? patchUI() : '')
            : patchUI() + towUI())) +
      (!clean && docked
        ? '<div class="dcStocks">' +
          icon('salvage', 15) +
          span(s.yard?.frames || 0, 'hull kit') +
          ' in storage</div>'
        : '')
    orders.scrollTop = 0
  }
  function run(type, k) {
    const old = a
    const dest = towDest
    const r =
      type === 'tow'
        ? apply('tow', { id, dest })
        : type === 'recover'
          ? apply('recover')
          : apply('service', { id, mode: type, i: q.i, k })
    if (!r) return
    refresh()
    if (type === 'recover') {
      note =
        'Recovered ' +
        [manifest(r.intact), kitText(r.frames), r.gain[0] + ' alloy'].filter(Boolean).join(', ') +
        '.'
      sound('refit')
      paint()
      updateSupplies()
      return
    }
    const fresh = vessel(s, id, false)
    const tug = type === 'tow',
      drone = type === 'drones'
    const newParts = fresh.sections.filter((p) => !p.lost && old.sections[p.i].lost).map((p) => p.i)
    const ready =
      type === 'part'
        ? label(s, fresh.sections[q.i]) + ' fitted'
        : type === 'reserve'
          ? 'Reserve rebuild complete'
          : 'Overhaul complete'
    const op = tug
      ? 'Under tow to ' + byId[dest].name
      : drone
        ? 'Repair drones deployed'
        : type === 'part'
          ? 'Fitting ' + label(s, fresh.sections[q.i])
          : 'Restoring ship'
    const spent = type === 'part' && stock(r) ? (r.frames ? '1 hull kit' : '1 spare') : stock(r)
    note = tug
      ? 'Docked at ' + byId[dest].name + ' · ' + span(r.days, 'day') + ' under tow'
      : drone
        ? 'Patched ' +
          [r.hull ? '+' + r.hull + ' HP' : '', r.work.length ? span(r.work.length, 'module') : '']
            .filter(Boolean)
            .join(' and ') +
          (needed(s, id) ? '. Gaps remain.' : '')
        : ready + (spent ? ' · ' + spent + ' used' : '') + ' · ' + cost(r)
    if (r.news?.length) note += ' · ' + r.news[0]
    job = { ...r, mode: type, newParts }
    root.dataset.activity = type
    orders.inert = true
    sel('#dcFleet').inert = true
    const info = sel('#dcProgress')
    info.hidden = false
    info.innerHTML = `<div><b>${op}</b><span>${span(r.days, 'day')}</span>${button('skip', 'Skip', 'right')}</div><div class="dcBar"><i></i></div>`
    if (!tug && !drone) view.show(fresh, q.i)
    if (expanded) {
      expanded = view.split()
      clicked('split').setAttribute('aria-pressed', expanded)
    }
    const duration = reduced.matches ? 0 : tug ? 4300 : drone ? 2900 : 2600
    const start = performance.now()
    const bar = info.querySelector('i')
    const labelText = info.querySelector('span')
    sound(tug ? 'launch' : 'refit')
    function step(time) {
      const u = duration ? Math.min(1, Math.max(0, (time - start) / duration)) : 1
      fx.set(job, u)
      if (tug) {
        labelText.textContent = Math.max(0, Math.ceil(r.days * (1 - u))) + 'd left'
        sel('.dcSpace').style.backgroundPosition = u * 100 + '% 50%'
      }
      bar.style.width = u * 100 + '%'
      view.redraw()
      if (u >= 1) return complete()
      frame = requestAnimationFrame(step)
    }
    info.scrollIntoView({ block: 'nearest' })
    clicked('skip').focus({ preventScroll: true })
    step(start)
  }
  function complete() {
    if (!job) return
    cancelAnimationFrame(frame)
    const last = job
    job = null
    fx.set(null)
    sel('#dcProgress').hidden = true
    delete root.dataset.activity
    orders.inert = false
    sel('#dcFleet').inert = false
    sound('select')
    change(id, condition(s, id) ? undefined : last.i)
    orders.focus({ preventScroll: true })
  }
  root.addEventListener(
    'change',
    (e) => {
      if (job) return
      if (e.target.id === 'dcChoose') {
        note = ''
        change(+e.target.value)
      }
      if (e.target.id === 'dcDest') {
        towDest = e.target.value
        paint()
      }
    },
    { signal: events.signal },
  )
  root.addEventListener(
    'click',
    (e) => {
      const key = e.target.closest('[data-dc]')?.dataset.dc
      if (!key) return
      const [op, arg] = key.split(':')
      if (op === 'skip') return complete()
      if (job) return
      if (op === 'pick') return choose(a.sections[+arg])
      if (op === 'ship') {
        note = ''
        return change(+arg)
      }
      if (op === 'ghosts') {
        clicked('ghosts').setAttribute('aria-pressed', fx.toggle())
        view.redraw()
      }
      if (op === 'split') {
        expanded = view.split()
        clicked('split').setAttribute('aria-pressed', expanded)
      }
      if (op === 'center') view.reset()
      if (op === 'all') {
        showAll = !showAll
        if (!showAll && q.hp === q.max) choose(priorityPart(a))
        else list()
      }
      if (['tow', 'recover', 'drones', 'part', 'dock', 'reserve'].includes(op)) run(op, arg)
    },
    { signal: events.signal },
  )
  root.addEventListener(
    'keydown',
    (e) => {
      if (job || !['ArrowLeft', 'ArrowRight'].includes(e.key) || e.target.tagName === 'SELECT') return
      const options = [...sel('#dcParts').querySelectorAll('button')].map(
        (b) => +b.dataset.dc.split(':')[1],
      )
      if (options.length < 2) return
      const index =
        (options.indexOf(q.i) + (e.key === 'ArrowLeft' ? -1 : 1) + options.length) % options.length
      e.preventDefault()
      choose(a.sections[options[index]])
      clicked('pick:' + q.i)?.focus({ preventScroll: true })
    },
    { signal: events.signal },
  )
  orders.tabIndex = -1
  change(
    s.owned.includes(initial)
      ? initial
      : (stranded(s) ?? (condition(s) ? s.hull : wounded(s)[0]) ?? s.hull),
    focus,
  )
  return {
    dispose() {
      events.abort()
      cancelAnimationFrame(frame)
      view.dispose()
      delete root.dataset.activity
    },
  }
}
