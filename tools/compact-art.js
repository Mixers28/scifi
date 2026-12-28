// Generate small game sprites for the Page edition using the Canvas 2D
// renderer. The original renders stay intact for the standalone edition.
async function draw(path, width, quality) {
  const img = new Image()
  img.src = path
  await img.decode()
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = Math.round((img.height * width) / img.width)
  const c = canvas.getContext('2d')
  c.imageSmoothingQuality = 'high'
  c.drawImage(img, 0, 0, width, canvas.height)
  return canvas.toDataURL('image/webp', quality).split(',')[1]
}
window.compact = async (small = false) => {
  const files = {}
  for (const name of [
    'mercury',
    'venus',
    'earth',
    'mars',
    'luna',
    'ceres',
    'jupiter',
    'saturn',
    'uranus',
    'neptune',
    'sun',
    'rock0',
    'rock1',
    'rock2',
    'rock3',
    'rock4',
    'galaxy',
  ]) {
    const width =
      { galaxy: 710, sun: 160, earth: 128, saturn: 214, jupiter: 158, venus: 92, mercury: 56, uranus: 85 }[
        name
      ] || (name.startsWith('rock') ? 88 : 106)
    const size = small
      ? { sun: 96, earth: 115, galaxy: 650, saturn: 188, jupiter: 145 }[name] ||
        Math.round(width * (name.startsWith('rock') ? 0.79 : 0.92))
      : width
    files['world_' + name] = await draw(
      'worlds/' + name + '.webp',
      size,
      name === 'galaxy' ? 0.7 : small ? 0.625 : 0.68,
    )
  }
  files.earth = await draw('earth.png', small ? 520 : 606, 0.62)
  for (const i of [0, 1, 2, 3]) {
    files['hero' + i] = await draw('hero' + i + '.webp', small ? 154 : 171, small ? 0.66 : 0.72)
  }
  files.foe4 = await draw('foe4.webp', small ? 104 : 118, small ? 0.71 : 0.75)
  return files
}
