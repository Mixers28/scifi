import { icon, insignia } from '../icons.js'
import { sound } from '../sound.js'
import { byId } from './atlas.js'
import { date } from './campaign.js'
import { shipName } from './yard.js'
import { airStatus, grounded, needsWork, tail } from './airCondition.js'
import { pilotDrill, drillActive, drillName, workshopActive } from './workshop.js'
import { crew, seatList, grade, ranks, thresholds, callsign, pilotName, rateBonus } from './pilots.js'
import { rescueFeed } from './rescueFeed.js'

const two = (n) => String(n).padStart(2, '0')
const lastId = (list, here) =>
  list.find((p) => p.at === here)?.id ??
  list.find((p) => p.at)?.id ??
  list.find((p) => p.last >= 0)?.id ??
  (pilotDrill && list[2] ? 2 : 0)
const portrait = (id) =>
  `<span class="prFace" style="--column:${((id % 4) * 100) / 3}%;--row:${(Math.floor((id % 16) / 4) * 100) / 3}%" aria-hidden="true"></span>`
const state = (p) => (p.at ? 'adrift' : p.post < 0 ? 'reserve' : 'assigned')
const command = (cmd, symbol, label, primary = false) =>
  `<button aria-label="${label}" data-pr="${cmd}" ${primary ? 'class="primary"' : ''}>${icon(symbol, 18)}<span>${label}</span></button>`
const chevrons = (rank) => `<span class="prStripes" aria-hidden="true">${'<i></i>'.repeat(rank + 1)}</span>`
export function pilotHTML(s) {
  return `<header class="prHeader">
  <div>${insignia}<div><small>${drillActive ? drillName() : workshopActive ? 'Workshop' : 'Flight operations'}</small><h2 id="modalHeading">Pilots</h2></div></div>
  <div class="prTools">
   ${pilotDrill ? '<button data-cmd="exitDrill" aria-label="Exit drill">' + icon('left', 16) + '<span>Exit drill</span></button>' : ''}
   ${command('hangar', 'strike', 'Air wing')}
   <button data-cmd="close" aria-label="Close pilots">${icon('close', 19)}</button>
  </div>
 </header>
 <div class="prShell">
   <aside>
     <div class="prIndex"><label for="prChoose">Roster</label><span id="prCount"></span></div>
     <select id="prChoose" aria-label="Find a pilot"></select>
     <div id="prRoster" role="group" aria-label="Select pilot"></div>
     ${pilotDrill ? '<div class="prAcademy"><button data-cmd="pilotBrief">' + icon('battle', 17) + 'Rescue under fire</button></div>' : ''}
   </aside>
   <div id="prRecord"></div>
 </div>
 <footer class="prFooter">
 <span id="prStatus" role="status"></span>
 <div><span id="awSync" hidden></span><span id="prTime">${byId[s.here].name} · ${date(s.day)}</span></div>
 </footer>`
}

function record(p) {
  const rank = grade(p.xp),
    next = thresholds[rank + 1],
    bonus = rateBonus(p)
  const progress = next ? (p.xp - thresholds[rank]) / (next - thresholds[rank]) : 1
  return `<div class="prDossier">
    <div class="prPhoto">${portrait(p.id)}<span>OV · ${String(p.id + 1).padStart(3, '0')}</span></div>
    <div class="prIdentity">
      <div class="prRank">${chevrons(rank)}${ranks[rank]}</div>
      <h3>${callsign(p.id)}</h3>
      <div class="prFullname">${pilotName(p.id)}</div>
      <div class="prStep"><b>${p.xp} XP</b><span>${next ? next + ' · ' + ranks[rank + 1] : 'Highest rank'}</span></div>
      <div class="prXP"><i style="width:${progress * 100}%"></i></div>
    </div>
 </div>
 <div class="prStats">${[
   ['Battles', p.missions],
   ['Launches', p.sorties],
   ['Rescues', p.rescues],
   ['Fire rate', '+' + bonus + '%'],
 ]
   .map(([key, val]) => `<div><b>${val}</b><small>${key}</small></div>`)
   .join('')}</div>`
}

