import { slotNames, cloudOrigin, gameOrigin, readProfiles, packProfiles } from './cloud.js'
import { byId } from './atlas.js'
import { icon } from '../icons.js'
import { cmd, launch, textSafe } from './dashboard.js'
import { readSave } from './campaign.js'
import { drillActive } from './workshop.js'
import { airSummary, assigned } from './airCondition.js'

const names = { campaign: 'Campaign', workshop: 'Practice workshop' }
const small = (action, label, ic) => cmd('sync:' + action, label, ic, 'smallButton')
const primary = (action, label) => launch('sync:' + action, label, 'cloud')
const buttons = (actions) => '<footer class="syncActions">' + actions + '</footer>'
function summary(raw) {
  const s = raw && readSave(raw)
  if (!s) return 'No checkpoint yet'
  const n = s.yard?.plans?.length || 0
  return (
    'Day ' +
    (s.day + 1) +
    ' · ' +
    byId[s.here].name +
    ' · ' +
    s.owned.length +
    ' ship' +
    (s.owned.length === 1 ? '' : 's') +
    ' · ' +
    n +
    ' plan' +
    (n === 1 ? '' : 's')
  )
}
function view(slot, raw, caption = '', source = '') {
  const s = raw && readSave(raw)
  const plans = s?.yard?.plans?.map((p) => textSafe(p.name)).join(' · ')
  const damaged = Object.keys(s?.damage || {}).length
  const waiting = s?.pilots?.filter((r) => r[6]).length
  const air = s?.airDamage && airSummary(s.owned.flatMap((id) => assigned(s, id)))
  return (
    '<section class="syncSlot"><header>' +
    icon(slot === 'campaign' ? 'system' : 'yard', 21) +
    '<b>' +
    names[slot] +
    source +
    '</b></header>' +
    '<p>' +
    summary(raw) +
    '</p>' +
    (plans ? '<p class="syncPlans">' + plans + '</p>' : '') +
    (air ? '<p class="syncPlans">Air wing · ' + air.damaged + ' damaged · ' + air.lost + ' lost</p>' : '') +
    (s?.pilots
      ? '<p class="syncPlans">' + s.pilots.length + ' pilots · ' + waiting + ' awaiting rescue</p>'
      : '') +
    (s && source
      ? '<p class="syncPlans">' +
        s.alloy +
        ' alloy · ' +
        s.cores +
        (s.cores === 1 ? ' core · ' : ' cores · ') +
        damaged +
        (damaged === 1 ? ' damaged ship' : ' damaged ships') +
        '</p>'
      : '') +
    (caption ? '<small>' + caption + '</small>' : '') +
    '</section>'
  )
}
function download(text) {
  const a = document.createElement('a')
  a.download = 'Orbital-Vanguard.ovfleet'
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}

