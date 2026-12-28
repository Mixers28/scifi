// Orthographic ray renderer for the campaign. Run once with tools/worlds.py.
// Surface albedo maps are sampled on a sphere. Lighting, atmosphere,
// terrain, cast shadows, corona, stars and nebulae are generated here.
const { sin, cos, sqrt, pow, abs, min, max, exp, PI, floor, atan2, asin, hypot } = Math
const TAU = 2 * PI
const clip = (v, l = 0, h = 1) => max(l, min(h, v))
const mix = (a, b, t) => a + (b - a) * t
const smooth = (a, b, v) => {
  const t = clip((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}
let seed = 4239
function rand() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed / 4294967296
}
const table = Float32Array.from({ length: 65536 }, () => rand())
function noise(x, y) {
  let i = floor(x),
    j = floor(y)
  let a = x - i,
    b = y - j
  a *= a * (3 - 2 * a)
  b *= b * (3 - 2 * b)
  const k = (i + j * 1619) & 65535
  return mix(
    mix(table[k], table[(k + 1) & 65535], a),
    mix(table[(k + 1619) & 65535], table[(k + 1620) & 65535], a),
    b,
  )
}
function fbm(x, y, n = 6, h = 0.51) {
  let v = 0,
    w = 1,
    t = 0
  for (let i = 0; i < n; ++i) {
    v += noise(x, y) * w
    t += w
    w *= h
    ;[x, y] = [1.74 * x - 1.11 * y + 131, 1.11 * x + 1.74 * y + 52]
  }
  return v / t
}
function buffer(w, h) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c.getContext('2d', { willReadFrequently: true })
}
async function load(id) {
  const im = new Image()
  im.src = 'maps/' + id + (id === 'rings' ? '.png' : '.jpg')
  await im.decode()
  const w = im.naturalWidth,
    h = im.naturalHeight
  const c = buffer(w, h)
  c.drawImage(im, 0, 0)
  const bytes = c.getImageData(0, 0, w, h).data
  return (u, v, k = 0) => bytes[((floor(u * w) & (w - 1)) + clip(floor(v * h), 0, h - 1) * w) * 4 + k]
}
// texture, sub-observer meridian, polar tilt in radians, lit limb, tint, atmosphere
const worlds = {
  mercury: ['mercury', 0.37, 0.12, [238, 216, 195], [1.22, 1.1, 1.01], 0.09],
  venus: ['venus_atmosphere', 0.48, -0.1, [255, 175, 76], [1.15, 0.84, 0.64], 0.47],
  earth: ['earth_daymap', 0.532, 0.31, [70, 161, 255], [0.7, 1.11, 1.16], 0.94],
  luna: ['moon', 0.5, -0.05, [220, 222, 230], [1.32, 1.27, 1.25], 0.12],
  mars: ['mars', 0.76, 0.33, [255, 114, 52], [1.04, 0.9, 0.8], 0.45],
  ceres: ['ceres_fictional', 0.6, 0.24, [180, 220, 239], [1.06, 1.06, 1.04], 0.1],
  jupiter: ['jupiter', 0.432, 0.139, [255, 213, 163], [1.18, 1.02, 0.92], 0.21],
  saturn: ['saturn', 0.73, -0.348, [255, 203, 143], [1.17, 1.06, 0.96], 0.24],
  uranus: ['uranus', 0.3, -1.47, [130, 246, 255], [0.73, 1.09, 1.12], 0.64],
  neptune: ['neptune', 0.62, 0.39, [85, 166, 255], [0.93, 1.04, 1.4], 0.65],
}
async function globe(id) {
  const [file, lon, tilt, atmo, tint, haze] = worlds[id]
  const map = await load(file)
  const earth = id === 'earth',
    saturn = id === 'saturn',
    gas = id === 'jupiter' || saturn
  const clouds = earth && (await load('earth_clouds'))
  const night = earth && (await load('earth_nightmap'))
  const rings = saturn && (await load('rings'))
  const W = saturn ? 1904 : 912,
    H = saturn ? 1064 : 912,
    R = saturn ? 400 : 420
  const c = buffer(W, H)
  const img = c.createImageData(W, H),
    p = img.data
  const pitch = saturn ? 0.327 : earth ? 0.17 : id === 'jupiter' ? 0.047 : 0.079
  const ct = cos(tilt),
    st = sin(tilt),
    cp = cos(pitch),
    sp = sin(pitch)
  const lx = earth ? -0.714 : -0.835,
    ly = -0.327,
    lz = sqrt(1 - lx * lx - ly * ly)
  const bl = ly * ct - lx * st
  for (let i = 0; i < W * H; i++) {
    const x = ((i % W) + 0.5 - W * 0.5) / R,
      y = (floor(i / W) + 0.5 - H * 0.5) / R
    const a = ct * x + st * y,
      b = ct * y - st * x
    const r2 = a * a + b * b * (saturn ? 1.19 : gas ? 1.12 : 1)
    const r = sqrt(r2),
      z = sqrt(max(0, 1 - r2))
    let dot = x * lx + y * ly + z * lz
    const j = i * 4
    if (r <= 1) {
      const lat = asin(clip(z * sp - b * cp, -1, 1))
      const u = lon + atan2(a, z * cp + b * sp) / TAU,
        v = 0.5 - lat / PI
      const sun = pow(smooth(-0.2, 0.96, dot), 0.55)
      let light = 0.065 + sun * 0.98
      if (saturn) {
        const s = (z * sp - b * cp) / (bl * cp - lz * sp)
        const rad = hypot(a + s * (lx * ct + ly * st), (z + s * lz) / cp)
        if (s > 0 && rad > 1.17 && rad < 2.25)
          light *= 1 - (0.68 * rings((rad - 1.17) / 1.08, 0.5, 3)) / 255
      }
      const rim = pow(1 - z, 3.8) * (0.12 + 0.88 * clip(dot + 0.2))
      const lum = dot < 0 ? clip(-dot * 4) : 0
      const water = earth && map(u, v, 2) > map(u, v, 1) * 1.3
      const cl = earth ? clip(clouds(u + 0.019, v) / 198) : 0
      const glint = earth && water ? pow(max(0, (dot + z) / sqrt(2 + 2 * lz)), 85) * 181 : 0
      for (let k = 0; k < 3; k++) {
        let value = map(u, v, k)
        if (gas || id === 'venus' || id === 'uranus' || id === 'neptune')
          value = (value - 161) * (id === 'uranus' ? 1.85 : 1.55) + 161
        if (earth)
          value = mix(
            (water ? [value * 0.76, value * 1.14, value * 1.49][k] : value * 1.13) + glint,
            258,
            pow(cl, 0.74),
          )
        let color = value * tint[k] * light
        if (earth) {
          color += night(u, v, k) * lum * (k === 2 ? 0.55 : 1.28)
          color += smooth(0.68, 1, r) * sun * [8, 32, 63][k]
        }
        color += haze * atmo[k] * rim * 1.82 + pow(1 - z, 10) * sun * 120
        color += [2, 4, 9][k] * (1 - sun)
        p[j + k] = color
      }
      p[j + 3] = 255
    } else if (r < 1.084) {
      const lit = clip((dot + 0.3) * 0.95)
      for (let k = 0; k < 3; k++) p[j + k] = atmo[k] * 1.3
      p[j + 3] =
        255 *
        haze *
        (0.14 + lit) *
        (0.83 * exp((1 - r) * 140) + 0.52 * exp((1 - r) * 40)) *
        smooth(1.084, 1.04, r)
    }
    if (saturn && (r > 1 || b > (z * sp) / cp)) {
      const radius = hypot(a, b / sp)
      if (radius >= 1.13 && radius <= 2.28) {
        const u = (radius - 1.13) / 1.15
        const alpha = pow(rings(u, 0.5, 3) / 255, 0.76)
        const d = dot - lz * z + (lz * b * cp) / sp
        const shadow = d < 0 ? smooth(0.9, 0.995, radius * radius - d * d) : 1
        const opacity = p[j + 3] / 255
        const total = alpha + opacity * (1 - alpha)
        for (let k = 0; k < 3; k++) {
          const color = ([244, 213, 172][k] * 0.58 + 0.47 * rings(u, 0.5, k)) * (0.17 + 0.83 * shadow)
          p[j + k] = (color * alpha + p[j + k] * opacity * (1 - alpha)) / max(0.001, total)
        }
        p[j + 3] = 255 * total
      }
    }
  }
  c.putImageData(img, 0, 0)
  return c
}

