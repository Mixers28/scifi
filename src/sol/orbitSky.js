import * as T from 'three'
import { random, picture } from './media.js'
import { byId } from './atlas.js'
import { stone, relay } from './bodies.js'
const { cos, sin, PI, sqrt } = Math
const TAU = 2 * PI
// Color of the atmospheric rim, haze strength, axial tilt, surface yaw.
const worlds = {
  earth: [0x489ff9, 1, -0.38, -0.72],
  luna: [0xbfbec8, 0.09, 0.04, -1.7],
  mars: [0xf57745, 0.49, 0.5, -2.16],
  mercury: [0xc3ac98, 0.15, -0.48, 1.12],
  venus: [0xffaf69, 0.71, -0.62, 0.6],
  ceres: [0x92a6c3, 0.09, 0.4, 1.81],
  jupiter: [0xf7cb95, 0.39, 0.61, 0.41],
  saturn: [0xf7d9a8, 0.36, -0.31, 1.74],
  uranus: [0x8ddbf7, 0.82, -1.4, 0.74],
  neptune: [0x547efa, 0.87, 0.47, 1.27],
}
// Art-directed surfaces for sites without dedicated source maps. Sample an
// existing crater or cloud texture as relief and vary color by latitude and
// feature masks. These are illustrations, not survey maps.
const satellites = {
  // base, rim, air, terrain low, terrain high, surface type
  europa: ['luna', 0xbadfff, 0.11, 0x714939, 0xfff7df, 1],
  io: ['ceres', 0xffd49d, 0.12, 0x75351e, 0xffe98a, 2],
  titan: ['venus', 0xffca93, 0.94, 0x6a4830, 0xffbe55, 3],
  miranda: ['luna', 0xb9cce9, 0.048, 0x433f4b, 0xf5ebd6, 4],
  triton: ['ceres', 0xd1e4ff, 0.19, 0x874936, 0xe5f3ff, 5],
  pluto: ['ceres', 0xe8c5ac, 0.16, 0x603829, 0xffedda, 6],
}
export function texture(id, ready) {
  const img = picture('terrain_' + id)
  const t = new T.Texture(img)
  t.wrapS = t.wrapT = T.RepeatWrapping
  const use = () => {
    t.needsUpdate = true
    ready()
  }
  if (img.complete && img.naturalWidth) use()
  else img.addEventListener('load', use, { once: true })
  return t
}
const vertex = `
  varying vec3 vNorm;
  varying vec3 vWorld;
  varying vec2 tex;
  void main(){
    vWorld=(modelMatrix*vec4(position,1.)).xyz;
    vNorm=normalize(mat3(modelMatrix)*normal);
    tex=uv;
    gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);
  }`
const common = `
  varying vec3 vNorm;
  varying vec3 vWorld;
  varying vec2 tex;
  uniform vec3 haze;
  uniform vec3 sun;
  uniform float power;`
// Texture inputs and the final hand-tuned color ramp use display space.
// Other geometry uses Three's normal linear-light material pipeline.
const day =
  common +
  `
  uniform sampler2D albedo;
  uniform sampler2D lights;
  uniform float earth;
  uniform float chartLight;
  uniform float biome;
  uniform vec3 lowTint, highTint;
  vec3 terrain(vec3 src){
    vec2 p=tex*vec2(6.2831853,3.141593);
    vec3 e=vec3(cos(p.x)*sin(p.y),cos(p.y),sin(p.x)*sin(p.y));
    float relief=dot(src,vec3(.31,.52,.17));
    float broad=sin(e.x*5.+sin(e.y*7.3))*cos(e.z*6.3+e.y*3.);
    float line=sin(e.x*18.-e.y*9.+broad*1.7);
    float bands=cos(e.y*15.+e.z*6.+1.2*sin(7.*e.x));
    float mixValue=.49 + .19*broad + .6*(relief-.45);
    if(biome==1.){
      // Criss-crossing dark fractures in the ice.
      float fractures=min(abs(line),abs(bands))+.15*relief;
      mixValue=.74+.24*broad+.28*relief-.59*(1.-smoothstep(.06,.17,fractures));
    }else if(biome==2.){
      float sulfur=sin(e.z*26.+e.y*11.+line)*cos(e.y*41.+bands);
      mixValue+=.22+.25*sulfur-.68*smoothstep(.86,.99,sulfur);
    }else if(biome==3.){
      mixValue=.67+.17*e.y+.12*(relief-.53)+.02*bands;
    }else if(biome==4.){
      mixValue+=.07*line+.09*bands+.15*smoothstep(.68,.75,broad);
    }else if(biome==5.){
      mixValue+=.12+.27*abs(e.y)+.08*bands;
    }else{
      // Pale nitrogen basins against a dark equatorial belt.
      float l=distance(e,vec3(.39,.04,-.92));
      float r=distance(e,vec3(-.25,.04,-.96));
      mixValue+=.36*abs(e.y)-.19+.57*(1.-smoothstep(.37,.49,min(l,r)+.085*broad));
    }
    return mix(lowTint,highTint,clamp(mixValue,0.,1.))*(.87+.28*relief);
  }
  void main(){
    vec3 n=normalize(vNorm),eye=chartLight>0.?vec3(0.,0.,1.):normalize(cameraPosition-vWorld);
    float slope=dot(n,sun);
    float facing=clamp(dot(n,eye),0.,1.);
    float daylight=smoothstep(-.16,.52,slope);
    vec3 map=texture2D(albedo,tex).rgb;
    if(biome>0.)map=terrain(map);
    float sea=earth*clamp((map.b-map.r)*5.5,0.,1.);
    vec3 ground=map*mix(vec3(1.),vec3(.55,.78,1.22),sea*.69);
    float lum=max(0.,dot(reflect(-sun,n),eye));
    float scatter=pow(1.-facing,3.);
    vec3 night=texture2D(lights,tex).rgb*vec3(1.,.72,.47)*.98*earth;
    vec3 color=ground*(.052+daylight*(.49+.51*max(0.,slope)))+(1.-daylight)*night;
    color+=vec3(.95,.88,.79)*pow(lum,44.)*sea;
    color=mix(color,haze,scatter*.41*power);
    color+=power*(.35+.65*daylight)*haze*(.138*pow(1.-facing,1.4)+.94*pow(1.-facing,9.));
    color+=vec3(.93,1.,1.)*daylight*power*pow(1.-facing,17.);
    gl_FragColor=vec4(color*(.54+.34*scatter+.67*chartLight)+ground*.1*chartLight+vec3(.002,.011,.029),1.);
  }`
