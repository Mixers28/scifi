// Compact equirectangular textures for real-time 3D flight.
// The source JPEGs and license are documented in assets/NOTICE.txt.
async function surface(id) {
  const sources = {
    luna: 'moon',
    venus: 'venus_atmosphere',
    ceres: 'ceres_fictional',
    earth: 'earth_detail',
    night: 'earth_nightmap',
    sky: 'stars_milky_way',
  }
  const load = async (key) => {
    const im = new Image()
    im.src = 'maps/' + key + (key === 'rings' ? '.png' : '.jpg')
    await im.decode()
    return im
  }
  const im = await load(sources[id] || id)
  const c = document.createElement('canvas')
  c.width =
    id === 'earth'
      ? 4096
      : ['sky', 'mars', 'jupiter'].includes(id)
        ? 2048
        : id === 'luna' || id === 'ceres'
          ? 1536
          : 1024
  c.height = id === 'rings' ? 8 : c.width / 2
  const p = c.getContext('2d')
  p.imageSmoothingQuality = 'high'
  p.drawImage(im, 0, 0, c.width, c.height)
  if (id === 'earth') {
    const clouds = await load('clouds_detail')
    p.globalCompositeOperation = 'screen'
    p.globalAlpha = 0.86
    p.drawImage(clouds, 0, 0, c.width, c.height)
  }
  return c.toDataURL(
    'image/webp',
    id === 'earth' ? 0.83 : id === 'sky' ? 0.83 : id === 'night' ? 0.69 : 0.79,
  )
}