async function solar() {
  const m = await load('sun')
  const W = 1320,
    R = 427
  const c = buffer(W, W),
    img = c.createImageData(W, W),
    p = img.data
  for (let i = 0; i < W * W; i++) {
    const x = ((i % W) + 0.5 - W / 2) / R,
      y = (floor(i / W) + 0.5 - W / 2) / R
    const r = hypot(x, y),
      z = sqrt(max(0, 1 - r * r)),
      k = i * 4
    if (r > 1.54) continue
    const s = atan2(y, x)
    const t = fbm(135 * x, 135 * y, 5)
    let color
    if (r < 1) {
      const u = 0.724 + atan2(x, z) / TAU,
        v = 0.5 - asin(y) / PI
      const f = clip(
        (0.46 * m(u, v, 1)) / 255 +
          (0.25 * m(u, v, 2)) / 255 +
          0.31 * t +
          0.28 * fbm(7 * x, 7 * y) +
          0.11 * z,
      )
      const g = exp((r - 1) * 76)
      color = [253 + f * 62, 65 + f * 210 + g * 60, 4 + pow(f, 4) * 248 + 90 * g, 255]
    } else {
      const k = r - 1
      const t1 = fbm(x * 7, y * 7, 5)
      const folds = fbm(39 * s + 3 * t1 + k * 21, k * 12 + t1, 6)
      const flares = pow(max(0, folds - 0.35), 2) * 9 * fbm(24 * x, 24 * y, 4)
      const haze = exp(-k * 16) * (flares * 2 + 0.45) + exp(-k * 48) * 0.7 + exp(-k * 5) * (0.35 + flares)
      color = [
        255,
        89 + flares * 70 + 118 * exp(-k * 39),
        2 + 65 * exp(-k * 19),
        255 * haze * smooth(0.54, 0.42, k),
      ]
    }
    p.set(color, k)
  }
  c.putImageData(img, 0, 0)
  return c
}

