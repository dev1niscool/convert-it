import {
  BufferGeometry,
  Float32BufferAttribute,
  LoadingManager,
  Mesh,
  MeshStandardMaterial,
  Scene,
  Vector3,
} from './vendor/three/three.core.js'
import { strToU8, zipSync } from './vendor/fflate.js'

const fail = () => {
  throw Error('Use a self-contained, uncompressed triangle model with up to 500,000 faces.')
}
function offGeometry(data) {
  const parts = data
    .replace(/#[^\n]*/g, '')
    .trim()
    .split(/\s+/)
  if (parts[0] !== 'OFF') fail()
  const count = Number(parts[1]),
    faces = Number(parts[2])
  if (
    count < 3 ||
    faces < 1 ||
    count > 1500000 ||
    faces > 500000 ||
    !Number.isSafeInteger(count) ||
    !Number.isSafeInteger(faces)
  )
    fail()
  const positions = parts.slice(4, 4 + 3 * count).map(Number)
  let cursor = 4 + positions.length
  const index = []
  for (let i = 0; i < faces; ++i) {
    const size = Number(parts[cursor++])
    if (
      !Number.isInteger(size) ||
      size < 3 ||
      size > parts.length - cursor ||
      index.length + 3 * (size - 2) > 1500000
    )
      fail()
    for (let n = 1; n < size - 1; ++n)
      index.push(Number(parts[cursor]), Number(parts[cursor + n]), Number(parts[cursor + n + 1]))
    cursor += size
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geo.setIndex(index)
  return geo
}

async function load({ file, ext }) {
  const manager = new LoadingManager()
  // All model data must be local. Embedded glTF buffer data is the only URI
  // a reader may resolve. Never follow model URLs or import sidecar scripts.
  manager.setURLModifier((url) => {
    if (!/^data:application\/(octet-stream|gltf-buffer);base64,/i.test(url))
      throw Error('External model resources are disabled.')
    return url
  })
  const asMesh = (geometry) => new Mesh(geometry)
  if (ext === 'off') return asMesh(offGeometry(await file.text()))
  if (ext === 'obj') {
    const { OBJLoader } = await import('./vendor/three/loaders/OBJLoader.js')
    return new OBJLoader(manager).parse(await file.text())
  }
  const data = await file.arrayBuffer()
  if (ext === 'gltf' || ext === 'glb') {
    const { GLTFLoader } = await import('./vendor/three/loaders/GLTFLoader.js')
    return (await new GLTFLoader(manager).parseAsync(data, '')).scene
  }
  if (ext === 'stl') {
    const { STLLoader } = await import('./vendor/three/loaders/STLLoader.js')
    return asMesh(new STLLoader(manager).parse(data))
  }
  if (ext === 'ply') {
    const { PLYLoader } = await import('./vendor/three/loaders/PLYLoader.js')
    const geometry = new PLYLoader(manager).parse(data)
    if (!geometry.index) fail()
    return asMesh(geometry)
  }
  if (ext === 'fbx') {
    const { FBXLoader } = await import('./vendor/three/loaders/FBXLoader.js')
    return new FBXLoader(manager).parse(data, '')
  }
  if (ext === '3ds') {
    const { TDSLoader } = await import('./vendor/three/loaders/TDSLoader.js')
    return new TDSLoader(manager).parse(data, '')
  }
  if (ext === 'md2') {
    const { MD2Loader } = await import('./vendor/three/loaders/MD2Loader.js')
    return asMesh(new MD2Loader(manager).parse(data))
  }
  if (ext === 'vox') {
    const { VOXLoader, buildMesh } = await import('./vendor/three/loaders/VOXLoader.js')
    const result = new VOXLoader(manager).parse(data)
    return result.scene || buildMesh(result.chunks[0])
  }
  fail()
}

// Bake each mesh's world transform into a clean, static geometry. Discard
// names, custom payloads, animation, cameras, user data and external textures.
function flatten(root) {
  root.updateMatrixWorld(true)
  const points = [],
    faces = [],
    vector = new Vector3()
  root.traverse((node) => {
    if (!node.isMesh) return
    const pos = node.geometry.attributes.position
    const indices = node.geometry.index
    if (!pos) fail()
    const length = indices ? indices.count : pos.count
    if (
      !pos.count ||
      length % 3 ||
      length + faces.length > 1500000 ||
      points.length + 3 * pos.count > 4500000
    )
      fail()
    const offset = points.length / 3
    for (let i = 0; i < pos.count; i++) {
      vector.fromBufferAttribute(pos, i).applyMatrix4(node.matrixWorld)
      if (![vector.x, vector.y, vector.z].every((n) => Number.isFinite(n) && Math.abs(n) < 1e15))
        fail()
      points.push(vector.x, vector.y, vector.z)
    }
    const mirrored = node.matrixWorld.determinant() < 0
    for (let i = 0; i < length; i += 3) {
      for (const d of mirrored ? [0, 2, 1] : [0, 1, 2]) {
        const v = indices ? indices.getX(i + d) : i + d
        if (!Number.isSafeInteger(v) || v < 0 || v >= pos.count) fail()
        faces.push(offset + v)
      }
    }
  })
  if (!faces.length) fail()
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3))
  geometry.setIndex(faces)
  geometry.computeVertexNormals()
  const scene = new Scene()
  scene.add(new Mesh(geometry, new MeshStandardMaterial({ color: 0xcccccc })))
  return { scene, points, faces }
}

