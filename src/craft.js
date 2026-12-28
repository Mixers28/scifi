// Small game-plane ships. Draw once at high resolution, then composite with
// independent contrails, illumination, and effects in the battle renderer.
const hulls = {}
export function craft(id) {
  if (hulls[id]) return hulls[id]
  const img = document.createElement('canvas')
  const missile = id === 'missile',
    bomber = id === 'bomber',
    raider = id === 'raider'
  const friendly = typeof id === 'number'
  const scale = 2
  img.width = img.height = 128 * scale
  const c = img.getContext('2d')
  c.scale(scale, scale)
  c.translate(64, 64)
  const edge = '#182234',
    dark = '#222736',
    metal = '#677381',
    silver = '#c0cfda',
    lit = '#fcfff6'
  const paint = friendly ? ['#ff9b36', '#4bebae', '#bd7dff', '#51ccff'][id] : '#ff493b'
  const glass = friendly ? '#33beff' : '#ff8033'
  const poly = (col, a) => {
    c.fillStyle = col
    c.beginPath()
    c.moveTo(a[0], a[1])
    for (let i = 2; i < a.length; i += 2) c.lineTo(a[i], a[i + 1])
    c.closePath()
    c.fill()
  }
  const rect = (col, x, y, w, h) => {
    c.fillStyle = col
    c.fillRect(x, y, w, h)
  }
  const grad = (y, h, colors) => {
    const g = c.createLinearGradient(0, y, 0, y + h)
    colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v))
    return g
  }
  const body = (x, y, w, h, col = paint) => {
    c.save()
    c.translate(x, y)
    c.scale(w / 70, h / 24)
    poly(edge, [-36, -9, -31, -13, 15, -13, 35, -5, 35, 5, 15, 13, -31, 13, -36, 9])
    poly(
      grad(-12, 24, [silver, metal, dark, edge]),
      [-35, -8, -31, -12, 14, -12, 34, -4, 34, 4, 14, 12, -31, 12, -35, 8],
    )
    poly(grad(-9, 18, [lit, silver, metal]), [-23, -9, 16, -9, 32, -3, 32, 3, 16, 9, -23, 9])
    rect(dark, -35, -9, 10, 18)
    rect(metal, -30, -8, 3, 16)
    rect(glass, -36, -7, 3, 14)
    rect(lit, -36, -4, 2, 8)
    rect(col, -23, -10, 8, 20)
    rect(dark, -13, -10, 2, 20)
    rect(metal, -8, -7, 10, 14)
    for (let i = 0; i < 4; i++) rect(dark, -7 + i * 2.1, -6, 1.2, 12)
    rect(dark, 15, -4, 10, 8)
    rect(glass, 17, -3, 7, 6)
    rect(lit, 17, -2, 7, 1.8)
    c.restore()
  }
  if (missile) {
    poly(dark, [-48, -23, -18, -12, 52, -6, 60, 0, 52, 6, -18, 12, -48, 23, -37, 0])
    rect(paint, -42, -10, 76, 20)
    rect(lit, -32, -7, 60, 5)
    rect('#ffd379', -50, -9, 10, 18)
    poly(lit, [29, -10, 45, -9, 60, 0, 45, 9, 29, 10])
  } else {
    for (const side of [-1, 1]) {
      c.save()
      c.scale(1, side)
      if (bomber || id === 1 || id === 2) {
        poly(dark, [-49, 2, -56, 43, -26, 53, 29, 34, 48, 5])
        poly(metal, [-32, 11, -48, 44, -14, 49, 24, 34, 43, 7])
        poly(edge, [-42, 44, -39, 24, 14, 20, 24, 32, 1, 42])
        poly(paint, [-12, 48, 12, 30, 27, 15, 24, 34])
        body(-9, 27, 87, 22)
        body(-33, 44, 33, 12)
        rect(paint, -25, 15, 33, 2)
        if (id === 2) {
          rect(glass, -9, 38, 4, 22)
          rect(silver, -22, 57, 27, 5)
        }
      } else if (raider) {
        poly(edge, [-50, 7, -33, 28, 45, 53, 7, 8])
        poly(paint, [-46, 9, -28, 26, 43, 50, -1, 9])
        poly(silver, [-30, 12, -17, 24, 29, 42, 3, 7])
        poly(dark, [-40, 15, 42, 34, 22, 20, -28, 10])
        body(-12, 21, 67, 13)
        rect(silver, 13, 26, 34, 3)
        rect(paint, 35, 25, 10, 4)
      } else {
        poly(edge, [34, 4, -32, 59, -46, 56, -26, 2])
        poly(silver, [30, 6, -33, 56, -43, 55, -22, 6])
        poly(metal, [10, 6, -39, 56, -43, 55, -25, 6])
        poly(paint, [29, 6, -34, 56, -16, 34, 18, 5])
        poly(paint, [-10, 27, -14, 32, -35, 32, -33, 27])
        body(-15, 19, 55, 14)
        rect(paint, -43, 49, 5, 8)
        if (id === 3) {
          body(-17, 44, 54, 8)
          rect(lit, -6, 46, 30, 2)
        }
      }
      c.restore()
    }
    body(-4, 0, bomber ? 99 : 85, bomber ? 39 : 24, paint)
    poly(edge, [-22, -7, 27, -8, 55, 0, 28, 8, -22, 7])
    poly(paint, [-24, -5, 28, -6, 54, 0, 28, 6, -24, 5])
    poly(silver, [-21, -4, 22, -5, 45, 0, -21, 1])
    poly(dark, [-4, -5, 15, -5, 27, 0, 15, 5, -4, 5])
    poly(glass, [5, -4, 15, -4, 22, 0, 15, 4, 5, 4])
    rect(lit, 12, -3, 4, 5)
    if (id === 1) {
      rect(dark, -14, -10, 20, 20)
      rect(paint, -13, -3, 18, 6)
      rect(paint, -7, -9, 6, 18)
    }
    if (!friendly) {
      for (const s of [-1, 1]) {
        rect(paint, -41, 16 * s - 3, 21, 6)
        rect(lit, -39, 16 * s - 1, 13, 2)
      }
    }
  }
  hulls[id] = img
  return img
}