function rock(index) {
  seed = 22931 + index
  const W = 640,
    R = 301
  const c = buffer(W, W),
    img = c.createImageData(W, W),
    p = img.data
  const height = new Float32Array(W * W)
  const colors = [
    [164, 139, 112],
    [150, 162, 183],
    [175, 158, 143],
    [169, 144, 122],
    [183, 212, 226],
  ][index]
  const pits = Array.from({ length: 65 }, () => [
    rand() * 1.8 - 0.9,
    rand() * 1.56 - 0.78,
    0.015 + 0.158 * rand() ** 3,
  ])
  for (let i = 0; i < W * W; i++) {
    const x = ((i % W) + 0.5 - W / 2) / R,
      y = (floor(i / W) + 0.5 - W / 2) / R
    const u = x * 1.06 + 15 * index,
      v = (1.15 + 0.28 * sin(index * 3.9)) * y
    let r = 0.87 + (fbm(u * 2, v * 2) - 0.5) * 0.49 + (fbm(8 * u, 8 * v, 6) - 0.5) * 0.114
    let d = r * r - x * x - v * v
    if (d <= 0) continue
    let base = sqrt(d)
    const h = fbm(7 * u, 7 * v, 7, 0.54)
    let m = 0
    for (const [a, b, r] of pits) {
      if (abs(x - a) > r * 1.5 || abs(y - b) > r * 1.5) continue
      const dist = hypot(x - a, y - b) / r
      m += r * (0.09 * exp(-((dist - 1) ** 2) * 36) - 0.36 * smooth(1, 0.27, dist))
    }
    height[i] = max(0.001, base + (h - 0.51) * 0.136 + m)
  }
  for (let i = 0; i < W * W; i++) {
    const z = height[i]
    if (!z) continue
    const x = ((i % W) - W / 2) / R,
      y = (floor(i / W) - W / 2) / R
    const dx = (height[i - 1] - height[i + 1]) * R * 0.5,
      dy = (height[i - W] - height[i + W]) * R * 0.5
    const dot = (-0.68 * dx - 0.563 * dy + 0.47) / hypot(dx, dy, 1)
    let shadow = 0
    for (let s = 2; s < 240; s += 1 + s * 0.12) {
      const h = height[i - Math.round(0.76 * s) - Math.round(0.65 * s) * W] || 0
      shadow = max(shadow, ((h - z) * R) / s - 0.535)
    }
    const l = clip(0.18 + 0.93 * dot) * (0.28 + 0.75 * exp(-max(0, shadow) * 5))
    const grain = 0.78 + fbm(x * 17 + 2 * index, y * 17, 6) * 0.46 + rand() * 0.1
    for (let j = 0; j < 3; j++) p[i * 4 + j] = (colors[j] * l * grain + [24, 26, 34][j]) * (0.55 + z * 0.75)
    p[i * 4 + 3] = 255
  }
  c.putImageData(img, 0, 0)
  return c
}