const triples = (array, name) => {
  const values = []
  for (let i = 0; i < array.length; i += 3) values.push(name(array[i], array[i + 1], array[i + 2]))
  return values.join('\n')
}
const coords = (a, b, c) => a + ' ' + b + ' ' + c
function customMesh(to, p, f) {
  if (f.length > 600000 || p.length > 1800000)
    throw Error('For large meshes, export as a binary STL or GLB.')
  const vertices = () => triples(p, coords)
  const triangles = () => triples(f, coords)
  if (to === 'off')
    return (
      'OFF\n' +
      p.length / 3 +
      ' ' +
      f.length / 3 +
      ' 0\n' +
      vertices() +
      '\n' +
      triples(f, (a, b, c) => '3 ' + coords(a, b, c)) +
      '\n'
    )
  if (to === 'xyz') return vertices() + '\n'
  if (to === 'wrl')
    return (
      '#VRML V2.0 utf8\nShape { geometry IndexedFaceSet { coord Coordinate { point [\n' +
      vertices() +
      '\n] } coordIndex [\n' +
      triples(f, (a, b, c) => coords(a, b, c) + ' -1') +
      '\n] } }\n'
    )
  const header = '<?xml version="1.0" encoding="UTF-8"?>\n'
  if (to === 'amf') {
    const vs = triples(
      p,
      (x, y, z) =>
        '<vertex><coordinates><x>' +
        x +
        '</x><y>' +
        y +
        '</y><z>' +
        z +
        '</z></coordinates></vertex>',
    )
    const fs = triples(
      f,
      (a, b, c) => '<triangle><v1>' + a + '</v1><v2>' + b + '</v2><v3>' + c + '</v3></triangle>',
    )
    return (
      header +
      '<amf unit="millimeter" version="1.1"><object id="1"><mesh><vertices>' +
      vs +
      '</vertices><volume>' +
      fs +
      '</volume></mesh></object></amf>'
    )
  }
  if (to === '3mf') {
    const vs = triples(p, (x, y, z) => '<vertex x="' + x + '" y="' + y + '" z="' + z + '"/>')
    const fs = triples(f, (a, b, c) => '<triangle v1="' + a + '" v2="' + b + '" v3="' + c + '"/>')
    const model =
      header +
      '<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources><object id="1" type="model"><mesh><vertices>' +
      vs +
      '</vertices><triangles>' +
      fs +
      '</triangles></mesh></object></resources><build><item objectid="1"/></build></model>'
    return zipSync({
      '[Content_Types].xml': strToU8(
        header +
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>',
      ),
      '_rels/.rels': strToU8(
        header +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rel1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel" Target="/3D/3dmodel.model"/></Relationships>',
      ),
      '3D/3dmodel.model': strToU8(model),
    })
  }
  if (to === 'dae') {
    const time = new Date().toISOString()
    return (
      header +
      '<COLLADA xmlns="http://www.collada.org/2005/11/COLLADASchema" version="1.4.1"><asset><created>' +
      time +
      '</created><modified>' +
      time +
      '</modified><up_axis>Y_UP</up_axis></asset><library_geometries><geometry id="model"><mesh><source id="coords"><float_array id="values" count="' +
      p.length +
      '">' +
      vertices() +
      '</float_array><technique_common><accessor source="#values" count="' +
      p.length / 3 +
      '" stride="3"><param name="X" type="float"/><param name="Y" type="float"/><param name="Z" type="float"/></accessor></technique_common></source><vertices id="positions"><input semantic="POSITION" source="#coords"/></vertices><triangles count="' +
      f.length / 3 +
      '"><input semantic="VERTEX" source="#positions" offset="0"/><p>' +
      triangles() +
      '</p></triangles></mesh></geometry></library_geometries><library_visual_scenes><visual_scene id="Scene"><node><instance_geometry url="#model"/></node></visual_scene></library_visual_scenes><scene><instance_visual_scene url="#Scene"/></scene></COLLADA>'
    )
  }
  fail()
}

async function save({ scene, points, faces }, to) {
  if (to === 'obj') {
    const { OBJExporter } = await import('./vendor/three/exporters/OBJExporter.js')
    return new OBJExporter().parse(scene)
  }
  if (to === 'stl') {
    const { STLExporter } = await import('./vendor/three/exporters/STLExporter.js')
    return new STLExporter().parse(scene, { binary: true })
  }
  if (to === 'ply') {
    const { PLYExporter } = await import('./vendor/three/exporters/PLYExporter.js')
    return new PLYExporter().parse(scene, null, { binary: true, littleEndian: true })
  }
  if (to === 'gltf' || to === 'glb') {
    const { GLTFExporter } = await import('./vendor/three/exporters/GLTFExporter.js')
    const output = await new GLTFExporter().parseAsync(scene, { binary: to === 'glb' })
    return to === 'glb' ? output : JSON.stringify(output)
  }
  if (to === 'usdz') {
    const { USDZExporter } = await import('./vendor/three/exporters/USDZExporter.js')
    return new USDZExporter().parseAsync(scene)
  }
  return customMesh(to, points, faces)
}

export async function convertMesh(job) {
  let mesh
  try {
    mesh = flatten(await load(job))
  } catch {
    fail()
  }
  postMessage({ progress: 0.5 })
  const bytes = await save(mesh, job.to)
  return new Blob([bytes], { type: 'application/octet-stream' })
}
