import { readSave } from './campaign.js'

// The exact value we loaded is a revision, even for two plans saved on the same day.
// Each profile keeps its own baseline when the player switches modes.
export function openProfile(key, seed, host = window, tabOnly = false) {
  const storage = () => (tabOnly ? host.sessionStorage : host.localStorage)
  function read() {
    try {
      return storage().getItem(key)
    } catch {
      return undefined
    }
  }
  let baseline = read() ?? null
  let pending = null
  let failed = false

  function flush() {
    if (pending === null) return
    const next = pending
    pending = null
    host.removeEventListener?.('pagehide', flush)
    try {
      const current = storage().getItem(key)
      if (current !== baseline && current !== next) return
      if (current !== next) storage().setItem(key, next)
      baseline = next
      failed = false
    } catch {
      failed = true
    }
  }

  return {
    key,
    state: readSave(baseline) || seed(),
    get saving() {
      return pending !== null
    },
    get warning() {
      const current = read()
      if (current !== undefined && current !== baseline)
        return 'Another tab changed this save. Autosave paused. Export this game from the menu before reloading.'
      return failed || current === undefined ? 'Storage unavailable · Use Export save in the menu' : ''
    },
    async save() {
      // Coalesce rapid commands. A page leaving before its lock is granted
      // still checks the revision before flushing the final snapshot.
      pending = JSON.stringify(this.state)
      host.addEventListener?.('pagehide', flush, { once: true })
      try {
        if (!tabOnly && host.navigator?.locks) {
          await host.navigator.locks.request(key, flush)
          return
        }
      } catch {
        // Some local file origins allow storage but deny Web Locks.
      }
      flush()
    },
  }
}