async function galaxy() {
  seed = 4758
  const W = 2400,
    H = 1350
  const stars = await load('stars_milky_way')
  const c = buffer(W, H),
    img = c.createImageData(W, H),
    p = img.data
  for (let i = 0; i < W * H; i++) {
    const x = (i % W) / W,
      y = floor(i / W) / H
    const u = x * 0.73 - y * 0.23 + 0.277,
      v = y * 0.43 + x * 0.46 - 0.034
    const f = fbm(u * 7, v * 7, 6),
      g = fbm(u * 13 + 2 * f, v * 11 + f, 6, 0.56)
    const h = fbm(u * 23 + f * 3, v * 32 + g, 6, 0.62)
    const arm = exp(-pow((v + 0.13 * f - 0.55) * 10, 2))
    const exc = exp(-pow((v - 0.43) * 8, 2))
    const blue =
      pow(clip((g * 0.6 + f * 0.42 + h * 0.29) * 1.37 - 0.26), 2.95) * (0.22 + 0.6 * arm + 0.28 * exc)
    const purple = pow(clip(h * 1.35 - 0.32), 2) * exc
    const veils = pow(clip(0.85 + h * 0.86 - g * 0.98), 3)
    const grit = rand() * 2.2
    for (let k = 0; k < 3; k++) {
      const glow = blue * [26, 60, 101][k] * veils + purple * [15, 6, 22][k]
      const mw = stars(u, v, k) * (0.48 + blue * 1.26)
      p[i * 4 + k] = [1.2, 3.1, 7.3][k] + grit + glow + mw
    }
    p[i * 4 + 3] = 255
  }
  c.putImageData(img, 0, 0)
  c.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 8700; i++) {
    const x = rand() * W,
      y = rand() * H,
      sz = 0.18 + rand() ** 7 * 1.23
    const tint = rand() < 0.11 ? '255,224,202' : rand() < 0.3 ? '151,196,255' : '207,228,255'
    const a = rand() ** 2 * 0.72 + 0.07
    c.fillStyle = 'rgba(' + tint + ',' + a + ')'
    c.beginPath()
    c.arc(x, y, sz, 0, TAU)
    c.fill()
    if (sz > 1.04 && a > 0.42) {
      const r = sz * (rand() * 7 + 3)
      const brush = c.createRadialGradient(x, y, 0, x, y, r)
      brush.addColorStop(0, 'rgba(' + tint + ',' + a + ')')
      brush.addColorStop(0.24, 'rgba(87,147,244,.19)')
      brush.addColorStop(1, 'rgba(41,98,210,0)')
      c.fillStyle = brush
      c.fillRect(x - r, y - r, 2 * r, 2 * r)
      if (sz > 1.26) {
        c.fillStyle = 'rgba(' + tint + ',.25)'
        c.fillRect(x - 0.65 * r, y - 0.5, r * 1.3, 1)
        c.fillRect(x - 0.5, y - 0.83 * r, 1, r * 1.66)
      }
    }
  }
  return c
}
window.paintWorld = async (name) => {
  const c =
    name === 'galaxy'
      ? await galaxy()
      : name === 'sun'
        ? await solar()
        : name.startsWith('rock')
          ? rock(+name[4])
          : await globe(name)
  return c.canvas.toDataURL('image/webp', name === 'galaxy' ? 0.93 : 0.91)
}
