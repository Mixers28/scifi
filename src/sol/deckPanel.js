import { deckView } from './deckView.js'
import {
  faces,
  encode,
  flightPort,
  systems,
  positionId,
  portHost,
  isFighterDeck,
  atCell,
  mirrorCell,
  bayCapacity,
} from './grid.js'
import { parts, locked } from './yard.js'
import { sound } from '../sound.js'
import { icon } from '../icons.js'

export const eligible = (c) => portHost(c.k) || !!flightPort(c)
const first = (c) => (c.port?.d === 4 ? 0 : c.port ? 1 : flightPort(c) ? 2 : 3)
const roleNames = {
  mixed: 'Multirole drones',
  strike: 'Strike fighters',
  drill: 'Mining drones',
  hospital: 'Repair drones',
  hive: 'Swarm fighters',
}
export const deckMarkup = () => `<div class="fdPanel">
  <div class="fdLeft">
    <div id="fdStage">
      <span id="fdBearing"></span><small>Drag to orbit</small>
    </div>
    <div class="fdTest"><button type="button" id="fdPlay">${icon('go', 17)}<span>Test launch</span></button><div><strong id="fdCraft"></strong><span id="fdStatus" role="status"></span></div></div>
  </div>
  <div class="fdRight">
    <label>Hull section<select id="fdHost"></select></label>
    <label>Flight group<select id="fdRole"></select></label>
    <div class="fdCaption">Exit face</div>
    <div class="fdFaces">${faces.map((face, d) => `<button type="button" data-face="${d}">${face}</button>`).join('')}</div>
    <label id="fdPair"><input type="checkbox" id="fdMirror">Fit both sides</label>
    <div id="fdDetail"></div>
  </div>
</div><div class="fdInfo"><span id="fdCost" role="status"></span><button type="button" id="fdRemove">${icon('trash', 15)}Remove port</button></div>`

export function manageDeck(q, btn, draft, events) {
  const choices = draft.cells.filter(eligible).sort((a, b) => first(a) - first(b))
  const hostList = q('fdHost'),
    role = q('fdRole'),
    mirror = q('fdMirror'),
    note = q('fdCost')
  const directions = [...q('snapDialog').querySelectorAll('[data-face]')]
  const remove = q('fdRemove'),
    play = q('fdPlay'),
    confirm = btn('confirm')
  const reduced = matchMedia('(prefers-reduced-motion:reduce)')
  const view = deckView(q, (playing, out, count, over) => {
    play.querySelector('span').textContent = over
      ? 'Replay'
      : reduced.matches
        ? 'Step launch'
        : playing
          ? 'Pause'
          : out
            ? 'Resume'
            : 'Test launch'
    q('fdStatus').textContent = over
      ? 'All craft clear'
      : out
        ? out + ' / ' + count + ' clear'
        : playing
          ? 'Launch in progress'
          : 'Ready on the rail'
  })
  const host = () => draft.lookup.get(+hostList.value)
  let face, change
  for (const c of choices) {
    const bay = flightPort(c)
    const place = bay ? faces[bay.d % 6] + ' · ' + roleNames[bay.k] : events.name(c.k)
    hostList.add(new Option(place + '  (' + [c.x, c.y, c.z].join(', ') + ')', positionId(c)))
  }
  if (eligible(draft.selection)) hostList.value = String(draft.active)
  for (const k of systems.bay) role.add(new Option(roleNames[k] + ' · ' + parts[k].draw + ' power', k))

  function proposal(d, kind = role.value) {
    return draft.try('port', { at: +hostList.value, kind, d, mirror: mirror.checked })
  }
  function refresh(reselect = false) {
    const c = host(),
      current = flightPort(c),
      k = role.value
    const options = directions.map((button, i) => {
      const change = proposal(i)
      button.disabled = !!change.error
      button.title = change.error || 'Launch toward ' + faces[i].toLowerCase()
      return change
    })
    if (reselect || !options[face] || options[face].error)
      face = [current?.d % 6, c.z < 0 ? 5 : 4, 4, 5, 2, 3, 0, 1].find(
        (d) => options[d] && !options[d].error,
      )
    change = options[face]
    for (const [i, button] of directions.entries()) button.setAttribute('aria-pressed', i === face)
    const invalid = !change || !!change.error
    const same = change && draft.fit.grid === encode(change.cells)
    confirm.disabled = invalid || same
    confirm.querySelector('span').textContent = same ? 'Fitted' : current ? 'Update port' : 'Fit port'
    remove.hidden = !current
    remove.disabled = !!proposal(0, null).error
    q('fdDetail').textContent = parts[k].text
    const count = bayCapacity(k)
    q('fdCraft').textContent = count + ' ' + roleNames[k].toLowerCase()
    q('fdBearing').textContent = invalid
      ? 'No clear lane'
      : faces[face] + ' · ' + (isFighterDeck(k) ? 'Fighter rail' : 'Drone rail')
    play.disabled = invalid
    note.classList.toggle('sfWarn', invalid)
    if (invalid) {
      note.textContent = 'No clear exit. Move a neighboring part or choose another section.'
      view.load(
        { ...c, k: portHost(c.k) ? c.k : 'hull', port: { k, d: current ? current.d % 6 : 4 } },
        draft.model,
        draft.cells,
      )
      return
    }
    const next = atCell(change.cells, positionId(c))
    view.load(next, draft.model, change.cells)
    const { alloy, cores, power } = draft.preview(change)
    const cost = [
      alloy && (alloy > 0 ? '+' : '') + alloy + ' alloy',
      cores && (cores > 0 ? '+' : '') + cores + ' cores',
      power && (power > 0 ? '+' : '') + power + ' spare power',
    ].filter(Boolean)
    const lock = locked(draft.s, parts[k])
    note.textContent = [
      same ? 'Port fitted' : mirror.checked ? 'Two ports' : 'One port',
      'No extra sections',
      ...cost,
      lock && lock + ' to build',
    ]
      .filter(Boolean)
      .join(' · ')
  }
  function choose(initial = false) {
    const c = host(),
      bay = flightPort(c)
    const pair = c.z && draft.lookup.get(positionId(mirrorCell(c)))
    q('fdPair').hidden = !pair || pair.k !== c.k
    mirror.checked = draft.mirror && !q('fdPair').hidden
    role.value = initial && draft.kind === 'bay' ? draft.tool : bay?.k || 'mixed'
    refresh(true)
  }
  play.onclick = () => {
    view.toggle()
    if (play.textContent.trim() === 'Pause') sound('launch', 1)
  }
  hostList.onchange = () => choose()
  role.onchange = () => refresh()
  mirror.onchange = () => refresh()
  for (const [i, button] of directions.entries())
    button.onclick = () => {
      face = i
      refresh()
    }
  remove.onclick = () => events.remove(proposal(0, null))
  choose(true)
  return { apply: () => change, dispose: view.dispose }
}