const halo =
  common +
  `
 uniform float chartLight;
 void main(){
    vec3 eye=chartLight>0.?vec3(0.,0.,1.):normalize(cameraPosition-vWorld);
    float x=dot(normalize(vNorm),-eye);
    float day=.46+.54*smoothstep(-.4,.6,dot(normalize(vNorm),sun));
    // The atmosphere shell extends 2.8 percent above the surface.
    float falloff=smoothstep(.01,.24,x);
    float air=.09*falloff+.87*pow(falloff,4.);
    gl_FragColor=chartLight>0.?vec4(haze*day*power,air):vec4(haze*day*power*air,1.);
 }`
const rocky = (site) => site.art?.startsWith('rock') && !satellites[site.id]
export function planet(scene, g, tex, model = false) {
  const site = g.site
  if (rocky(site) && model) {
    const globe = new T.Mesh(
      stone(Number(site.art.slice(-1)), 12),
      new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.93 }),
    )
    scene.add(globe)
    return { globe, radius: 1 }
  }
  if (site.id === 'bennu' || site.id === 'vesta' || site.id === 'psyche') return
  const surface = satellites[site.id]
  const id = surface
    ? surface[0]
    : site.id === 'luna'
      ? 'luna'
      : site.group === 'belt'
        ? 'ceres'
        : site.group
  const [hex, power, angle, yaw] = worlds[id] || worlds.earth
  const tint = (hex) => new T.Color(hex).convertLinearToSRGB()
  const haze = tint(surface?.[1] ?? hex)
  const sun = new T.Vector3(0.98, 0.73, -0.47).normalize()
  const radius = id === 'ceres' ? 5130 : id === 'luna' ? 5590 : id === 'saturn' ? 4190 : 6210
  const globe = new T.Group()
  globe.position.set(2240, -8800, 32)
  if (id === 'saturn') globe.position.set(3030, -8370, -1610)
  globe.rotation.set(id === 'earth' ? 1.04 : 0.75, yaw, angle, 'ZXY')
  const sphere = new T.SphereGeometry(radius, model ? 64 : 112, model ? 40 : 72)
  const albedo = tex(id)
  const uniforms = {
    albedo: { value: albedo },
    lights: { value: id === 'earth' ? tex('night') : albedo },
    haze: { value: haze },
    sun: { value: sun },
    power: { value: surface?.[2] ?? power },
    lowTint: { value: tint(surface?.[3] ?? 0) },
    highTint: { value: tint(surface?.[4] ?? 0xffffff) },
    biome: { value: surface?.[5] || 0 },
    earth: { value: id === 'earth' ? 1 : 0 },
    chartLight: { value: model ? 1 : 0 },
  }
  globe.add(
    new T.Mesh(sphere, new T.ShaderMaterial({ vertexShader: vertex, fragmentShader: day, uniforms })),
  )
  const air = new T.Mesh(
    sphere,
    new T.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: halo,
      uniforms,
      side: T.BackSide,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
    }),
  )
  air.scale.setScalar(1.028)
  globe.add(air)
  if (id === 'saturn') {
    const inner = radius * 1.22,
      outer = radius * 2.35
    const geo = new T.RingGeometry(inner, outer, 196, 1)
    const pos = geo.attributes.position,
      uv = geo.attributes.uv
    for (let i = 0; i < pos.count; i++) uv.setXY(i, i <= 196 ? 0 : 0.999, 0.5)
    const material = new T.MeshBasicMaterial({
      map: tex('rings'),
      color: 0xd9bf9f,
      transparent: true,
      opacity: 0.77,
      depthWrite: false,
      side: T.DoubleSide,
    })
    const belt = new T.Mesh(geo, material)
    belt.rotation.x = -PI / 2
    globe.add(belt)
  }
  scene.add(globe)
  return { globe, sun, radius }
}
function sky(scene, tex) {
  const milky = tex('sky')
  const shell = new T.Mesh(
    new T.SphereGeometry(31500, 64, 32),
    new T.ShaderMaterial({
      uniforms: { galaxy: { value: milky } },
      vertexShader: vertex,
      side: T.BackSide,
      depthWrite: false,
      fragmentShader: `
    varying vec2 tex;
    uniform sampler2D galaxy;
    void main(){
       vec3 sky=texture2D(galaxy,tex).rgb;
       gl_FragColor=vec4(vec3(.006,.015,.037)+sky*vec3(.223,.316,.48),1.);
    }`,
    }),
  )
  shell.rotation.set(-0.86, -1.65, -0.43, 'ZXY')
  shell.renderOrder = -10
  scene.add(shell)
  const rnd = random(464681)
  const coords = [],
    color = [],
    size = []
  for (let i = 0; i < 22900; i++) {
    const h = rnd() * 2 - 1,
      a = rnd() * TAU,
      d = 23500 + 4100 * rnd(),
      r = sqrt(1 - h * h) * d
    coords.push(r * cos(a), h * d, r * sin(a))
    const shade = rnd(),
      b = 0.3 + 0.65 * rnd() ** 2
    color.push(b * (0.68 + shade * 0.4), b * (0.85 + 0.14 * shade), b * (1.15 - shade * 0.39))
    size.push(0.86 + 1.79 * rnd() ** 11)
  }
  const pts = new T.BufferGeometry()
  for (const [key, values] of [
    ['position', coords],
    ['tint', color],
    ['span', size],
  ])
    pts.setAttribute(key, new T.Float32BufferAttribute(values, key === 'span' ? 1 : 3))
  const stars = new T.Points(
    pts,
    new T.ShaderMaterial({
      vertexShader: `
      attribute vec3 tint; attribute float span; varying vec3 c;
      void main(){
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_PointSize=span;c=tint;
      }`,
      fragmentShader: `varying vec3 c; void main(){gl_FragColor=vec4(c*(1.-smoothstep(.06,.68,length(gl_PointCoord-.5))),1.);}`,
      depthWrite: false,
      transparent: true,
      blending: T.AdditiveBlending,
    }),
  )
  stars.renderOrder = -5
  scene.add(stars)
}
function debris(scene, g) {
  const rnd = random(g.site.id.length * 420 + 122)
  const debrisField = g.mine || g.wreck || ['bennu', 'belt'].includes(g.site.group)
  const n = debrisField ? 207 : 58
  const obj = new T.Object3D()
  const mat = new T.MeshLambertMaterial({ vertexColors: true, color: 0x9baec9, flatShading: true })
  for (let i = 0; i < 3; i++) {
    const layer = new T.InstancedMesh(stone(i, 1), mat, n)
    for (let j = 0; j < n; j++) {
      const radius = 1360 + rnd() * 2800,
        a = rnd() * TAU
      let x = cos(a) * radius,
        y = -230 - rnd() * 660,
        z = sin(a) * radius
      if (j < n * 0.39) {
        x = (rnd() - 0.5) * 4100
        y = -550 - rnd() * 1450
        z = -2030 + rnd() * 2530 + 0.6 * x
      }
      obj.position.set(x, y, z)
      obj.rotation.set(rnd() * 5, rnd() * 6, rnd() * 4)
      // Keep distant grit visibly distinct from the collidable foreground rocks.
      obj.scale.setScalar(0.72 + rnd() ** 4 * (debrisField ? 8 : 4))
      obj.updateMatrix()
      layer.setMatrixAt(j, obj.matrix)
    }
    layer.instanceMatrix.needsUpdate = true
    scene.add(layer)
  }
}
export function buildSky(scene, g, ready, space = scene) {
  const maps = new Map()
  const tex = (id) => {
    if (!maps.has(id)) maps.set(id, texture(id, ready))
    return maps.get(id)
  }
  sky(scene, tex)
  // The distant stars can be cached. Render the moving primary and its
  // moons with the ships so the limb moves smoothly at the flight rate.
  const moving = []
  if (g.orbit) {
    for (const id of g.orbit.frame.field.ids) {
      if (id === 'l1') continue
      const site = byId[id]
      const mesh = planet(space, { site }, tex, rocky(site))
      if (mesh) moving.push({ id, ...mesh })
    }
  } else planet(scene, g, tex)
  function move() {
    for (const { id, globe, radius } of moving) {
      const p = g.orbit.body(id)
      // Keep distant moons inside the camera's far plane while preserving
      // their angular size and direction as seen from the battle origin.
      const k = Math.min(1, 22000 / Math.hypot(p.x, p.y, p.z))
      globe.position.set(p.x, p.z, p.y).multiplyScalar(k)
      globe.scale.setScalar((k * p.radius) / radius)
    }
  }
  // Place the parent in the distant sky of a satellite, so changing the
  // viewing angle reveals the actual relative depth of the two bodies.
  const site = g.site
  if (!g.orbit && (site.id === 'luna' || (satellites[site.id] && site.id !== 'pluto'))) {
    const parent = planet(scene, { site: { id: site.group, group: site.group } }, tex)
    parent.globe.position.set(-510, -4670, -7850)
    parent.globe.scale.setScalar((site.group === 'earth' ? 605 : 845) / parent.radius)
  }
  if (site.id === 'l1') {
    const array = relay()
    array.position.set(-405, -690, -1450)
    array.scale.setScalar(5.2)
    scene.add(array)
  }
  debris(scene, g)
  return {
    move,
    dispose() {
      for (const t of maps.values()) t.dispose()
    },
  }
}