export function cloudPanel({ cloud, read, show, isOpen, reload, notify, canResume }) {
  let incoming,
    notice = '',
    confirmChoice,
    pendingWindow,
    windowTimer,
    listener,
    choosingFile = false
  const local = () => Object.fromEntries(slotNames.map((k) => [k, read(k)]))
  function cards() {
    return slotNames
      .map((key) => {
        const row = cloud?.slots[key]
        if (!row) return view(key, read(key), 'This browser')
        const time = row.updated ? new Date(row.updated).toLocaleString() : ''
        const caption = row.conflict
          ? row.dirty
            ? 'Contains unsynced changes'
            : 'Older checkpoint'
          : row.volatile
            ? 'Keep this tab open until saving finishes'
            : row.error
              ? 'Waiting to reconnect'
              : row.dirty
                ? 'Saving changes…'
                : time
                  ? 'Synced · ' + textSafe(time)
                  : 'Ready for first save'
        const here = view(key, row.payload, caption, row.conflict ? ' · This device' : '')
        if (!row.conflict) return here
        return (
          '<div class="syncDiff">' +
          here +
          view(
            key,
            row.conflict.payload,
            'Saved · ' + textSafe(new Date(row.conflict.updated).toLocaleString()),
            ' · Cloud',
          ) +
          buttons(
            small('remote-' + key, 'Use cloud', 'import') +
              (row.payload ? small('local-' + key, 'Keep this device', 'export') : ''),
          ) +
          '</div>'
        )
      })
      .join('')
  }
  function draw() {
    let html
    if (confirmChoice) {
      const { slot, choice, revision } = confirmChoice
      const row = cloud.slots[slot]
      if (row.conflict?.revision !== revision) {
        confirmChoice = null
        notice = 'Save changed. Please review it again.'
        return draw()
      }
      const remote = choice === 'remote'
      html =
        '<p>' +
        (remote
          ? 'Replace this device’s checkpoint with the cloud version?'
          : 'Replace the newer cloud checkpoint with this device’s version?') +
        '</p>' +
        view(slot, remote ? row.conflict.payload : row.payload, 'Version to keep') +
        buttons(small('cancel', 'Cancel', 'left') + primary('confirm', 'Keep this version'))
    } else if (incoming) {
      html =
        '<p>Choose the saves to bring into your account. Selected slots will replace their current cloud versions. Your original local saves stay on this device.</p>' +
        Object.entries(incoming)
          .map(
            ([slot, value]) =>
              '<label class="syncImport"><input type="checkbox" name="bring" value="' +
              slot +
              '" ' +
              (read(slot) ? '' : 'checked') +
              '>' +
              view(slot, value, 'Current cloud · ' + summary(read(slot))) +
              '</label>',
          )
          .join('') +
        buttons(small('cancel', 'Cancel', 'left') + primary('apply', 'Use selected saves'))
    } else if (cloud) {
      const fail = cloud.error || slotNames.map((k) => cloud.slots[k].error).find(Boolean)
      html =
        '<p>Sign in with the same ChatGPT account on your other device. Campaign checkpoints and plans saved in the workshop sync separately.</p>' +
        cards() +
        '<p class="syncHint">Finish a battle before switching devices. In the shipyard, choose <strong>Save</strong> to sync a blueprint, including unfinished designs.</p>' +
        (fail ? '<p class="syncIssue">' + textSafe(fail) + '</p>' : '') +
        buttons(
          small('refresh', 'Check now', 'reset') +
            small('import', 'Import fleet', 'import') +
            small('backup', 'Back up both', 'export'),
        )
    } else {
      const hasSave = slotNames.some((k) => read(k))
      const transferable = location.origin === gameOrigin && hasSave
      html =
        '<p>Play on PC and phone with the same ChatGPT account. Cloud play opens the owner’s private game. This copy keeps saves in this browser.</p>' +
        cards() +
        buttons(
          (transferable ? primary('transfer', 'Bring saves to cloud') : '') +
            (transferable ? small('open', 'Open cloud game', 'cloud') : primary('open', 'Play with sync')) +
            (hasSave ? small('backup', 'Back up both', 'export') : ''),
        ) +
        '<p class="syncHint">' +
        (hasSave
          ? 'If the new tab can’t connect, choose <strong>Back up both</strong>. In the cloud game, open Menu → Cloud saves → Import fleet.'
          : 'On your other device, open the cloud game and sign in to resume.') +
        '</p>'
    }
    show(
      '<div class="syncPane">' + html + '<p role="status" id="syncNote">' + textSafe(notice) + '</p></div>',
    )
    const item = document.querySelector('[data-cmd="sync:import"]')
    if (item) {
      const input = document.createElement('input')
      input.type = 'file'
      input.id = 'fleetFile'
      input.accept = '.ovfleet,.json,application/json'
      input.hidden = true
      item.after(input)
      input.oncancel = () => {
        choosingFile = false
      }
      input.onchange = async () => {
        choosingFile = false
        try {
          const file = input.files[0]
          if (!file || file.size > 524288) throw Error()
          const copy = readProfiles(await file.text())
          if (!isOpen()) return
          incoming = copy
          notice = ''
        } catch {
          notice = 'Choose a valid .ovfleet backup. Nothing has changed.'
        }
        if (isOpen()) draw()
      }
    }
  }
  function clearTransfer() {
    clearTimeout(windowTimer)
    if (listener) window.removeEventListener('message', listener)
    listener = null
    pendingWindow = null
  }
  function transfer() {
    clearTransfer()
    const data = packProfiles(local())
    pendingWindow = window.open(cloudOrigin + '/transfer', '_blank')
    if (!pendingWindow) {
      notice = 'Allow the new tab or use Back up both.'
      return draw()
    }
    listener = (e) => {
      if (e.source !== pendingWindow || e.origin !== cloudOrigin || e.data !== 'ov-transfer-ready-v1')
        return
      pendingWindow.postMessage({ type: 'ov-fleet-v1', data }, cloudOrigin)
      clearTransfer()
      notice = 'Review the saves in your cloud tab. Your local saves are unchanged.'
      if (isOpen()) draw()
    }
    window.addEventListener('message', listener)
    windowTimer = setTimeout(clearTransfer, 300000)
    notice = 'Sign in and review the saves in the new tab.'
    draw()
  }
  function receive() {
    if (!cloud || location.pathname !== '/transfer') return
    history.replaceState(null, '', '/')
    notice = 'If your saves don’t appear, choose Import fleet and select your .ovfleet backup.'
    draw()
    if (!window.opener) return
    const source = window.opener
    listener = (e) => {
      if (e.source !== source || e.origin !== gameOrigin || e.data?.type !== 'ov-fleet-v1') return
      clearTransfer()
      window.opener = null
      if (!isOpen()) return
      try {
        incoming = readProfiles(e.data.data)
        notice = ''
      } catch {
        notice = 'Invalid transfer. Nothing has changed.'
      }
      draw()
    }
    window.addEventListener('message', listener)
    windowTimer = setTimeout(clearTransfer, 30000)
    source.postMessage('ov-transfer-ready-v1', gameOrigin)
  }
  function markSave() {
    const wing = document.getElementById('awSync')
    if (wing && cloud && !drillActive) {
      wing.hidden = false
      wing.textContent = cloud.status
      wing.dataset.upload =
        cloud.status === 'Cloud saved' ? 'ok' : cloud.status === 'Saving…' ? 'busy' : 'warn'
    }
    const save = document.getElementById('snapSave')
    if (!save || !cloud) return
    const status = cloud.status
    save.dataset.upload = status === 'Cloud saved' ? 'ok' : status === 'Saving…' ? 'busy' : 'warn'
    save.title =
      (save.disabled && save.querySelector('span').textContent === 'Saved'
        ? 'Blueprint saved'
        : 'Save this blueprint') +
      ' · ' +
      status
    save.setAttribute('aria-label', save.title)
  }
  const update = () => {
    const btn = document.querySelector('.solTools [data-cmd="menu"]')
    if (!btn || !cloud) return
    const state = cloud.status
    btn.title = 'Campaign menu · ' + state
    btn.dataset.sync = state === 'Cloud saved' ? 'ok' : state === 'Saving…' ? 'busy' : 'warn'
    const text = document.getElementById('syncTitle')
    if (text) text.textContent = state
    markSave()
    if (isOpen() && !incoming && !choosingFile) draw()
    if (btn.dataset.sync === 'warn' && !isOpen()) notify(state + ' · Menu → Cloud saves')
  }
  if (cloud) {
    cloud.onchange = update
    update()
    let last = 0
    const refresh = () => {
      if (!document.hidden && Date.now() - last > 1500) {
        last = Date.now()
        cloud.refresh().then(() => {
          // A phone may have remained open on the map while the PC advanced.
          // Never replace a pending order, a draft or an active sortie.
          if (!canResume()) return
          const updates = slotNames.filter((k) => {
            const row = cloud.slots[k]
            return row.conflict && !row.dirty && !row.busy
          })
          if (!updates.length) return
          for (const k of updates) cloud.resolve(k, 'remote', cloud.slots[k].conflict.revision)
          reload()
          notify('Latest cloud progress loaded')
        })
      }
    }
    window.addEventListener('online', refresh)
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('pageshow', (e) => {
      if (e.persisted) refresh()
    })
    window.addEventListener('focus', refresh)
  }
  return {
    markSave,
    open() {
      choosingFile = false
      incoming = confirmChoice = null
      notice = ''
      draw()
      cloud?.refresh()
    },
    receive,
    handle(action) {
      if (!isOpen()) return
      notice = ''
      if (action === 'open') {
        window.location.assign(cloudOrigin + '/')
        return
      }
      if (action === 'transfer' && !cloud) return transfer()
      if (action === 'backup') {
        const data = local()
        if (slotNames.some((k) => data[k])) {
          download(packProfiles(data))
          notice = 'Keep this file private. It contains your saves.'
        } else notice = 'No saved progress yet.'
      }
      if (!cloud) return draw()
      const [choice, slot] = action.split('-')
      if (action === 'refresh') {
        notice = 'Checking both slots…'
        draw()
        cloud.refresh().then(() => {
          notice = ''
          if (isOpen()) draw()
        })
        return
      }
      if (action === 'import') {
        choosingFile = true
        document.getElementById('fleetFile')?.click()
        return
      }
      if (action === 'cancel') incoming = confirmChoice = null
      if (action === 'apply' && incoming) {
        const selected = [...document.querySelectorAll('.syncImport input:checked')].map((x) => x.value)
        if (!selected.length) {
          document.getElementById('syncNote').textContent = 'Select at least one slot.'
          return
        }
        if (selected.some((k) => cloud.slots[k].conflict)) {
          incoming = null
          notice = 'Resolve newer saves before importing.'
        } else {
          for (const k of selected) cloud.save(k, JSON.parse(incoming[k]))
          incoming = null
          reload()
          notice = 'Saves loaded. Wait for Cloud saved before switching devices.'
        }
      }
      if (['local', 'remote'].includes(choice) && cloud.slots[slot]?.conflict) {
        confirmChoice = { choice, slot, revision: cloud.slots[slot].conflict.revision }
      }
      if (action === 'confirm' && confirmChoice) {
        const q = confirmChoice
        confirmChoice = null
        if (cloud.resolve(q.slot, q.choice, q.revision)) reload()
        else notice = 'Save changed. Please review it again.'
      }
      draw()
    },
  }
}
