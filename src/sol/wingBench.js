import { icon } from '../icons.js'
import { sound } from '../sound.js'
import { byId } from './atlas.js'
import { airframes, fittings, weapons } from './airframe.js'
import { assigned, airStatus, grounded, needsWork, tail, craftPercent } from './airCondition.js'
import { wingOrder, wingBill, wingLog, deckOffline } from './wingService.js'
import { crew, post, callsign } from './pilots.js'
import { shipName } from './yard.js'
import { port } from './recovery.js'
import { vessel } from './damage.js'
import { date } from './campaign.js'

export const benchHTML = `<div id="wbList" role="group" aria-label="Flight roster"></div>
  <section id="wbOrder">
    <div class="awHeading"><h3>Work order</h3><small id="wbDate"></small><small id="wbStockMini"></small></div>
    <div id="wbWhere" role="group" aria-label="Work site">
      <button data-air="site:carrier">${icon('ship', 18)} Carrier</button>
      <button data-air="site:yard">${icon('yard', 18)} Shipyard</button>
    </div>
    <p id="wbLocation"></p>
    <div id="wbStock"></div>
    <button id="wbKit" data-air="kits" aria-pressed="false"><span>${icon('check', 15)}</span>
      <span>Use salvaged hull kits<small>Save 2 alloy per replacement</small></span>
      <b></b>
    </button>
  </section>
  <section id="wbClear" hidden><div></div><b></b><p></p></section>`

const meter = (d) => `<span class="wbMeter"><i style="width:${craftPercent(d)}%"></i></span>`
const indicator = (d) => airStatus(d).toLowerCase()
const description = (d) =>
  d.hp
    ? grounded(d)
      ? 'Grounded at 35% hull or less.'
      : needsWork(d)
        ? 'Cleared to fly with reduced hull.'
        : 'Full hull.'
    : 'Empty berth. Rebuild the original design.'
const card = (
  d,
  selected,
  craftIcon,
) => `<button type="button" class="wbCraft" data-air="inspect:${d.index}"
  aria-pressed="${d.index === selected}" data-state="${indicator(d)}" style="--paint:${d.spec.color}"
  aria-label="${tail(d)}, ${airStatus(d)}, ${d.hp} of ${d.max} hull">
  ${craftIcon(d.spec.frame)}
  <span class="wbCall"><b><span>${d.name}</span> ${String(d.number).padStart(2, '0')}</b>${meter(d)}</span>
  <span class="wbState">${airStatus(d)}<small>${d.hp} / ${d.max} HP</small></span>
</button>`

