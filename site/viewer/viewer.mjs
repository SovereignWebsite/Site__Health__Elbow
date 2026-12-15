// The elbow viewer: the right humerus, radius, ulna and hand (BodyParts3D 4.0) on a four-joint rig (elbow_flex,
// pro_sup, wrist_flex, wrist_dev) measured from the bones by tools/elbow/build.py, with the muscles of the lateral
// and medial epicondyles shown at rest, and straight-line stand-ins for ECRB, FCR and pronator teres that follow the
// pose. Everything runs in the browser; nothing is stored.
import * as THREE from '../assets/vendor/three/0.180.0/three.module.min.js';

const MODEL = '../assets/models/elbow-right.json';
const H3 = '../data/h3/series-0p36-0p25-100.json';
const H3_SLOW = 20;
const RAJAGOPAL_PS_OFFSET = -90;
const $ = (id) => document.getElementById(id);
const status = $('status'), picked = $('picked');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const JOINTS = { elbow_flex: 'flex', pro_sup: 'ps', wrist_flex: 'wf', wrist_dev: 'wd' }; // joint -> slider id
const range = (id) => [+$(id).min, +$(id).max];

// Draw the shaded everyday band under each slider that has one.
for (const f of document.querySelectorAll('.band-fill')) {
  const min = +f.dataset.min, span = +f.dataset.max - min;
  f.style.left = `${((+f.dataset.from - min) / span) * 100}%`;
  f.style.right = `${100 - ((+f.dataset.to - min) / span) * 100}%`;
}

const canvas = $('stage');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x20211e);
const camera = new THREE.PerspectiveCamera(35, 1, 0.005, 5);
scene.add(new THREE.HemisphereLight(0xfffbf0, 0x3a3a36, 1.6));
const key = new THREE.DirectionalLight(0xffffff, 1.6);
key.position.set(0.6, 1, 1.2);
scene.add(key);
const fill = new THREE.DirectionalLight(0xffffff, 0.5);
fill.position.set(-1, -0.3, -0.8);
scene.add(fill);

// Rig: humerus fixed; flex pivot at the origin (the elbow flexion centre); radius pivot at the radial head; hand pivot
// at the wrist centre, on the radius.
const flexPivot = new THREE.Group();
const radiusPivot = new THREE.Group();
const handPivot = new THREE.Group();
scene.add(flexPivot);
flexPivot.add(radiusPivot);
radiusPivot.add(handPivot);
const muscleGroup = new THREE.Group();
scene.add(muscleGroup);

let rig = null;
const meshes = {};
const pose = { elbow_flex: 0, pro_sup: 0, wrist_flex: 0, wrist_dev: 0 };
const show = { lateral: false, medial: false };
const lines = [];

function geometry(part, shift) {
  const g = new THREE.BufferGeometry();
  const p = new Float32Array(part.positions.length);
  for (let i = 0; i < p.length; i += 3) {
    p[i] = part.positions[i] * part.scale - shift[0];
    p[i + 1] = part.positions[i + 1] * part.scale - shift[1];
    p[i + 2] = part.positions[i + 2] * part.scale - shift[2];
  }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setIndex(part.indices);
  g.computeVertexNormals();
  return g;
}

const colours = { humerus: 0xe8dfcc, ulna: 0xd9cfb6, radius: 0xcfdcc8, hand: 0xe2d8c3 };
const names = { humerus: 'Right humerus (upper arm bone)', ulna: 'Right ulna (forearm, little-finger side)', radius: 'Right radius (forearm, thumb side)' };
const muscleColour = { lateral: 0xd9735a, medial: 0x5a8fd9, ECRB: 0xff9a3c };
const lineColour = { ECRB: 0xff9a3c, FCR: 0x7fb3ff, 'pronator teres (humeral head)': 0xb48cff };

// Muscles are drawn as the archive has them, at the rest pose; they cannot bend, so they show only while every
// joint is at rest.
const atRest = () => rig && Object.keys(JOINTS).every((j) => Math.abs(pose[j] - rig.rest[j]) < 0.5);
function updateMuscles() {
  const rest = atRest();
  for (const m of muscleGroup.children) m.visible = rest && show[m.userData.group];
  const any = show.lateral || show.medial;
  $('muscle-note').textContent = any && !rest ? 'The muscles show only in the pose as scanned (they cannot bend here). Press "The model as scanned" to see them again.' : '';
}

