// The elbow viewer: the right humerus, radius and ulna (BodyParts3D 4.0) on a two-joint rig, elbow_flex and
// pro_sup, measured from the bones by tools/elbow/build.py. Everything runs in the browser; nothing is stored.
import * as THREE from '../assets/vendor/three/0.180.0/three.module.min.js';

const MODEL = '../assets/models/elbow-right.json';
const H3 = '../data/h3/series-0p36-0p25-100.json';
const H3_SLOW = 20;
const RAJAGOPAL_PS_OFFSET = -90;
const $ = (id) => document.getElementById(id);
const status = $('status'), picked = $('picked');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Draw the shaded everyday band under each slider.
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

// Rig: humerus fixed; flex pivot at the origin (the elbow flexion centre); radius pivot at the radial head.
const flexPivot = new THREE.Group();
const radiusPivot = new THREE.Group();
scene.add(flexPivot);
flexPivot.add(radiusPivot);

let rig = null;
const meshes = {};
const pose = { elbow_flex: 0, pro_sup: 0 };

function geometry(bone, shift) {
  const g = new THREE.BufferGeometry();
  const p = new Float32Array(bone.positions.length);
  for (let i = 0; i < p.length; i += 3) {
    p[i] = bone.positions[i] * bone.scale - shift[0];
    p[i + 1] = bone.positions[i + 1] * bone.scale - shift[1];
    p[i + 2] = bone.positions[i + 2] * bone.scale - shift[2];
  }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setIndex(bone.indices);
  g.computeVertexNormals();
  return g;
}

const colours = { humerus: 0xe8dfcc, ulna: 0xd9cfb6, radius: 0xcfdcc8 };
const names = { humerus: 'Right humerus (upper arm bone)', ulna: 'Right ulna (forearm, little-finger side)', radius: 'Right radius (forearm, thumb side)' };

// The rest pose is the bones as scanned; a pose is applied as a turn away from it.
export function setPose(p) {
  if (!rig) return;
  if (Number.isFinite(p.elbow_flex)) pose.elbow_flex = Math.max(0, Math.min(130, p.elbow_flex));
  if (Number.isFinite(p.pro_sup)) pose.pro_sup = Math.max(-90, Math.min(90, p.pro_sup));
  const deg = THREE.MathUtils.degToRad;
  flexPivot.quaternion.setFromAxisAngle(rig.flexAxis, deg(pose.elbow_flex - rig.flexRest));
  radiusPivot.quaternion.setFromAxisAngle(rig.psAxis, deg(pose.pro_sup - rig.psRest));
  $('flex').value = Math.round(pose.elbow_flex);
  $('ps').value = Math.round(pose.pro_sup);
  $('flex-out').textContent = pose.elbow_flex.toFixed(0);
  $('ps-out').textContent = pose.pro_sup.toFixed(0);
}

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
  front: { yaw: 0, pitch: 0.05, dist: 0.62, y: -0.04 },
  side: { yaw: -Math.PI / 2, pitch: 0.05, dist: 0.62, y: -0.04 },
  medial: { yaw: Math.PI / 2, pitch: 0.05, dist: 0.62, y: -0.04 },
  along: { yaw: 0, pitch: -1.45, dist: 0.45, y: 0 },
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

// Click or tap a bone to name it.
const ray = new THREE.Raycaster();
function pick(e) {
  const r = canvas.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
  const hit = ray.intersectObjects(Object.values(meshes))[0];
  for (const m of Object.values(meshes)) m.material.emissive.setHex(0x000000);
  if (!hit) { picked.textContent = 'Nothing picked.'; render(); return; }
  const n = hit.object.name, b = rig.bones[n];
  hit.object.material.emissive.setHex(0x2f4a3a);
  picked.textContent = `${names[n]}: ${b.fma}, BodyParts3D ${b.id}`;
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
// (cl-1.health.simulation, checked in OpenSim 4.6, 15 Dec 2026), so this rig's pro_sup = pro_sup_r - 90.
let series = null, playing = 0;
async function playH3() {
  const note = $('h3-note');
  try {
    series = series || await (await fetch(H3, { credentials: 'omit' })).json();
  } catch { note.textContent = 'The stroke file did not load.'; return; }
  const s = series.series.baseline, samples = s.samples, T = s.duration_s;
  note.textContent = `${series.label} Baseline case, ${(T * 1000).toFixed(0)} ms, shown ${H3_SLOW} times slower. The forearm turns from full supination (-90 here) to 30 degrees short of thumb up (-30): it never pronates.`;
  const at = (t) => {
    let i = samples.findIndex((x) => x.t >= t);
    if (i <= 0) return samples[i < 0 ? samples.length - 1 : 0];
    const a = samples[i - 1], b = samples[i], k = (t - a.t) / (b.t - a.t);
    return { elbow_flex_r: a.elbow_flex_r + k * (b.elbow_flex_r - a.elbow_flex_r), pro_sup_r: a.pro_sup_r + k * (b.pro_sup_r - a.pro_sup_r) };
  };
  const toPose = (x) => ({ elbow_flex: x.elbow_flex_r, pro_sup: x.pro_sup_r + RAJAGOPAL_PS_OFFSET });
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

async function main() {
  let data;
  try {
    data = await (await fetch(MODEL, { credentials: 'omit' })).json();
  } catch { status.textContent = 'The bones did not load. Try reloading the page.'; return; }
  const r = data.rig;
  const radiusOrigin = r.pro_sup.origin;
  rig = {
    bones: data.bones,
    flexAxis: new THREE.Vector3(...r.elbow_flex.axis).normalize(),
    psAxis: new THREE.Vector3(...r.pro_sup.axis).normalize(),
    flexRest: r.elbow_flex.rest_deg,
    psRest: r.pro_sup.rest_deg,
    wrist: r.landmarks.ulnar_head,
  };
  radiusPivot.position.set(...radiusOrigin);
  for (const [name, bone] of Object.entries(data.bones)) {
    const shift = name === 'radius' ? radiusOrigin : [0, 0, 0];
    const m = new THREE.Mesh(geometry(bone, shift), new THREE.MeshStandardMaterial({ color: colours[name], roughness: 0.75, metalness: 0 }));
    m.name = name;
    meshes[name] = m;
    (name === 'humerus' ? scene : name === 'ulna' ? flexPivot : radiusPivot).add(m);
  }
  const c = r.carrying_angle_deg;
  const deg1 = `${Math.abs(c).toFixed(0)} degree${Math.abs(c) >= 1.5 ? 's' : ''}`;
  $('carry').textContent = c < 0 ? `about ${deg1} the other way: the forearm angles very slightly towards the body (varus), not away from it` : `about ${deg1} (valgus)`;
  status.textContent = '';
  for (const b of document.querySelectorAll('[data-view]')) b.addEventListener('click', () => setView(b.dataset.view));
  $('flex').addEventListener('input', (e) => { playing++; setPose({ elbow_flex: +e.target.value }); render(); });
  $('ps').addEventListener('input', (e) => { playing++; setPose({ pro_sup: +e.target.value }); render(); });
  $('rest').addEventListener('click', () => { playing++; setPose({ elbow_flex: rig.flexRest, pro_sup: rig.psRest }); render(); });
  $('h3').addEventListener('click', playH3);
  setPose({ elbow_flex: rig.flexRest, pro_sup: rig.psRest });
  setView('front');
}
main();
