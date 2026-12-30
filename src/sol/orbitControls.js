import { icon } from '../icons.js'
export const keymap = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  KeyQ: 'down',
  KeyE: 'up',
  KeyA: 'port',
  KeyD: 'starboard',
  KeyW: 'forward',
  KeyS: 'reverse',
}
export const g = (n) => Number((n / 0.00980665).toPrecision(3)) + ' g'
export const speed = (n) => n.toFixed(n >= 100 ? 1 : 2) + ' km/s'
export const days = (n) => (n === 0 ? 'Now' : '+' + n + ' d')
export const button = (id, label, symbol, css = '', title = label) =>
  `<button type="button" class="${css}" data-orbit="${id}" title="${title}" aria-label="${title}">${symbol ? icon(symbol, 18) : ''}${label ? '<span>' + label + '</span>' : ''}</button>`
export const option = (value, text, selected) =>
  `<option value="${value}"${value === selected ? ' selected' : ''}>${text}</option>`
export const select = (name, title, html) =>
  `<label><span>${title}</span><select data-course="${name}" aria-label="${title}">${html}</select></label>`
export const metric = (name, id, cls = '') =>
  `<div class="${cls}"><small>${name}</small><strong data-reading="${id}">—</strong></div>`
export const controls = `<div class="ov-controls">
 ${button('pause', 'Pause', 'pause', '', 'Pause / resume (Space)')}
 ${button('rate', '1×', 'speed', '', 'Change playback speed (T)')}
 ${button('next', 'Next event', 'go', '', 'Advance to next event (.)')}
 </div>
 <div class="ov-helm" hidden>
 ${['port', 'forward', 'reverse', 'starboard', 'up', 'down'].map((a, i) => `<button data-stick="${a}" aria-label="${['Turn left', 'Thrust', 'Reverse', 'Turn right', 'Pitch up', 'Pitch down'][i]}"><b>${['↶', '↑', '↓', '↷', '↗', '↘'][i]}</b><span>${['A', 'W', 'S', 'D', 'E', 'Q'][i]}</span></button>`).join('')}
 </div>`

export function stickInput(keys, pointers) {
  const held = new Set([...keys, ...pointers.values()])
  const value = (k) => Number(held.has(k))
  return {
    turn: value('port') - value('starboard'),
    pitch: value('up') - value('down'),
    burn: value('forward') - value('reverse'),
  }
}