// Lines from each origin (on the humerus), through a via point on the distal radius where the tendon crosses the
// wrist, to each insertion (on the hand or radius), with their length against the pose as scanned. A geometric stand-in for muscle-tendon length, not a muscle model.
const wp = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
function updateLines() {
  for (const l of lines) {
    const pos = l.line.geometry.attributes.position;
    let len = 0;
    l.points.forEach((m, k) => {
      m.getWorldPosition(wp[k]);
      pos.setXYZ(k, wp[k].x, wp[k].y, wp[k].z);
      if (k) len += wp[k].distanceTo(wp[k - 1]);
    });
    pos.needsUpdate = true;
    if (l.rest === null) l.rest = len;
    const pct = (len / l.rest - 1) * 100;
    l.out.textContent = `${(len * 1000).toFixed(0)} mm, ${pct >= 0 ? '+' : ''}${pct.toFixed(1)}% against the model as scanned`;
  }
}

// The rest pose is the bones as scanned; a pose is applied as a turn away from it.
export function setPose(p) {
  if (!rig) return;
  const deg = THREE.MathUtils.degToRad;
  for (const [j, id] of Object.entries(JOINTS)) {
    if (!Number.isFinite(p[j])) continue;
    const [lo, hi] = range(id);
    pose[j] = Math.max(lo, Math.min(hi, p[j]));
    $(id).value = Math.round(pose[j]);
    $(`${id}-out`).textContent = pose[j].toFixed(0);
  }
  flexPivot.quaternion.setFromAxisAngle(rig.axes.elbow_flex, deg(pose.elbow_flex - rig.rest.elbow_flex));
  radiusPivot.quaternion.setFromAxisAngle(rig.axes.pro_sup, deg(pose.pro_sup - rig.rest.pro_sup));
  const qf = new THREE.Quaternion().setFromAxisAngle(rig.axes.wrist_flex, deg(pose.wrist_flex - rig.rest.wrist_flex));
  const qd = new THREE.Quaternion().setFromAxisAngle(rig.axes.wrist_dev, deg(pose.wrist_dev - rig.rest.wrist_dev));
  handPivot.quaternion.copy(qf).multiply(qd); // deviation about the hand's own axis, then flexion
  scene.updateMatrixWorld(true);
  updateLines();
  updateMuscles();
}
const restPose = () => ({ ...rig.rest });

// Orbit: drag to turn about the elbow, wheel or pinch to zoom. No library.
const orbit = { yaw: 0, pitch: 0, dist: 0.5, target: new THREE.Vector3(0, -0.04, 0.01) };
function placeCamera() {
  const cp = Math.cos(orbit.pitch);
  camera.position.set(
    orbit.target.x + orbit.dist * cp * Math.sin(orbit.yaw),
    orbit.target.y + orbit.dist * Math.sin(orbit.pitch),
    orbit.target.z + orbit.dist * cp * Math.cos(orbit.yaw));
  camera.lookAt(orbit.target);
  render();
}
const views = {
  front: { yaw: 0, pitch: 0.05, dist: 0.95, y: -0.13 },
  side: { yaw: -Math.PI / 2, pitch: 0.05, dist: 0.95, y: -0.13 },
  medial: { yaw: Math.PI / 2, pitch: 0.05, dist: 0.95, y: -0.13 },
  along: { yaw: 0, pitch: -1.45, dist: 0.5, y: 0 },
  close: { yaw: -0.6, pitch: 0.25, dist: 0.18, y: 0 },
};
function setView(name) {
  const v = views[name];
  Object.assign(orbit, { yaw: v.yaw, pitch: v.pitch, dist: v.dist });
  orbit.target.set(0, v.y, 0.01);
  if (name === 'along' && rig) {
    // Look up the forearm from beyond the wrist, whatever the elbow's bend: the wrist's direction from the elbow.
    flexPivot.updateMatrixWorld(true);
    const d = new THREE.Vector3(...rig.wrist).applyMatrix4(flexPivot.matrixWorld).normalize();
    orbit.yaw = Math.atan2(d.x, d.z);
    orbit.pitch = Math.asin(Math.max(-0.999, Math.min(0.999, d.y)));
    orbit.target.set(0, 0, 0);
  }
  for (const b of document.querySelectorAll('[data-view]')) b.setAttribute('aria-pressed', String(b.dataset.view === name));
  placeCamera();
}