export function pilotRoom(panel, s, seed, events) {
  const q = (id) => panel.querySelector('#' + id)
  const shell = panel.querySelector('.prShell')
  shell.style.setProperty('--crew', `url('${assets.crew}')`)
  const roster = q('prRoster'),
    detail = q('prRecord'),
    find = q('prChoose')
  const controller = new AbortController()
  const list = () => crew(s)
  let selected = seed?.id ?? lastId(list(), s.here),
    target = seed?.post,
    feed,
    finish
  let seats, pilots, p
  const seat = (post) => seats.find((d) => d.post === post)
  const full = (d) => tail(d) + ' · ' + shipName(s, d.ship)
  const setStatus = (m) => {
    q('prStatus').textContent = m
  }
  function search() {
    const where = byId[p.at].name,
      local = p.at === s.here,
      d = seat(p.last)
    const n = pilots.filter((other) => other.at === p.at).length
    const action = local
      ? command('send', 'drone', 'Send rescue drones', true)
      : command('plot', 'locate', 'Locate ' + where, true)
    return `<section class="prSignal">
       <div class="prFeed" role="img" aria-label="Escape capsule in ${where} orbit">
         <div class="prFeedModel"></div><span>${icon('beacon', 15)} SAR · ${two(p.id + 1)}</span>
         <output>Beacon active</output>
       </div>
       <div class="prOrder">
         <strong>${where} orbit</strong>
         <p>${d ? 'Ejected from ' + tail(d) + '. ' : 'Capsule located. '}${local ? 'Recover ' + (n > 1 ? 'all ' + n + ' pilots' : callsign(p.id)) + ' in one day.' : 'Travel here to send rescue drones.'}</p>
         ${action}
       </div>
    </section>`
  }
  function assignment() {
    const current = seat(p.post),
      prior = seat(p.last)
    const preferred = seat(target) || current || prior || seats.find((d) => !grounded(d)) || seats[0]
    target = preferred?.post
    return `<section class="prAssignment">
     <div class="prAssignHead">
       <span>${icon(current ? 'strike' : 'pilot', 20)}${current ? 'Assigned' : 'In reserve'}</span>
       <b>${current ? full(current) : prior && !prior.hp ? tail(prior) + ' lost' : 'Available for assignment'}</b>
     </div>
     ${
       seats.length
         ? `<label class="prSelect">
       <span>Craft</span>
       <select id="prSeats" aria-label="Choose a craft">${seats.map((d) => `<option value="${d.post}" ${d.post === target ? 'selected' : ''}>${full(d)}${!d.hp ? ' · Lost' : grounded(d) ? ' · Grounded' : ''}</option>`).join('')}</select>
       ${icon('down', 17)}
     </label>
     <div id="prJob"></div>`
         : `<p>Assign a design in Air wing to create a cockpit.</p>${command('hangar', 'strike', 'Open air wing', true)}`
     }
   </section>`
  }
  function proposal() {
    const d = seat(target)
    if (!d || p.at) return
    const other = pilots.find((o) => o.post === target)
    const same = p.post === target
    const swap = other && p.post >= 0
    let note, button
    if (!d.hp) {
      note = 'Rebuild this fighter in Wing service, then assign ' + callsign(p.id) + '.'
      button = command('build', 'repair', 'Rebuild ' + tail(d), true)
    } else if (same) {
      note = grounded(d)
        ? 'Grounded. Repair this fighter to launch it.'
        : seats.length > 1
          ? 'Choose another craft to change assignments.'
          : 'Assign more craft in Air wing to switch pilots.'
      button = needsWork(d)
        ? command('build', 'repair', 'Wing service')
        : command('hangar', 'strike', 'Air wing')
    } else {
      const to = swap ? tail(seat(p.post)) : 'reserve'
      note =
        (other ? callsign(other.id) + ' moves to ' + to + '.' : 'Empty cockpit.') +
        (grounded(d) ? ' Grounded until repaired.' : '')
      button = command('assign', 'pilot', swap ? 'Swap pilots' : 'Assign ' + callsign(p.id), true)
    }
    q('prJob').innerHTML =
      `<div><b>${airStatus(d)}${d.hp ? ' · ' + d.hp + ' / ' + d.max + ' HP' : ''}</b><p>${note}</p></div>${button}`
  }
  function draw(message) {
    feed?.dispose()
    feed = null
    finish = null
    pilots = list()
    seats = seatList(s)
    p = pilots[selected] || pilots[0]
    const count = pilots.filter((o) => o.at).length
    q('prCount').textContent = two(pilots.length)
    q('prTime').textContent = byId[s.here].name + ' · ' + date(s.day)
    q('prStatus').className = count ? 'prWaiting' : ''
    setStatus(
      message ||
        (count
          ? count +
            ' active beacon' +
            (count === 1 ? '' : 's') +
            ' · ' +
            (pilotDrill
              ? 'Recover the pilot, rebuild and reassign.'
              : 'Send drones here or press B in battle.')
          : pilotDrill
            ? pilots[2]?.post >= 0
              ? 'Echo is back on duty.'
              : 'Rescue drill · Rebuild and reassign Echo.'
            : 'Real combat earns XP. Each promotion adds 3% fire rate.'),
    )
    shell.classList.toggle('prNone', !p)
    if (!p) {
      detail.innerHTML = `<section class="prEmpty">${insignia}<h3>No pilots on duty</h3><p>Assign a fighter, interceptor or gunship in Air wing. A new ensign will take the cockpit. Standard drones fly without a pilot.</p>${command('hangar', 'strike', 'Design a fighter', true)}${!drillActive && !workshopActive ? '<button data-cmd="startPilotDrill">' + icon('beacon', 18) + 'Try the rescue drill</button>' : ''}</section>`
      return
    }
    selected = p.id
    const label = (o) => (o.at ? 'SOS · ' + byId[o.at].name : o.post < 0 ? 'Reserve' : tail(seat(o.post)))
    find.innerHTML = pilots
      .map((o) => `<option value="${o.id}">${callsign(o.id)} · ${pilotName(o.id)} · ${label(o)}</option>`)
      .join('')
    find.value = String(selected)
    roster.innerHTML = pilots
      .map(
        (
          o,
        ) => `<button type="button" class="prRow" data-pr="pick:${o.id}" data-state="${state(o)}" aria-pressed="${o === p}">
      ${portrait(o.id)}
      <span class="prInfo"><b>${callsign(o.id)}</b><small>${ranks[grade(o.xp)]}</small><span>${o.at ? icon('beacon', 14) : ''}${label(o)}</span></span>
      ${chevrons(grade(o.xp))}
    </button>`,
      )
      .join('')
    detail.innerHTML =
      record(p) +
      (p.at ? search() : assignment()) +
      `<details class="prGuide"><summary>How pilots advance</summary><p>Launch and fire or take damage in a battle for 10 XP. Earn 2 XP per shot up to 10, plus 5 for docking safely. Trials are training only. Each promotion adds 3% to weapon fire rate, up to 12%.</p><div>${ranks.map((title, i) => `<span>${title} · ${thresholds[i]} XP</span>`).join('')}</div></details>`
    if (p.at) feed = rescueFeed(panel.querySelector('.prFeed'), p.at)
    else proposal()
    detail.scrollTop = 0
    const active = roster.children[selected]
    if (active) {
      // Only scroll the roster, never the surrounding game.
      const bounds = roster.getBoundingClientRect(),
        r = active.getBoundingClientRect()
      if (r.left < bounds.left || r.right > bounds.right) roster.scrollLeft += r.left - bounds.left
      if (r.top < bounds.top || r.bottom > bounds.bottom) roster.scrollTop += r.top - bounds.top
    }
  }
  function choose(id) {
    if (id === selected) return
    selected = id
    target = undefined
    draw()
  }
  function send() {
    if (finish || !feed) return
    const r = events.apply('rescuePilots')
    if (!r) return
    sound('launch')
    const names = r.pilots.length === 1 ? callsign(p.id) : r.pilots.length + ' pilots'
    const msg =
      names +
      ' recovered · ' +
      (r.pilots.length === 1 ? p.xp + ' XP retained.' : 'All pilots keep their XP.')
    setStatus('Recovery saved · ' + byId[s.here].name + ' orbit · 1 day')
    const order = panel.querySelector('.prOrder')
    order.innerHTML = `<strong>Drone inbound</strong><p>Retrieving ${names} from ${byId[s.here].name} orbit.</p>${command('skip', 'right', 'Skip replay')}`
    const view = panel.querySelector('.prFeed')
    view.classList.add('prLive')
    order.querySelector('button').focus({ preventScroll: true })
    finish = () => {
      draw(msg)
      panel.querySelector('#prJob button')?.focus({ preventScroll: true })
    }
    feed.play(finish)
  }
  const on = (el, key, fn) => el.addEventListener(key, fn, { signal: controller.signal })
  on(panel, 'change', (e) => {
    if (e.target === find) choose(+find.value)
    if (e.target.id === 'prSeats') {
      target = +e.target.value
      proposal()
    }
  })
  on(panel, 'click', (e) => {
    const button = e.target.closest('[data-pr]')
    if (!button || button.disabled) return
    const [op, n] = button.dataset.pr.split(':')
    sound('click')
    if (op === 'pick') {
      choose(+n)
      roster.children[selected]?.focus({ preventScroll: true })
    }
    if (op === 'send') send()
    if (op === 'skip') finish?.()
    if (op === 'plot') events.plot(p.at)
    if (op === 'hangar') events.hangar(selected)
    if (op === 'build') events.service(p.id, seat(target))
    if (op === 'assign') {
      const r = events.apply('assignPilot', { id: p.id, post: target })
      if (!r) return
      sound('refit')
      draw(callsign(r.id) + ' assigned to ' + r.tail + ' · ' + shipName(s, r.ship) + '.')
      q('prSeats')?.focus({ preventScroll: true })
    }
  })
  draw()
  return {
    dispose() {
      controller.abort()
      feed?.dispose()
    },
  }
}
