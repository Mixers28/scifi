import { readSave } from './campaign.js'

// A short, portable checkpoint. Keep the recent log for context. No file
// picker, clipboard permission or cross-window messages needed to move it.
export function portable(s) {
  const copy = { ...s, log: s.log.slice(0, 15) }
  // Leave two KiB for the host's envelope, even for an imported Unicode log.
  const encoder = new TextEncoder()
  while (copy.log.length && encoder.encode(JSON.stringify(copy)).length > 14 * 1024) copy.log.pop()
  return copy
}
export function packSave(s) {
  const b = new TextEncoder().encode(JSON.stringify(portable(s)))
  return 'OV1.' + btoa(String.fromCharCode(...b))
}
export function unpackSave(t) {
  try {
    t = t.trim()
    if (t.length > 65536 || !t.startsWith('OV1.')) return null
    const bytes = Uint8Array.from(atob(t.slice(4)), (x) => x.charCodeAt(0))
    return readSave(new TextDecoder().decode(bytes))
  } catch {
    return null
  }
}