const pointers = new Map();
let dragged = 0, pinch = 0;
// Pinch distance is measured afresh whenever the number of pointers changes (review EL-3).
const setPointer = (id, xy) => { const n = pointers.size; if (xy) pointers.set(id, xy); else pointers.delete(id); if (pointers.size !== n) pinch = 0; };
canvas.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' && e.button !== 0) return; // left button only (EL-7)
  canvas.setPointerCapture(e.pointerId);
  setPointer(e.pointerId, [e.clientX, e.clientY]);
  if (pointers.size === 1) dragged = 0;
});
canvas.addEventListener('pointermove', (e) => {
  if (!pointers.has(e.pointerId)) return;
  if (e.pointerType === 'mouse' && e.buttons === 0) { setPointer(e.pointerId, null); return; } // a lost release (EL-2)
  if (pointers.size > 2) return; // three or more fingers: ignore (EL-3)
  const [x, y] = pointers.get(e.pointerId);
  pointers.set(e.pointerId, [e.clientX, e.clientY]);
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (pinch && d) orbit.dist = Math.max(0.08, Math.min(1.5, orbit.dist * pinch / d));
    pinch = d; dragged += 10;
  } else {
    orbit.yaw -= (e.clientX - x) * 0.008;
    orbit.pitch = Math.max(-1.5, Math.min(1.5, orbit.pitch + (e.clientY - y) * 0.008));
    dragged += Math.abs(e.clientX - x) + Math.abs(e.clientY - y);
  }
  placeCamera();
});
const lift = (e) => setPointer(e.pointerId, null);
canvas.addEventListener('pointerup', (e) => { if (dragged < 6 && pointers.size === 1 && pointers.has(e.pointerId)) pick(e); lift(e); });
canvas.addEventListener('pointercancel', lift);
canvas.addEventListener('lostpointercapture', lift); // EL-2
canvas.addEventListener('wheel', (e) => { e.preventDefault(); orbit.dist = Math.max(0.08, Math.min(1.5, orbit.dist * Math.exp(e.deltaY * 0.001))); placeCamera(); }, { passive: false });

// Click or tap a bone or a muscle to name it.
const ray = new THREE.Raycaster();
function pick(e) {
  const r = canvas.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
  const targets = [...Object.values(meshes), ...muscleGroup.children.filter((m) => m.visible)];
  const hit = ray.intersectObjects(targets)[0];
  for (const m of targets) m.material.emissive.setHex(0x000000);
  if (!hit) { picked.textContent = 'Nothing picked.'; render(); return; }
  hit.object.material.emissive.setHex(0x2f4a3a);
  const u = hit.object.userData;
  picked.textContent = `${u.label}: ${u.fma}, BodyParts3D ${u.id}`;
  render();
}

function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * renderer.getPixelRatio()) || canvas.height !== Math.round(h * renderer.getPixelRatio())) {
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
}
function render() { resize(); renderer.render(scene, camera); }
window.addEventListener('resize', render);

// The H3 stroke (synthetic), slowed down. Rajagopal2016's pro_sup_r is 0 at full supination and 90 at neutral
// (cl-1.health.simulation, checked in OpenSim 4.6, 15 Dec 2026), so this rig's pro_sup = pro_sup_r - 90. The v0.1
// series has no wrist sign convention agreed yet, so the wrist is held as scanned.
let series = null, playing = 0;
async function playH3() {
  const note = $('h3-note');
  try {
    series = series || await (await fetch(H3, { credentials: 'omit' })).json();
  } catch { note.textContent = 'The stroke file did not load.'; return; }
  const s = series.series.baseline, samples = s.samples, T = s.duration_s;
  note.textContent = `${series.label} Baseline case, ${(T * 1000).toFixed(0)} ms, shown ${H3_SLOW} times slower. The forearm turns from full supination (-90 here) to 30 degrees short of thumb up (-30): it never pronates. The wrist is held as scanned until the next series.`;
  const at = (t) => {
    let i = samples.findIndex((x) => x.t >= t);
    if (i <= 0) return samples[i < 0 ? samples.length - 1 : 0];
    const a = samples[i - 1], b = samples[i], k = (t - a.t) / (b.t - a.t);
    return { elbow_flex_r: a.elbow_flex_r + k * (b.elbow_flex_r - a.elbow_flex_r), pro_sup_r: a.pro_sup_r + k * (b.pro_sup_r - a.pro_sup_r) };
  };
  const toPose = (x) => ({ elbow_flex: x.elbow_flex_r, pro_sup: x.pro_sup_r + RAJAGOPAL_PS_OFFSET, wrist_flex: rig.rest.wrist_flex, wrist_dev: rig.rest.wrist_dev });
  if (reduceMotion) { setPose(toPose(samples.at(-1))); render(); return; }
  const id = ++playing, start = performance.now();
  const step = (now) => {
    if (id !== playing) return;
    const t = Math.min(T, ((now - start) / 1000) / H3_SLOW);
    setPose(toPose(at(t)));
    render();
    if (t < T) requestAnimationFrame(step);
  };
  setPose(toPose(samples[0]));
  requestAnimationFrame(step);
}

// Preset: the position that stretches the ECRB line (elbow straight, forearm pronated, wrist flexed), the position
// described in the sources on this page. Each value is clamped to its slider.
const STRETCH = { elbow_flex: 0, pro_sup: 90, wrist_flex: 70, wrist_dev: 0 };

