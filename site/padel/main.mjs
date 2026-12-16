import * as THREE from '../assets/vendor/three/0.180.0/three.module.min.js'
import { jointQuaternions } from '../viewer/pose.mjs'
function geometry(part, shift) {
  const g = new THREE.BufferGeometry()
  const p = new Float32Array(part.positions.length)
  for (let i = 0; i < p.length; i += 3) {
    p[i] = part.positions[i] * part.scale - shift[0]
    p[i + 1] = part.positions[i + 1] * part.scale - shift[1]
    p[i + 2] = part.positions[i + 2] * part.scale - shift[2]
  }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3))
  g.setIndex(part.indices)
  g.computeVertexNormals()
  return g
}
const T = THREE,
  $ = (id) => document.getElementById(id)
const [data, arm, shoulder] = await Promise.all(
  [
    '../assets/models/elbow-right.json',
    '../data/h3/series-0p36-0p25-100.json',
    '../data/h3/series-shoulder-0p36-0p25-100.json',
  ].map(async (u) => (await fetch(u)).json()),
)
let yaw = 0.45,
  index = 0
function panel(key, el) {
  const canvas = el.querySelector('canvas'),
    renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true }),
    camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 10),
    scene = new T.Scene()
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  scene.add(new T.HemisphereLight(0xffffee, 0xa9ceff, 2))
  const light = new T.DirectionalLight(0xffeedd, 2)
  light.position.set(1, 2, 2)
  scene.add(light)
  function group(parent) {
    const g = new T.Group()
    parent.add(g)
    return g
  }
  const root = group(scene),
    base = group(root),
    flexPivot = group(base),
    radiusPivot = group(flexPivot),
    handPivot = group(radiusPivot)
  const meshes = {},
    colours = {
      humerus: 0xffe4b8,
      ulna: 0xffe4b8,
      radius: key === 'baseline' ? 0x51ebcb : 0xff9966,
      hand: 0xffe4b8,
    },
    names = {}
  let rig
  const r = data.rig
  const radiusOrigin = r.pro_sup.origin,
    wristOrigin = r.wrist_flex.origin
  rig = {
    axes: {
      elbow_flex: r.elbow_flex.axis,
      pro_sup: r.pro_sup.axis,
      wrist_flex: r.wrist_flex.axis,
      wrist_dev: r.wrist_dev.axis,
    },
    rest: {
      elbow_flex: r.elbow_flex.rest_deg,
      pro_sup: r.pro_sup.rest_deg,
      wrist_flex: r.wrist_flex.rest_deg,
      wrist_dev: r.wrist_dev.rest_deg,
    },
    wrist: r.landmarks.ulnar_head,
  }
  radiusPivot.position.set(...radiusOrigin)
  handPivot.position.set(
    wristOrigin[0] - radiusOrigin[0],
    wristOrigin[1] - radiusOrigin[1],
    wristOrigin[2] - radiusOrigin[2],
  )
  const material = (c) =>
    new THREE.MeshStandardMaterial({ color: c, roughness: 0.75, metalness: 0 })
  for (const [name, bone] of Object.entries(data.bones)) {
    const shift = name === 'radius' ? radiusOrigin : [0, 0, 0]
    const m = new THREE.Mesh(geometry(bone, shift), material(colours[name]))
    m.userData = { label: names[name], fma: bone.fma, id: bone.id }
    meshes[name] = m
    ;(name === 'humerus'
      ? base
      : name === 'ulna'
        ? flexPivot
        : radiusPivot
    ).add(m)
  }
  for (const [name, bone] of Object.entries(data.hand)) {
    const m = new THREE.Mesh(
      geometry(bone, wristOrigin),
      material(colours.hand),
    )
    m.userData = { label: `Right ${name}`, fma: bone.fma, id: bone.id }
    meshes[`hand:${name}`] = m
    handPivot.add(m)
  }
  base.position.set(...r.landmarks.humeral_head_region).negate()
  let x
  canvas.onpointerdown = (e) => {
    x = e.clientX
    canvas.setPointerCapture(e.pointerId)
  }
  canvas.onpointermove = (e) => {
    if (canvas.hasPointerCapture(e.pointerId)) {
      yaw -= (e.clientX - x) * 0.01
      x = e.clientX
      show(index)
    }
  }
  new ResizeObserver(() => {
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false)
    show(index)
  }).observe(canvas)
  return (i) => {
    const a = arm.series[key].samples[i],
      b = shoulder.series[key].samples[i]
    if (Math.abs(a.t - b.t) > 0.00001 || a.arm_rot_r !== b.arm_rot_r)
      throw Error('Unpaired H3 samples')
    const q = jointQuaternions(rig, {
      elbow_flex: a.elbow_flex_r,
      pro_sup: a.pro_sup_r - 90,
      wrist_flex: a.wrist_flex_r,
      wrist_dev: rig.rest.wrist_dev,
    })
    flexPivot.quaternion.set(...q.elbow)
    radiusPivot.quaternion.set(...q.radius)
    handPivot.quaternion.set(...q.hand)
    const rad = Math.PI / 180
    root.rotation.set(0, b.arm_flex_r * rad, b.arm_add_r * rad, 'YZX')
    root.rotateY(b.arm_rot_r * rad)
    const w = canvas.clientWidth / canvas.clientHeight,
      h = 0.49 * Math.max(1, 1 / w)
    Object.assign(camera, { left: -w * h, right: w * h, top: h, bottom: -h })
    camera.updateProjectionMatrix()
    camera.position.set(-0.3 + 2 * Math.sin(yaw), 0.54, 2 * Math.cos(yaw))
    camera.lookAt(-0.3, 0.16, 0.12)
    renderer.render(scene, camera)
    el.querySelector('output').textContent =
      (a.t * 1000).toFixed(1) +
      ' ms · Elbow ' +
      a.elbow_flex_r.toFixed(0) +
      '°\nShoulder rotation ' +
      b.arm_rot_r.toFixed(1) +
      '°\nElbow varus ' +
      a.elbow_varus_Nm.toFixed(1) +
      ' N m\nShoulder rotation moment ' +
      b.shoulder_rot_Nm.toFixed(1) +
      ' N m'
  }
}
const render = ['baseline', 'reduced_er'].map((k, i) =>
  panel(k, document.querySelectorAll('section')[i]),
)
function show(i) {
  index = i
  $('time').value = i
  $('stamp').textContent = Math.round((i / 60) * 100) + '%'
  render.forEach((f) => f(i))
}
let frame
function pause() {
  cancelAnimationFrame(frame)
  frame = null
  $('play').textContent = 'Play'
}
$('time').oninput = (e) => {
  pause()
  show(+e.target.value)
}
$('play').onclick = () => {
  if (frame) return pause()
  const start = performance.now() - (index % 60) * 50
  $('play').textContent = 'Pause'
  function tick() {
    show(Math.min(60, Math.floor((performance.now() - start) / 50)))
    if (index === 60) pause()
    else frame = requestAnimationFrame(tick)
  }
  tick()
}
show(0)
$('play').disabled = false