// Keep the distant celestial sphere outside the ship render pass. An
// overscanned perspective view is valid for nearby sight lines. Reproject
// a distant frustum with the exact camera matrices, renewing the texture
// when the lens, location, or viewing direction exceeds its coverage.
export class Horizon {
  constructor(space, g, ready) {
    this.scene = new T.Scene()
    this.stale = true
    this.world = buildSky(
      this.scene,
      g,
      () => {
        this.stale = true
        ready()
      },
      space,
    )

    this.cam = new T.PerspectiveCamera()
    this.map = new T.WebGLRenderTarget(1, 1, { depthBuffer: true })
    this.reproject = new T.Matrix4()
    this.quad = new T.Mesh(
      new T.PlaneGeometry(2, 2),
      new T.ShaderMaterial({
        uniforms: { back: { value: this.map.texture }, p: { value: this.reproject } },
        depthTest: false,
        depthWrite: false,
        vertexShader: `
         uniform mat4 p;
         varying vec3 uvw;
         void main(){
            vec4 r=p*vec4(position.xy,1.,1.);
            uvw=vec3((r.xy+r.ww)*.5,r.w);
            gl_Position=vec4(position.xy,0.,1.);
         }`,
        fragmentShader: `uniform sampler2D back; varying vec3 uvw;
         void main(){gl_FragColor=texture2D(back,uvw.xy/uvw.z);}`,
      }),
    )
    this.quad.frustumCulled = false
    this.quad.renderOrder = -111
    space.add(this.quad)
  }
  resize(w, h) {
    const scale = Math.min(1.56, Math.sqrt(2950000 / (w * h)))
    this.map.setSize(Math.round(w * scale), Math.round(h * scale))
    this.stale = true
  }
  align(camera) {
    const old = this.cam,
      m = this.reproject
    m.multiplyMatrices(old.projectionMatrix, old.matrixWorldInverse)
      .multiply(camera.matrixWorld)
      .multiply(camera.projectionMatrixInverse)
    const v = m.elements
    for (const x of [-1, 1])
      for (const y of [-1, 1]) {
        const d = v[3] * x + v[7] * y + v[11] + v[15]
        if (
          d < 0.01 ||
          Math.abs(v[0] * x + v[4] * y + v[8] + v[12]) > d * 0.997 ||
          Math.abs(v[1] * x + v[5] * y + v[9] + v[13]) > d * 0.997
        )
          return false
      }
    return true
  }
  draw(gl, camera) {
    this.world.move()
    if (
      !this.stale &&
      this.cam.position.distanceToSquared(camera.position) < 112 * 112 &&
      this.align(camera)
    )
      return
    const lens = this.cam.copy(camera)
    for (const i of [0, 5, 8, 9]) lens.projectionMatrix.elements[i] /= 1.22
    lens.projectionMatrixInverse.copy(lens.projectionMatrix).invert()
    gl.setRenderTarget(this.map)
    gl.render(this.scene, lens)
    gl.setRenderTarget(null)
    this.align(camera)
    this.stale = false
  }
  dispose() {
    this.world.dispose()
    this.map.dispose()
  }
}