export function sky(stars, active) {
  const c = stars.getContext('2d')
  const lowMotion = matchMedia('(prefers-reduced-motion:reduce)')
  let w,
    h,
    last = 0
  const flecks = Array.from({ length: 138 }, () => ({
    x: Math.random(),
    y: Math.random(),
    speed: Math.random(),
    a: Math.random() * 6.28,
  }))
  function draw(t) {
    requestAnimationFrame(draw)
    if (stars.parentElement.hidden || document.hidden || t - last < 40 || (lowMotion.matches && w === innerWidth && h === innerHeight))
      return
    last = t
    if (w !== innerWidth || h !== innerHeight) {
      w = stars.width = innerWidth
      h = stars.height = innerHeight
    }
    c.imageSmoothingQuality = 'high'
    c.clearRect(0, 0, w, h)
    for (const s of flecks) {
      const r = s.speed * 1.14,
        x = (s.x * w - t * 0.002 * s.speed + w * 1000) % w,
        y = s.y * h
      c.fillStyle = '#d4e6ff'
      c.globalAlpha = 0.6 + 0.35 * Math.sin(t / 975 + s.a)
      c.fillRect(x, y, r, r)
      if (r > 1.06) {
        c.globalAlpha *= 0.31
        c.fillRect(x - 1.6, y, 4.3, 0.7)
        c.fillRect(x, y - 1.6, 0.7, 4.3)
      }
    }
    c.globalAlpha = 1
    if (!active() && w / h > 1.24) {
      const s = Math.min(w / 1440, h / 850)
      for (const [u, v, r, p] of [
        [0.58, 0.174, 39, 1],
        [0.546, 0.218, 25, 0.7],
        [0.927, 0.421, 32, 1.6],
      ]) {
        const x = w * u + Math.cos(t * 0.0005 + p) * 9 * s,
          y = h * v + Math.sin(t * 0.0006 + p) * 6 * s
        c.save()
        c.translate(x, y)
        c.scale(s, s)
        c.rotate(2.83 + 0.035 * Math.sin(t * 0.0008 + p))
        c.scale(1, 0.56)
        c.globalAlpha = 0.84
        c.drawImage(craft(0), -r * 0.5, -r * 0.5, r, r)
        const g = c.createLinearGradient(-r * 1.6, 0, -r * 0.26, 0)
        g.addColorStop(0, '#6cbeff00')
        g.addColorStop(0.78, '#48a6ffc0')
        g.addColorStop(1, '#d7fbff')
        c.fillStyle = g
        c.fillRect(-1.59 * r, -1, 1.31 * r, 2)
        c.restore()
      }
    }
  }
  requestAnimationFrame(draw)
}
