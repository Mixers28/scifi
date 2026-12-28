// A local preview, never a reader of either the campaign or the workshop save.
import { braced } from './brace.js'
import { showcase } from './ships.js'
import { techs } from './atlas.js'
import { forms, formOf, positionId, cell } from './grid.js'
import { impactView } from './impactView.js'
import { draftRoute, readHull, readDraftRoute } from './impact.js'

const el = (k) => document.getElementById(k)
const choices = Array.from(document.querySelectorAll('[data-preview]'))
const launch = el('editShip')
const ui = impactView(el, Object.keys(techs), (test) => {
  const rebuild = el('rebuildShip')
  rebuild.hidden = !test.changed
  if (test.changed) rebuild.href = launch.dataset.game + draftRoute(test.remaining)
  else rebuild.removeAttribute('href')
})
let design,
  change = 0
function selectShip(key, local) {
  ++change
  const alternate = key === 'calypso-ii'
  const pair = alternate || key === 'calypso'
  el('reinforce').hidden = !pair
  el('reinforce').setAttribute('aria-pressed', String(alternate))
  el('reinforce').textContent = alternate ? 'Remove brace' : 'Add brace'
  design = local || (alternate ? braced : showcase.find((f) => f.name.toLowerCase() === key) || showcase[1])
  for (const item of choices)
    item.setAttribute('aria-pressed', item.dataset.preview === (alternate ? 'calypso' : key))
  const origin = forms[formOf(design)]
  el('shipName').textContent = design.name
  launch.href = launch.dataset.game + (local ? draftRoute(design) : '#workshop/' + key)
  launch.textContent = local ? 'Edit blueprint ↗' : 'Edit ' + design.name + ' ↗'
  el('shipTier').textContent =
    origin.name + '  /  ' + (origin.need ? techs[origin.need].name : 'Starting technology')
  ui.load(design, pair ? positionId(cell('orb', 1)) : local ? 'critical' : null)
  if (alternate) ui.status('Two extra trusses · 4 alloy. Hit the same sphere to test the brace.')
}

el('reinforce').onclick = () => selectShip(design === braced ? 'calypso' : 'calypso-ii')
el('loadHull').onclick = () => el('localHull').click()
el('localHull').onchange = async (event) => {
  const file = event.target.files[0],
    request = ++change
  event.target.value = ''
  if (!file) return
  const fit = file.size <= 4096 ? readHull(await file.text().catch(() => '')) : null
  if (request !== change) return
  if (fit) {
    ui.resetCamera()
    selectShip('local', fit)
  } else ui.status('Choose an .ovhull file from Hull builder → Plans → Save file.')
  el('dock').scrollIntoView({ block: 'nearest' })
}
for (const item of choices)
  item.onclick = () => {
    ui.resetCamera()
    selectShip(item.dataset.preview)
  }
function openLink() {
  const key = location.hash.slice(1)
  if (key === 'magpie') {
    const starter = readDraftRoute(el('fitMagpie').hash)
    if (starter) {
      ui.resetCamera()
      selectShip(key, starter)
      launch.textContent = 'Edit Magpie ↗'
      el('dock').scrollIntoView({ block: 'center' })
    }
    return
  }
  if (choices.some((b) => b.dataset.preview === key) || key === 'calypso-ii') {
    selectShip(key)
    if (innerWidth < 880) el('dock').scrollIntoView({ block: 'center' })
  }
}
el('dock').classList.add('ready')
openLink()
if (!design) selectShip('breakwater')
window.addEventListener('hashchange', openLink)
for (const a of document.querySelectorAll('a[href="#calypso"],a[href="#magpie"]'))
  a.addEventListener('click', () => {
    if (location.hash === a.hash) openLink()
  })
