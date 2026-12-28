import { icon } from '../icons.js'
import { sound } from '../sound.js'
import { scope } from './scope.js'
import { parts } from './yard.js'
import { released } from './grid.js'
import { systems, tactics, patches, casualties } from './damage.js'
import { pad } from '../fleet.js'
import { partPercent as percent } from './integrity.js'
const btn = (action, label, svg, extra = '') =>
  `<button type="button" data-fc="${action}" ${extra}>${svg ? icon(svg, 17) : ''}${label}</button>`
const icons = ['ship', 'crosshair', 'engine', 'recon', 'drone', 'system']
const names = {
  gun: 'Weapon',
  engine: 'Engine',
  power: 'Power',
  bay: 'Drone bay',
  extra: 'Utility',
  structure: 'Structure',
}
const advice = {
  gun: 'Loss stops fire from this mount.',
  engine: 'Losing every aft drive leaves only maneuvering jets.',
  power: 'Low power slows firing, recharge and cooling.',
  bay: 'Losing all bays prevents new drone launches.',
  extra: 'Losing this part removes its bonus.',
  structure: 'A severed link releases every branch with no other route to the command core.',
}
export function fireControl(root, g, resume, pending, leave, track, watching) {
  const modal = document.createElement('dialog')
  modal.id = 'fireControl'
  modal.setAttribute('aria-labelledby', 'fcTitle')
  modal.innerHTML = `<div class="fcShell">
    <header class="fcHead">
      <div class="fcIdentity"><div class="eyebrow bars">${g.test ? 'Simulation' : 'Tactical pause'}</div><h2 id="fcTitle">Fire control</h2></div>
      <nav>${btn('enemy', 'Target', 'crosshair')}${btn('ship', 'Flagship', 'ship')}${g.wing ? btn('wing', 'Escort', 'drone') : ''}</nav>
      ${btn('close', '', 'close', 'aria-label="Close" title="Close [Esc]"')}
    </header>
    <div class="fcBody">
      <section class="fcInspect">
        <div class="fcTools">
          <div class="fcTarget"></div>
          <div>${btn('explode', 'Separate', 'expand')}${btn('home', '', 'locate', 'aria-label="Reset view" title="Reset view"')}</div>
        </div>
        <div class="fcStage"></div>
        <div class="fcHow"><span>Drag to rotate · Select a section</span>${btn('watch', 'Track target', 'target', `aria-pressed="${!!watching}" title="Track the target in battle [J]"`)}</div>
        <div class="fcRead" aria-live="polite"></div>
      </section>
      <section class="fcBank">
        <div class="fcListTitle"></div>
        <div class="fcList"></div>
      </section>
    </div>
    <footer><div class="fcFooter"></div>${btn('go', resume ? 'Resume battle' : 'Return to orders', 'play', 'class="primary"')}</footer>
    </div>`
  root.append(modal)
  modal.showModal()
  const el = (s) => modal.querySelector(s)
  const control = (s) => el('[data-fc="' + s + '"]')
  const view = scope(el('.fcStage'), choose)
  control('explode').hidden = !view.isGL
  let a, q
  function side(ship) {
    a = ship
    q = a.human
      ? g.priority?.ship === a
        ? g.priority.q
        : patches(a).sort((p, b) => percent(p) - percent(b))[0] || a.sections[0]
      : a.sections[a.disabled[g.part] ? 0 : g.part]
    if (!a.human) g.part = q.i
    modal.classList.toggle('friendly', !!a.human)
    el('#fcTitle').textContent = a.human ? 'Damage control' : 'Fire control'
    for (const key of ['enemy', 'ship', 'wing'])
      control(key)?.setAttribute('aria-pressed', key === 'enemy' ? !a.human : g[key] === a)
    el('.fcTarget').innerHTML = a.human
      ? `<strong>${a.name}</strong>`
      : btn('prev', '', 'left', 'aria-label="Previous enemy"') +
        `<strong>${a.name} <i>${pad(a.id)}</i></strong>` +
        btn('next', '', 'right', 'aria-label="Next enemy" title="Next target [T]"')
    el('.fcListTitle').innerHTML =
      `<span>${a.human ? 'Installed modules' : 'Target systems'}</span><span>Integrity</span>`
    el('.fcList').innerHTML = a.sections
      .map((p) => {
        const offline = p.lost || !a.hp
        const status = offline ? (p.hp && !a.human ? 'Detached' : 'Lost') : percent(p) + '%'
        const text = a.human
          ? p.cell
            ? [p.cell.x, p.cell.y, p.cell.z].join(' / ')
            : names[p.slot]
          : p.loot
            ? parts[p.loot].name + (p.hp === p.max ? ' · Intact' : p.hp ? ' · Damaged' : ' · Ruined')
            : ['Command section', '', '', 'Guidance array', '', 'Drive + bay link'][p.i]
        return `<button type="button" data-fc="pick:${p.i}" class="fcItem${offline ? ' lost' : p.hp < p.max ? ' hurt' : ''}" style="--hp:${offline ? 0 : percent(p)}%" ${offline ? 'disabled' : ''}>
        <i>${a.human ? pad(p.i + 1) : icon(icons[p.i], 20)}</i>
        <span><strong>${p.label}</strong><small class="${p.loot && p.hp === p.max ? 'intact' : ''}">${text}</small></span><b>${status}</b><em></em>
      </button>`
      })
      .join('')
    el('.fcList').scrollTop = 0
    view.show(a, q.i)
    paint()
  }
  function paint() {
    const focus = control('pick:' + q.i)
    for (const item of el('.fcList').children) item.setAttribute('aria-pressed', item === focus)
    if (a.human) focus.scrollIntoView({ block: 'nearest' })
    const percentHP = (p) => Math.ceil(p.hp) + ' / ' + p.max
    const loss = a.hp ? released(a.sections, q.i).length : 0
    const note = !a.human
      ? tactics[q.i]
      : !a.hp
        ? g.test
          ? 'Disabled in this trial.'
          : 'Derelict. Request a tow or recover the design at a shipyard.'
        : q.i
          ? loss
            ? 'A breach here releases ' + loss + ' other ' + (loss === 1 ? 'module.' : 'modules.')
            : advice[q.slot]
          : 'A breach here destroys the ship. Add armor or build multiple support paths.'
    const safe = a.sections.filter((p) => p.loot && p.hp === p.max)
    const canPatch = a.human && q.hp > 0 && q.hp < q.max && !q.lost && a.hp
    const repairText = g.priority?.q === q ? 'Priority set' : 'Repair first'
    el('.fcRead').innerHTML =
      `<div><strong>${icon(a.human ? 'repair' : 'crosshair', 18)} ${q.label}</strong><span>${percentHP(q)}</span>${canPatch ? btn('repair', repairText, 'repair') : ''}</div><p>${note}</p>`
    el('.fcFooter').innerHTML = a.human
      ? `<strong>${patches(a).length} damaged · ${a.hp ? casualties(a).length : a.sections.length} lost · ${Math.round(100 * a.bus)}% power</strong>
      <span>${!a.hp ? (g.test ? 'Trial only' : 'Shipyard recovery needed') : g.ship.disabled[4] ? 'Drone bays down · No new repairs' : pending.has(2) ? 'Repair drones queued' : g.drones.some((p) => p.kind === 2) ? 'Repair drones in flight' : g.cds[2] ? 'Repair ready in ' + Math.ceil(g.cds[2] / g.ship.bus) + 's' : 'Repair drones ready · [3]'}</span>`
      : `<strong>${icon('salvage', 16)} ${safe.length} intact · ${safe.filter((p) => p.lost).length} detached</strong><span>${g.test ? 'Trial only · No cargo or repair bill' : 'Recover intact parts from the wreck after victory.'}</span>`
  }
  function choose(part) {
    if (!a.hp || part.lost) return
    q = part
    if (!a.human) g.part = q.i
    view.select(q.i)
    paint()
    sound('select')
  }
  function cycle(dir) {
    const enemies = g.alive
    g.lock(enemies[(enemies.indexOf(g.target) + enemies.length + dir) % enemies.length])
    side(g.target)
  }
  function close() {
    view.dispose()
    modal.close()
    modal.remove()
    leave()
  }
  function act(k) {
    const [op, i] = k.split(':')
    if (op === 'pick') return choose(a.sections[+i])
    if (op === 'enemy') side(g.target)
    if (op === 'ship' || op === 'wing') side(g[op])
    if (op === 'prev' || op === 'next') cycle(op === 'next' ? 1 : -1)
    if (op === 'explode') control(op).setAttribute('aria-pressed', view.split())
    if (op === 'watch') control(op).setAttribute('aria-pressed', !!track())
    if (op === 'home') view.reset()
    if (op === 'repair') {
      g.priority = g.priority?.q === q ? null : { ship: a, q }
      if (g.priority && !g.offline(2) && !g.cds[2]) pending.add(2)
      paint()
    }
    if (op === 'go' || op === 'close') return close()
    sound('click')
  }
  modal.onclick = (e) => {
    const key = e.target.closest('[data-fc]')?.dataset.fc
    if (key) act(key)
    else if (e.target === modal) close()
  }
  modal.oncancel = (e) => {
    e.preventDefault()
    close()
  }
  modal.onkeydown = (e) => {
    e.stopPropagation()
    if (e.repeat) return
    if (e.code === 'KeyI' || e.code === 'Space') {
      e.preventDefault()
      close()
    } else if (e.code === 'KeyJ') act('watch')
    else if (e.code === 'KeyT') {
      e.preventDefault()
      cycle(1)
    } else if (e.code === 'KeyC' && !a.human) {
      g.subsystem()
      choose(a.sections[g.part])
    } else if (/^[1-6]$/.test(e.key) && !a.human) choose(a.sections[+e.key - 1])
  }
  side(g.target)
  control('go').focus({ preventScroll: true })
  return { close }
}