async function main() {
  let data;
  try {
    data = await (await fetch(MODEL, { credentials: 'omit' })).json();
  } catch { status.textContent = 'The bones did not load. Try reloading the page.'; return; }
  const r = data.rig;
  const radiusOrigin = r.pro_sup.origin, wristOrigin = r.wrist_flex.origin;
  const v = (a) => new THREE.Vector3(...a).normalize();
  rig = {
    axes: { elbow_flex: v(r.elbow_flex.axis), pro_sup: v(r.pro_sup.axis), wrist_flex: v(r.wrist_flex.axis), wrist_dev: v(r.wrist_dev.axis) },
    rest: { elbow_flex: r.elbow_flex.rest_deg, pro_sup: r.pro_sup.rest_deg, wrist_flex: r.wrist_flex.rest_deg, wrist_dev: r.wrist_dev.rest_deg },
    wrist: r.landmarks.ulnar_head,
  };
  radiusPivot.position.set(...radiusOrigin);
  handPivot.position.set(wristOrigin[0] - radiusOrigin[0], wristOrigin[1] - radiusOrigin[1], wristOrigin[2] - radiusOrigin[2]);
  const material = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.75, metalness: 0 });
  for (const [name, bone] of Object.entries(data.bones)) {
    const shift = name === 'radius' ? radiusOrigin : [0, 0, 0];
    const m = new THREE.Mesh(geometry(bone, shift), material(colours[name]));
    m.userData = { label: names[name], fma: bone.fma, id: bone.id };
    meshes[name] = m;
    (name === 'humerus' ? scene : name === 'ulna' ? flexPivot : radiusPivot).add(m);
  }
  for (const [name, bone] of Object.entries(data.hand)) {
    const m = new THREE.Mesh(geometry(bone, wristOrigin), material(colours.hand));
    m.userData = { label: `Right ${name}`, fma: bone.fma, id: bone.id };
    meshes[`hand:${name}`] = m;
    handPivot.add(m);
  }
  for (const [name, mu] of Object.entries(data.muscles)) {
    for (const part of mu.parts) {
      const mat = new THREE.MeshStandardMaterial({ color: muscleColour[name] || muscleColour[mu.group], roughness: 0.6, transparent: true, opacity: name === 'ECRB' ? 0.9 : 0.55, depthWrite: false });
      const m = new THREE.Mesh(geometry(part, [0, 0, 0]), mat);
      m.userData = { label: part.label, fma: part.fma, id: part.id, group: mu.group };
      m.visible = false;
      muscleGroup.add(m);
    }
  }
  const segment = { humerus: scene, ulna: flexPivot, radius: radiusPivot, hand: handPivot };
  const segOrigin = { humerus: [0, 0, 0], ulna: [0, 0, 0], radius: radiusOrigin, hand: wristOrigin };
  const marker = (seg, p) => { const o = new THREE.Object3D(); o.position.set(p[0] - segOrigin[seg][0], p[1] - segOrigin[seg][1], p[2] - segOrigin[seg][2]); segment[seg].add(o); return o; };
  for (const [name, l] of Object.entries(r.lines)) {
    const points = [marker(l.origin_segment, l.origin)];
    if (l.via) points.push(marker(l.via_segment, l.via));
    points.push(marker(l.insertion_segment, l.insertion));
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(points.length * 3), 3));
    const line = new THREE.Line(g, new THREE.LineBasicMaterial({ color: lineColour[name], depthTest: false }));
    line.renderOrder = 2; line.frustumCulled = false;
    scene.add(line);
    lines.push({ name, line, points, rest: null, out: $(`line-${name.split(' ')[0].toLowerCase()}`) });
  }
  const c = r.carrying_angle_deg;
  const deg1 = `${Math.abs(c).toFixed(0)} degree${Math.abs(c) >= 1.5 ? 's' : ''}`;
  $('carry').textContent = c < 0 ? `about ${deg1} the other way: the forearm angles very slightly towards the body (varus), not away from it` : `about ${deg1} (valgus)`;
  status.textContent = '';
  for (const b of document.querySelectorAll('[data-view]')) b.addEventListener('click', () => setView(b.dataset.view));
  for (const [j, id] of Object.entries(JOINTS)) $(id).addEventListener('input', (e) => { playing++; setPose({ [j]: +e.target.value }); render(); });
  $('rest').addEventListener('click', () => { playing++; setPose(restPose()); render(); });
  $('stretch').addEventListener('click', () => { playing++; setPose(STRETCH); render(); });
  for (const b of document.querySelectorAll('[data-muscles]')) {
    b.addEventListener('click', () => {
      const g = b.dataset.muscles;
      show[g] = !show[g];
      b.setAttribute('aria-pressed', String(show[g]));
      if (show[g] && !atRest()) { playing++; setPose(restPose()); }
      updateMuscles(); render();
    });
  }
  $('h3').addEventListener('click', playH3);
  setPose(restPose());
  setView('front');
}
main();
