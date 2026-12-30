// Interactive Web Audio score. Everything is synthesized after a player gesture.
let ctx,
  master,
  noise,
  compress,
  clock = 0,
  pulse = 0
export let enabled = true
try {
  enabled = localStorage.getItem('ov-sound') !== 'off'
} catch {}
export function enableSound(value) {
  enabled = value
  try {
    localStorage.setItem('ov-sound', value ? 'on' : 'off')
  } catch {}
  if (enabled) unlock()
  if (ctx) master.gain.setTargetAtTime(enabled ? 0.43 : 0, ctx.currentTime, 0.025)
  if (enabled) sound('click')
}
export function unlock() {
  if (!enabled || !(window.AudioContext || window.webkitAudioContext)) return
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)()
    master = ctx.createGain()
    master.gain.value = 0.43
    compress = ctx.createDynamicsCompressor()
    compress.threshold.value = -18
    compress.ratio.value = 6
    master.connect(compress).connect(ctx.destination)
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const data = noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {})
}
function note(a, b, len, vol = 0.16, wave = 'sine', delay = 0, attack = 0.009) {
  if (!ctx || !enabled) return
  const start = ctx.currentTime + delay
  const env = ctx.createGain()
  let source, control
  if (wave === 'noise') {
    source = ctx.createBufferSource()
    source.buffer = noise
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.Q.value = 0.5
    source.connect(filter).connect(env)
    control = filter.frequency
  } else {
    source = ctx.createOscillator()
    source.type = wave
    source.connect(env)
    control = source.frequency
  }
  control.setValueAtTime(a, start)
  control.exponentialRampToValueAtTime(b, start + len)
  env.gain.setValueAtTime(0.0001, start)
  env.gain.linearRampToValueAtTime(vol, start + attack)
  env.gain.exponentialRampToValueAtTime(0.0001, start + len)
  env.connect(master)
  source.start(start)
  source.stop(start + len + 0.02)
}
export function sound(id, n = 0) {
  if (!ctx || !enabled) return
  switch (id) {
    case 'click':
      note(1180, 980, 0.13, 0.1)
      note(450, 203, 0.072, 0.09)
      break
    case 'select':
      note(210, 360, 0.23, 0.19)
      note(930, 1040, 0.17, 0.08, 'sine', 0.055)
      note(2400, 90, 0.33, 0.17, 'noise')
      break
    case 'impact':
      note(105, 23, 0.62, 0.24, 'triangle')
      note(1700, 68, 0.38, 0.19, 'noise', 0, 0.002)
      break
    case 'mainDrive':
      note(57, 33, 0.8, 0.14, 'sine', 0, 0.13)
      note(142, 79, 0.68, 0.09, 'noise', 0, 0.08)
      break
    case 'rail':
      note(8700, 130, 0.62, 0.48, 'noise', 0, 0.003)
      note(258, 33, 0.93, 0.58, 'triangle', 0, 0.002)
      note(91, 26, 1.31, 0.44, 'sine', 0.04)
      break
    case 'spool':
      note(120, 870, 0.86, 0.093, 'triangle', 0, 0.31)
      note(227, 1771, 0.8, 0.075, 'sine', 0, 0.32)
      break
    case 'flak':
      for (let j = 0; j < 4; j++) note(1245, 64, 0.24, 0.18, 'noise', j * 0.075, 0.002)
      note(148, 39, 0.33, 0.31, 'triangle')
      break
    case 'fragment':
      note(6480, 340, 0.45, 0.033, 'noise', Math.random() * 0.15)
      break
    case 'pd':
      for (let j = 0; j < 3; j++) note(3800, 290, 0.077, 0.089, 'noise', j * 0.053, 0.002)
      break
    case 'lance':
      note(1550, 42, 0.95, 0.27, 'triangle')
      note(4100, 70, 0.91, 0.46, 'noise')
      break
    case 'gun':
      note(920, 90, 0.14, 0.119, 'triangle', 0, 0.002)
      note(3790, 140, 0.17, 0.12, 'noise')
      note(103, 41, 0.125, 0.18)
      break
    case 'shot':
      note(1100, 365, 0.14, 0.067, 'sine')
      break
    case 'kill':
      note(3200, 90, 0.48, 0.41, 'noise')
      note(133, 38, 0.32, 0.24)
      break
    case 'charging':
      note(87, 396, 2.2, 0.13, 'triangle', 0, 0.36)
      note(517, 618, 0.54, 0.11)
      note(517, 618, 0.54, 0.11, 'sine', 0.56)
      break
    case 'blocked':
      note(490, 86, 0.88, 0.11, 'triangle')
      note(620, 1240, 0.4, 0.12)
      break
    case 'beam':
      note(1700, 66, 0.8, 0.26, 'triangle')
    case 'breach':
    case 'defeat':
      note(2400, 58, 1.1, 0.69, 'noise')
      note(105, 27, 1.5, 0.85)
      note(181, 35, 0.84, 0.42, 'triangle')
      break
    case 'hot':
    case 'full':
      note(270, 178, 0.2, 0.16, 'triangle')
      note(270, 178, 0.24, 0.16, 'triangle', 0.14)
      break
    case 'wave':
      note(130, 65, 1.4, 0.44)
      note(1400, 85, 1.35, 0.25, 'noise')
      note(523, 525, 0.5, 0.14)
      note(784, 783, 0.76, 0.12, 'sine', 0.17)
      break
    case 'beacon':
      for (let i = 0; i < 2; i++) {
        note(871, 871, 0.13, 0.14, 'sine', i * 0.36)
        note(652, 652, 0.13, 0.1, 'sine', i * 0.36 + 0.142)
      }
      break
    case 'secured':
      for (const [i, f] of [392, 587, 784].entries()) note(f, f, 0.46, 0.115, 'sine', i * 0.084, 0.02)
      break
    case 'launch':
      note(660, 4100, 0.68, 0.23, 'noise', 0, 0.13)
      for (let i = 0; i < 3; i++)
        note(310 * (1 + n * 0.17), 540 + i * 160 + n * 80, 0.34, 0.115, 'sine', 0.09 * i)
      break
    case 'victory':
    case 'refit':
      for (const [i, f] of (id === 'victory'
        ? [261.6, 329.6, 392, 523.3, 784, 1046.6]
        : [329.6, 392, 523.3]
      ).entries()) {
        note(f, f, 1.8, 0.145, 'sine', i * 0.13, 0.03)
        note(f / 2, f / 2, 1.85, 0.15, 'triangle', i * 0.13, 0.085)
      }
      break
  }
}
export function music(dt, wave) {
  if (!enabled || !ctx || ctx.state !== 'running') return
  clock -= dt
  if (clock > 0) return
  clock = 0.37 - wave * 0.035
  const bass = [65.41, 49, 55, 43.65][(pulse >> 3) % 4]
  note(bass, bass, 0.91, 0.105, 'triangle', 0, 0.035)
  if (pulse % 2 === 0) note(109, 38, 0.45, 0.2)
  if (pulse % 8 === 0) {
    for (const n of [1, 1.5, 2, 3]) note(bass * n, bass * n * 1.002, 3.85, 0.074, 'sine', 0, 0.83)
  }
  if (pulse % 4 === 3 || (wave > 0 && pulse % 4 === 2)) {
    const pitch = [523.25, 392, 587.3, 440, 659.3, 523.25, 392, 293.67][(pulse >> 1) % 8]
    note(pitch, pitch, 1.4, 0.047, 'sine')
  }
  pulse++
}