export function wingBench(s, { panel, q, view, apply, ask, notice, craftIcon, pilot }) {
  let id, index, where, kits
  const slots = q('wbList')
  const hero = panel.querySelector('.awStage')
  const site = byId[s.here].name
  const args = (single) => ({ id, where, kits, index: single ? index : 'all' })
  const selected = () => assigned(s, id)[index]
  const quote = (single) => wingOrder(s, args(single))

  function preview(d) {
    const roster = crew(s)
    const seat = post(id, d.index)
    const pilotName = roster.find((p) => p.post === seat) ?? roster.find((p) => p.last === seat)
    const pilotLabel = pilotName ? ' · ' + callsign(pilotName.id) + (pilotName.at ? ' SOS' : '') : ''
    hero.dataset.state = indicator(d)
    view.fit(d.kit, d.hp / d.max)
    q('awClass').textContent =
      airframes[d.spec.frame].name +
      (d.hp ? '   /   ' + d.spec.size.toFixed(1) + ' m' : '   /   Blueprint') +
      pilotLabel
    q('wbSerial').textContent = tail(d)
    q('awStats').innerHTML =
      `<div class="wbHull" data-state="${indicator(d)}"><span>${icon('shield', 15)}Hull integrity</span><b>${d.hp} / ${d.max}</b>${meter(d)}</div>
    <div><span>${icon('crosshair', 15)}Weapon</span><b>${weapons[d.spec.gun].name}</b></div>
    <div><span>${icon('tech', 15)}Equipment</span><b>${fittings[d.spec.aux]}</b></div>
    <div class="wbReadiness" data-state="${indicator(d)}"><span>${icon('strike', 15)}Status</span><b>${airStatus(d)}</b></div>`
    q('awViewport').setAttribute(
      'aria-label',
      tail(d) + '. ' + description(d) + ' Drag or use arrow keys to orbit.',
    )
  }

  function cost(el, job, label, available) {
    el.disabled = !available || !!job.error
    const bill = available ? wingBill(job) : ''
    el.innerHTML = `<span>${label}</span>${bill ? '<small>' + bill + '</small>' : ''}`
    el.setAttribute('aria-label', label + (bill ? ' · ' + bill : ''))
    el.title = job.error || label
  }
  function rates() {
    const d = selected()
    const all = quote(false)
    const one = quote(true)
    const count = (all.lost || 0) + (all.damaged || 0)
    const waiting = !!d && needsWork(d)
    const yard = where === 'yard'
    const relevant = waiting ? one : all
    for (const button of q('wbWhere').children)
      button.setAttribute('aria-pressed', button.dataset.air === 'site:' + where)
    const location = q('wbLocation')
    const deck = vessel(s, id, false)
    const offline = deckOffline(deck)
    const hint = yard
      ? port(s)
        ? site + ' yard · Parallel repairs and faster builds.'
        : 'No open yard here. Use the carrier or travel to a shipyard.'
      : offline
        ? 'Flight deck offline. Repair it or use a shipyard.'
        : 'On board ' + shipName(s, id) + ' · Available away from port.'
    location.textContent = hint
    location.classList.toggle('awWarn', yard ? !port(s) : offline)
    q('wbDate').textContent = date(s.day)
    const frames = s.yard?.frames || 0
    q('wbStockMini').textContent = s.alloy + ' alloy · ' + frames + (frames === 1 ? ' kit' : ' kits')
    q('wbStock').innerHTML =
      `<span>${icon('alloy', 18)}<b>${s.alloy}</b> alloy</span><span>${icon('salvage', 19)}<b>${frames}</b> hull kit${frames === 1 ? '' : 's'}</span>`
    const kit = q('wbKit')
    kit.hidden = !all.lost || !frames
    kit.setAttribute('aria-pressed', kits)
    kit.querySelector('b').textContent = '×' + Math.min(frames, all.lost || 0)
    q('wbOrder').hidden = !count
    const clear = q('wbClear')
    clear.hidden = !!count || !d
    if (!clear.hidden) {
      clear.querySelector('div').innerHTML = icon(offline ? 'hazard' : 'check', 26)
      clear.querySelector('b').textContent = 'Full strength'
      clear.querySelector('p').textContent = offline
        ? 'All craft at full hull. Repair the carrier in Damage control to resume launches.'
        : 'All craft at full hull. Return to the map for your next mission, or open the designer to change the roster.'
    }
    q('wbAll').classList.toggle('primary', !waiting)
    q('wbOne').hidden = !waiting
    q('wbAll').hidden = !count || (waiting && count === 1)
    const back =
      pilot?.post != null && assigned(s, id).some((c) => c.hp && post(id, c.index) === pilot.post)
    q('wbDone').hidden = !!count && !back
    const button = q('wbDone')
    const label = back ? 'Pilots' : 'Done'
    button.querySelector('span').textContent = label
    button.setAttribute('aria-label', label)
    button.title = label
    cost(q('wbOne'), one, d?.hp ? 'Repair' : 'Rebuild', waiting)
    cost(q('wbAll'), all, 'Restore wing' + (count ? ' ×' + count : ''), !!count)
    if (!count)
      return notice(
        d
          ? offline
            ? 'All craft repaired. The carrier needs deck repairs.'
            : 'All craft at full hull.'
          : 'Assign a fighter in the designer to start a wing.',
        offline,
      )
    const error = relevant.error
    notice(
      error
        ? error + (relevant.alloy > s.alloy ? ' Recover a wreck or mine ore.' : '')
        : waiting
          ? tail(d) + ' · ' + (offline && !grounded(d) ? 'Flight deck offline.' : description(d))
          : 'Choose a damaged or lost craft to service it.',
      !!error,
    )
  }

  function render(prefer) {
    const list = assigned(s, id)
    const count = list.filter((d) => !grounded(d)).length
    index = list[prefer]?.index ?? list.find(needsWork)?.index ?? 0
    q('awCount').textContent = count + ' / ' + list.length + ' flightworthy'
    q('awCount').classList.toggle('awWarn', !!s.airDamage?.[id])
    const scroll = slots.scrollTop
    slots.innerHTML =
      list.map((d) => card(d, index, craftIcon)).join('') ||
      '<p class="awEmpty">No custom craft on this carrier. Its standard strike drones return automatically.</p>'
    slots.scrollTop = scroll
    if (list.length) {
      preview(list[index])
      const row = slots.children[index]
      const top = row.getBoundingClientRect().top - slots.getBoundingClientRect().top
      if (top < 0 || top + row.offsetHeight > slots.clientHeight) slots.scrollTop += top
    } else {
      hero.dataset.state = 'empty'
      q('wbSerial').textContent = 'No wing assigned'
      q('awClass').textContent = shipName(s, id)
      q('awStats').innerHTML = ''
    }
    rates()
  }

  function request(single) {
    const request = args(single)
    const job = wingOrder(s, request)
    if (job.error) return notice(job.error, true)
    const verb = single ? (job.lost ? 'Rebuild' : 'Repair') : 'Restore'
    const work = [job.damaged && 'repair ' + job.damaged, job.lost && 'rebuild ' + job.lost]
      .filter(Boolean)
      .join(' and ')
    const source = where === 'yard' ? site + ' shipyard' : 'Crew aboard ' + shipName(s, id)
    const materials = [
      job.alloy && job.alloy + ' alloy',
      job.frames && job.frames + ' hull kit' + (job.frames === 1 ? '' : 's'),
    ]
      .filter(Boolean)
      .join(' and ')
    const detail =
      source +
      ' will ' +
      (single ? verb.toLowerCase() + ' ' + job.name : work) +
      ' using ' +
      materials +
      '. Ready in ' +
      job.days +
      (job.days === 1 ? ' day' : ' days') +
      ' on ' +
      date(s.day + job.days) +
      '.'
    ask(verb + ' ' + job.name + '?', detail, verb, () => {
      const result = apply('serviceWing', request)
      if (!result) return render(index)
      sound('refit')
      const previous = hero.dataset.state
      kits = false
      render(index)
      if (previous === 'lost') view.rebuild()
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
        q('wbSweep').animate([{ transform: 'translateX(-100%)' }, { transform: 'translateX(1100%)' }], {
          duration: 1040,
        })
      notice(wingLog(result) + (result.extra ? ' · +' + result.extra + ' from outposts' : ''))
      const focus = q('wbDone').hidden ? slots.children[index] : q('wbDone')
      focus?.focus({ preventScroll: true })
    })
  }

  return {
    open(carrier, prefer) {
      id = carrier
      kits = false
      where = port(s) ? 'yard' : 'carrier'
      render(prefer)
    },
    handle(op, arg) {
      if (op === 'inspect') {
        index = Number(arg)
        for (const [i, row] of Array.from(slots.children).entries())
          row.setAttribute('aria-pressed', i === index)
        preview(selected())
        rates()
      } else if (op === 'site') {
        where = arg
        rates()
      } else if (op === 'kits') {
        kits = !kits
        rates()
      } else if (op === 'single' || op === 'restore') request(op === 'single')
    },
  }
}
