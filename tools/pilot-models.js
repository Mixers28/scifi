// Export the same geometry and independent capture pivots used at runtime.
// Models start in a useful inspection pose even in static GLB viewers.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import * as T from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { capsuleModel, tenderModel, grip } from '../src/sol/rescueModel.js'
import { contact } from '../src/sol/lifeboat.js'

const out = process.env.MODEL_DIR || 'scratch/pilots/models'
mkdirSync(out, { recursive: true })
const report = { three: T.REVISION, contact, assets: [] }
// GLTFExporter uses FileReader in browsers. Node provides Blob.arrayBuffer().
globalThis.FileReader ??= class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer()
    this.onloadend()
  }
}
function clip(drone, pod) {
  const arms = drone.children.slice(2)
  const frames = Array.from({ length: 121 }, (_, i) => i / 30)
  const q = arms.map(() => []),
    pos = []
  const { smoothstep } = T.MathUtils
  for (const t of frames) {
    grip(drone, smoothstep(t, 2.25, 2.88))
    arms.forEach((arm, j) => q[j].push(...arm.quaternion.toArray()))
    const f = 1 - smoothstep(t, 0.18, 2.38)
    pos.push(-contact - 3.1 * f, -0.21 * f, 0.2 * f)
  }
  const tracks = arms.map((a, i) => new T.QuaternionKeyframeTrack(a.uuid + '.quaternion', frames, q[i]))
  if (pod) tracks.push(new T.VectorKeyframeTrack(pod.uuid + '.position', frames, pos))
  grip(drone, pod ? 1 : 0)
  return [new T.AnimationClip('Capture', 4, tracks)]
}
async function save(name, root, animations = []) {
  root.userData = { bow: '-X', up: '+Y', project: 'Orbital Vanguard', source: 'src/sol/rescueModel.js' }
  const metal = new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.26, roughness: 0.54 })
  const light = new T.MeshBasicMaterial({ vertexColors: true })
  metal.name = 'Alloy'
  light.name = 'Navigation lights'
  let meshes = 0,
    triangles = 0
  root.traverse((o) => {
    if (!o.isMesh) return
    o.material = o.material.isMeshBasicMaterial ? light : metal
    o.name = o.parent.name + ' · ' + o.material.name
    assert(o.geometry.attributes.color)
    triangles += o.geometry.index.count / 3
    meshes++
  })
  const dims = new T.Box3()
    .setFromObject(root, true)
    .getSize(new T.Vector3())
    .toArray()
    .map((n) => +n.toFixed(5))
  const bytes = Buffer.from(
    await new GLTFExporter().parseAsync(root, { binary: true, trs: true, animations }),
  )
  assert.equal(bytes.readUInt32LE(8), bytes.length)
  writeFileSync(join(out, name + '.glb'), bytes)
  report.assets.push({
    name,
    meshes,
    triangles,
    dims,
    tracks: animations[0]?.tracks.length || 0,
    bytes: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
  })
}
await save('Kite', capsuleModel())
const ibis = tenderModel()
await save('Ibis', ibis, clip(ibis))
const root = new T.Group(),
  drone = tenderModel(),
  pod = capsuleModel()
root.name = 'Ibis and Kite'
root.add(drone, pod)
pod.position.x = -contact
await save('Capture', root, clip(drone, pod))
writeFileSync(join(out, 'models.json'), JSON.stringify(report, null, 2) + '\n')
console.log(report)
