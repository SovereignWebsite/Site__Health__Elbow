// The Elbow Lab: one 3D stage of the right arm (BodyParts3D 4.0) on the viewer's four-joint rig, with modes for
// slicing, muscle lines, a synthetic stroke, the injury sites, exercise pictures, a private pain log and a
// programmable API (window.elbow). The maths lives in ./engine/*.mjs and ../viewer/pose.mjs (pure, tested).
// The page loads only its own model and data files; what a visitor keeps in "My elbow" stays in localStorage and is
// never sent anywhere.
import * as THREE from '../assets/vendor/three/0.180.0/three.module.min.js';
import { jointQuaternions } from '../viewer/pose.mjs';
import { SEG, projectT, bytesToT, meshEnds, chainWeights, skinWeights, deform, segmentMatrices, transformPoint, invertRigid, lineT, clamp01 } from './engine/blend.mjs';
import { slabPlanes, slabCentre, keptBy } from './engine/slab.mjs';
import { step as stepLines, describe, restingShade } from './engine/muscles.mjs';
import { PRESETS, EXERCISES, sampleClip, clipDuration, h3Clip, clampJoint, RANGES } from './engine/clips.mjs';
import { checkCommands, parseCommands, runCommands, JOINTS, LAYERS } from './engine/commands.mjs';
import { PINS_KEY, LOG_KEY, cleanPin, cleanEntry, upsertEntry, readList, mergeImport, exportDocument, chartModel, segmentForPoint } from './engine/track.mjs';

const MODEL = '../assets/models/elbow-right.json';
const LAYERS_FILE = '../assets/models/elbow-layers.json';
const H3 = '../data/h3/series-0p36-0p25-100.json';
const $ = (id) => document.getElementById(id);
const all = (sel) => [...document.querySelectorAll(sel)];
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const status = $('status'), picked = $('picked'), callout = $('callout');
const SEG_NAMES = ['humerus', 'ulna', 'radius', 'hand'];
// Each mode's panel id, which is also its address: /lab/#injury opens the injury view.
const PANEL = { explore: 'explore', muscles: 'muscles', racket: 'racket', injury: 'injury', exercises: 'exercises', mine: 'my-elbow', code: 'code' };
const MODE_OF = Object.fromEntries(Object.entries(PANEL).map(([m, id]) => [id, m]));

// ---------- the stage ----------
const canvas = $('stage');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.localClippingEnabled = true;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, 1, 0.005, 5);
scene.add(new THREE.HemisphereLight(0xfffbf0, 0x3a3a36, 1.6));
const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(0.6, 1, 1.2); scene.add(key);
const fill = new THREE.DirectionalLight(0xffffff, 0.5); fill.position.set(-1, -0.3, -0.8); scene.add(fill);

const COLOURS = {
  bone: { humerus: 0xe8dfcc, ulna: 0xd9cfb6, radius: 0xcfdcc8, hand: 0xe2d8c3 },
  lateral: 0xd9735a, medial: 0x5a8fd9, ECRB: 0xff9a3c, elbow_flexor: 0xc0504d, elbow_extensor: 0xa0603d, skin: 0xe9c4a6,
  state: { lengthening: 0xe8590c, shortening: 0x1c7ed6, holding: 0xa23fc0, resting: 0x8f8a80, longer: 0xf2b48c, shorter: 0x93bde8 },
  dim: 0x8a8780,
};
const clipPlanes = [new THREE.Plane(), new THREE.Plane()];

let model = null, rig = null, landmarks = null, bounds = null;
const pose = { elbow_flex: 0, pro_sup: 0, wrist_flex: 0, wrist_dev: 0 };
let mats = null; // the four segment matrices for the current pose
const bones = []; // { mesh, seg }
const softs = []; // { mesh, rest, weights, layer, muscle }
const lines = []; // { name, points: [{seg, at}], rest, line, group }
const layer = { skin: { on: true, opacity: 0.35, ready: false }, muscles: { on: true, opacity: 0.8 }, lines: { on: true, opacity: 1 }, bones: { on: true, opacity: 1 } };
let slice = null; // { axis, at, thick (mm) }
let mode = 'explore', viewName = 'arm';
let report = [], resisted = [], arrowKind = null, colourMode = 'anatomy';
let dirty = true, poseDirty = true;

const mat4 = (m) => new THREE.Matrix4().fromArray(m);
function materialFor(colour, extra = {}) {
  return new THREE.MeshStandardMaterial({ color: colour, roughness: 0.7, metalness: 0, side: THREE.DoubleSide, ...extra });
}
function bufferFrom(part) {
  const p = new Float32Array(part.positions.length);
  for (let i = 0; i < p.length; i++) p[i] = part.positions[i] * part.scale;
  return p;
}
function geometry(positions, indices) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(positions.slice(), 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

// ---------- building the model ----------
function addBone(part, seg, label) {
  const rest = bufferFrom(part);
  const mesh = new THREE.Mesh(geometry(rest, part.indices), materialFor(COLOURS.bone[seg]));
  mesh.matrixAutoUpdate = false;
  mesh.userData = { label, fma: part.fma, id: part.id, seg, kind: 'bone' };
  scene.add(mesh);
  bones.push({ mesh, seg: SEG[seg] });
}
function addSoft(part, weights, info) {
  const rest = bufferFrom(part);
  const mesh = new THREE.Mesh(geometry(rest, part.indices), materialFor(info.colour, { transparent: true, depthWrite: false, roughness: 0.6 }));
  mesh.userData = { label: part.label, fma: part.fma, id: part.id, kind: info.layer, muscle: info.muscle || null };
  mesh.renderOrder = info.layer === 'skin' ? 3 : 1;
  scene.add(mesh);
  softs.push({ mesh, rest, weights, layer: info.layer, muscle: info.muscle || null, group: info.group, colour: info.colour });
}
function addLine(name, points, group) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(points.length * 3), 3));
  const line = new THREE.Line(g, new THREE.LineBasicMaterial({ color: COLOURS.state.resting, depthTest: false, transparent: true }));
  line.renderOrder = 4; line.frustumCulled = false;
  line.userData = { kind: 'lines' };
  scene.add(line);
  lines.push({ name, points, rest: null, line, group });
}
const lineName = (m) => (m === 'pronator teres (humeral head)' ? 'pronator teres' : m);

// The forearm muscles of elbow-right.json: t from each vertex's projection on the top-to-bottom line of the muscle.
// Those on the ulna side move with the ulna, the rest with the radius; those that reach the hand hand over to it at
// the wrist.
const FOREARM_SEG = { anconeus: 'ulna', ECU: 'ulna', 'FCU (humeral head)': 'ulna' };
function buildForearmMuscles(data) {
  const r = data.rig, lm = r.landmarks;
  for (const [name, mu] of Object.entries(data.muscles)) {
    const fs = SEG[FOREARM_SEG[name] || 'radius'];
    const allPos = Float32Array.from(mu.parts.flatMap((p) => Array.from(bufferFrom(p))));
    const [top, bottom] = meshEnds(allPos);
    const onHand = bottom[1] < lm.wrist_centre[1] + 0.005;
    const tE = clamp01(lineT([0, 0, 0], top, bottom)), tW = clamp01(lineT(lm.wrist_centre, top, bottom));
    for (const part of mu.parts) {
      const rest = bufferFrom(part);
      const t = projectT(rest, top, bottom);
      const w = onHand ? chainWeights(t, [0, fs, 3], [tE, tW], 0.12) : chainWeights(t, [0, fs], [tE], 0.15);
      const colour = name === 'ECRB' ? COLOURS.ECRB : COLOURS[mu.group];
      addSoft(part, w, { layer: 'muscles', muscle: lineName(name), group: mu.group, colour });
    }
    // The line: rig.lines where the viewer has one, else top to bottom of the muscle as scanned.
    const known = r.lines[name];
    let points;
    if (known) {
      points = [{ seg: SEG[known.origin_segment], at: known.origin }];
      if (known.via) points.push({ seg: SEG[known.via_segment], at: known.via });
      points.push({ seg: SEG[known.insertion_segment], at: known.insertion });
    } else {
      points = [{ seg: 0, at: top }];
      if (onHand) {
        const via = name === 'ECU' ? { seg: SEG.ulna, at: lm.ulnar_styloid }
          : name === 'FCU (humeral head)' ? null
            : mu.group === 'lateral' ? { seg: SEG.radius, at: r.lines.ECRB.via } : { seg: SEG.radius, at: r.lines.FCR.via };
        if (via) points.push(via);
        points.push({ seg: 3, at: bottom });
      } else points.push({ seg: fs, at: bottom });
    }
    addLine(lineName(name), points, mu.group);
  }
}

// elbow-layers.json: the skin and the four muscles that move the elbow.
function buildLayers(data) {
  const s = data.skin;
  if (s && s.positions && s.weights) {
    const rest = bufferFrom(s);
    const w = skinWeights(s.weights.segment, s.weights.blend, rest, [0, 0, 0], landmarks.wrist_centre);
    addSoft(s, w, { layer: 'skin', colour: COLOURS.skin });
    layer.skin.ready = true;
  }
  for (const [name, mu] of Object.entries(data.muscles || {})) {
    const ins = SEG[mu.insertion_segment] ?? SEG.radius;
    const prox = mu.proximal_end, dist = mu.distal_end;
    if (!prox || !dist) continue;
    const tE = clamp01(lineT([0, 0, 0], prox, dist));
    for (const part of mu.parts) {
      const rest = bufferFrom(part);
      const t = part.t ? bytesToT(part.t) : projectT(rest, prox, dist);
      addSoft(part, chainWeights(t, [0, ins], [tE], 0.2), { layer: 'muscles', muscle: name, group: mu.group, colour: COLOURS[mu.group] || COLOURS.elbow_flexor });
    }
    addLine(name, [{ seg: 0, at: prox }, { seg: ins, at: dist }], mu.group);
  }
  poseDirty = true;
  applyLayers();
}

// ---------- pose ----------
function computeMats(p) {
  return segmentMatrices(jointQuaternions(rig, p), model.rig.pro_sup.origin, model.rig.wrist_flex.origin);
}
function setPose(p, opts = {}) {
  if (!rig) return;
  for (const j of JOINTS) if (p[j] !== undefined) pose[j] = clampJoint(j, p[j]);
  if (!opts.keepArrow) { stopClip(); resisted = []; setArrow(null); }
  poseDirty = true; dirty = true;
}
function restLength(l) {
  const restMats = computeMats(rig.rest);
  let len = 0, prev = null;
  for (const p of l.points) { const w = transformPoint(restMats[p.seg], p.at); if (prev) len += Math.hypot(w[0] - prev[0], w[1] - prev[1], w[2] - prev[2]); prev = w; }
  return len;
}
function updatePose() {
  mats = computeMats(pose);
  const m4 = mats.map(mat4);
  for (const b of bones) b.mesh.matrix.copy(m4[b.seg]);
  for (const s of softs) {
    const attr = s.mesh.geometry.attributes.position;
    deform(s.rest, s.weights, mats, attr.array);
    attr.needsUpdate = true;
    s.mesh.geometry.computeVertexNormals();
    s.mesh.geometry.boundingSphere = null;
  }
  for (const l of lines) {
    if (l.rest === null) l.rest = restLength(l);
    const pos = l.line.geometry.attributes.position;
    l.points.forEach((p, k) => { const w = transformPoint(mats[p.seg], p.at); pos.setXYZ(k, w[0], w[1], w[2]); });
    pos.needsUpdate = true;
  }
  placePins();
  placeArrow();
  syncSliders();
  poseDirty = false;
  dirty = true;
}
function syncSliders() {
  for (const j of JOINTS) {
    const el = $(`j-${j}`);
    if (el && document.activeElement !== el) el.value = Math.round(pose[j]);
    const out = $(`j-${j}-out`);
    if (out) out.textContent = `${Math.round(pose[j])}\u00b0`;
  }
}

// ---------- colours and layers ----------
function applyLayers() {
  for (const b of bones) {
    const m = b.mesh.material;
    b.mesh.visible = layer.bones.on && layer.bones.opacity > 0;
    m.opacity = layer.bones.opacity; m.transparent = layer.bones.opacity < 1; m.depthWrite = layer.bones.opacity >= 1;
  }
  for (const s of softs) {
    const L = layer[s.layer], ok = s.layer !== 'skin' || layer.skin.ready;
    s.mesh.visible = ok && L.on && L.opacity > 0;
    s.mesh.material.opacity = L.opacity;
    const side = s.layer === 'skin' && !slice ? THREE.FrontSide : THREE.DoubleSide;
    if (s.mesh.material.side !== side) { s.mesh.material.side = side; s.mesh.material.needsUpdate = true; }
  }
  for (const l of lines) { l.line.visible = layer.lines.on && layer.lines.opacity > 0; l.line.material.opacity = layer.lines.opacity; }
  for (const el of all('[data-layer]')) el.checked = layer[el.dataset.layer].on;
  for (const el of all('[data-opacity]')) el.value = layer[el.dataset.opacity].opacity;
  dirty = true;
}
function applyClipping() {
  const planes = slice && bounds ? slabPlanes(slice.axis, slice.at, slice.thick / 1000, bounds) : null;
  if (planes) planes.forEach((p, i) => clipPlanes[i].set(new THREE.Vector3(...p.normal), p.constant));
  const list = planes ? clipPlanes : null;
  for (const o of [...bones.map((b) => b.mesh), ...softs.map((s) => s.mesh), ...lines.map((l) => l.line)]) {
    o.material.clippingPlanes = list;
    o.material.needsUpdate = true;
  }
  for (const b of all('[data-axis]')) b.setAttribute('aria-pressed', String((slice ? slice.axis : 'off') === b.dataset.axis));
  if (slice) {
    $('slice-at').value = slice.at; $('slice-at-out').textContent = (+slice.at).toFixed(2);
    $('slice-thick').value = slice.thick; $('slice-thick-out').textContent = slice.thick;
  }
  applyLayers();
}
// The colour key for a line: its state, and for a resting line whether it sits longer or shorter than at rest.
function stateOf(name) {
  const r = report.find((x) => x.name === name);
  if (!r) return 'resting';
  if (r.working !== 'resting') return r.working;
  const shade = restingShade(r.length_change_pct);
  return shade === 'rest' ? 'resting' : shade;
}
function applyColours() {
  for (const s of softs) {
    const c = s.mesh.material.color;
    if (s.layer === 'skin') { c.setHex(COLOURS.skin); continue; }
    if (colourMode === 'state') c.setHex(COLOURS.state[stateOf(s.muscle)]);
    else if (colourMode === 'injury') c.setHex(s.muscle === 'ECRB' ? COLOURS.ECRB : s.group === 'lateral' ? COLOURS.lateral : s.group === 'medial' ? COLOURS.medial : COLOURS.dim);
    else c.setHex(s.colour);
    s.mesh.material.emissive.setHex(colourMode === 'injury' && s.muscle === 'ECRB' ? 0x5a2a00 : 0x000000);
  }
  for (const l of lines) {
    const c = colourMode === 'state' ? COLOURS.state[stateOf(l.name)]
      : colourMode === 'injury' ? (l.name === 'ECRB' ? COLOURS.ECRB : l.group === 'medial' ? COLOURS.medial : l.group === 'lateral' ? COLOURS.lateral : COLOURS.dim)
        : l.name === 'ECRB' ? COLOURS.ECRB : COLOURS[l.group] || COLOURS.dim;
    l.line.material.color.setHex(c);
  }
  dirty = true;
}

// ---------- markers, pins, arrow ----------
const markers = new THREE.Group(); scene.add(markers);
function marker(at, colour, label) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.006, 20, 14), new THREE.MeshBasicMaterial({ color: colour, depthTest: false, transparent: true, opacity: 0.9 }));
  m.position.set(...at); m.renderOrder = 5; m.userData = { label, kind: 'marker' };
  const halo = new THREE.Mesh(new THREE.SphereGeometry(0.013, 20, 14), new THREE.MeshBasicMaterial({ color: colour, depthTest: false, transparent: true, opacity: 0.25 }));
  halo.position.set(...at); halo.renderOrder = 5;
  markers.add(m, halo);
}
let arrow = null;
function setArrow(kind) { arrowKind = kind; placeArrow(); dirty = true; }
function placeArrow() {
  if (!arrow || !mats) return;
  arrow.visible = !!arrowKind;
  if (!arrowKind) return;
  // Which way the hand moves as the wrist flexes, at the head of the third metacarpal, from the pose maths.
  const head = model.rig.landmarks.third_metacarpal_head;
  const tip = transformPoint(mats[3], head);
  const tip2 = transformPoint(computeMats({ ...pose, wrist_flex: pose.wrist_flex + 5 })[3], head);
  const d = new THREE.Vector3(tip2[0] - tip[0], tip2[1] - tip[1], tip2[2] - tip[2]).normalize();
  const len = 0.07;
  const start = arrowKind === 'contact' ? new THREE.Vector3(...tip) : new THREE.Vector3(...tip).addScaledVector(d, -len - 0.01);
  arrow.position.copy(start); arrow.setDirection(d); arrow.setLength(len, 0.02, 0.012);
  arrow.setColor(arrowKind === 'contact' ? 0xffd43b : 0xff6b6b);
}

const pinGroup = new THREE.Group(); scene.add(pinGroup);
let pins = [], log = [];
const store = {
  get(k) { try { return window.localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { window.localStorage.setItem(k, v); return true; } catch { return false; } },
  del(k) { try { window.localStorage.removeItem(k); } catch { /* storage blocked */ } },
};
const newId = () => `pin-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
function loadMine() {
  pins = readList(store.get(PINS_KEY) || '[]', cleanPin).map((p) => ({ ...p, id: p.id || newId() }));
  log = readList(store.get(LOG_KEY) || '[]', cleanEntry).sort((a, b) => a.date.localeCompare(b.date));
}
function saveMine() {
  const a = store.set(PINS_KEY, JSON.stringify(pins)), b = store.set(LOG_KEY, JSON.stringify(log));
  if (!a || !b) $('mine-status').textContent = 'This browser is not keeping data for this page (a private window, or storage is blocked), so pins and the log last only until you leave.';
}
const painColour = (p) => new THREE.Color().setHSL(0.16 - 0.16 * (p / 10), 0.95, 0.55);
function placePins() {
  pinGroup.clear();
  if (!mats) return;
  for (const [i, p] of pins.entries()) {
    const w = transformPoint(mats[SEG[p.segment]], [p.x, p.y, p.z]);
    const ring = new THREE.Mesh(new THREE.SphereGeometry(0.0075, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, opacity: 0.85 }));
    ring.position.set(...w); ring.renderOrder = 6;
    pinGroup.add(ring);
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.0052, 16, 12), new THREE.MeshBasicMaterial({ color: painColour(p.pain), depthTest: false, transparent: true }));
    m.position.set(...w); m.renderOrder = 7; m.userData = { label: `Pin ${i + 1}${p.label ? ': ' + p.label : ''}, pain ${p.pain} of 10`, kind: 'pin' };
    pinGroup.add(m);
  }
  pinGroup.visible = mode === 'mine' || mode === 'code';
  dirty = true;
}
function addPin(p) {
  if (!landmarks) throw new Error('The model has not loaded yet.');
  const at = [Number(p.x), Number(p.y), Number(p.z)];
  const pin = cleanPin({ ...p, segment: p.segment || segmentForPoint(at, landmarks), id: newId(), label: p.label ?? '', pain: p.pain ?? 5 });
  if (!pin) throw new Error('That pin is not in the model.');
  pins.push(pin); saveMine(); placePins(); renderPins();
  return pin.id;
}

// ---------- camera ----------
const orbit = { yaw: 0, pitch: 0.05, dist: 1, target: new THREE.Vector3(0, -0.05, 0.01) };
function placeCamera() {
  const cp = Math.cos(orbit.pitch);
  camera.position.set(orbit.target.x + orbit.dist * cp * Math.sin(orbit.yaw), orbit.target.y + orbit.dist * Math.sin(orbit.pitch), orbit.target.z + orbit.dist * cp * Math.cos(orbit.yaw));
  camera.lookAt(orbit.target);
  dirty = true;
}
function setView(name) {
  if (!rig) return;
  if (poseDirty) updatePose();
  const lm = landmarks;
  const wrist = transformPoint(mats[2], lm.wrist_centre);
  const v = {
    arm: { yaw: -0.35, pitch: 0.08, dist: 1.4, t: [0, -0.07, 0.01] },
    elbow: { yaw: -0.55, pitch: 0.15, dist: 0.3, t: [0, 0, 0] },
    lateral: { yaw: -Math.PI / 2, pitch: 0.1, dist: 0.15, t: lm.lateral_epicondyle },
    wrist: { yaw: 0.2, pitch: 0.2, dist: 0.24, t: wrist },
    front: { yaw: 0, pitch: 0.05, dist: 0.95, t: [0, -0.06, 0.01] },
    side: { yaw: -Math.PI / 2, pitch: 0.05, dist: 0.95, t: [0, -0.06, 0.01] },
    medial: { yaw: Math.PI / 2, pitch: 0.05, dist: 0.95, t: [0, -0.06, 0.01] },
  }[name];
  if (!v) throw new Error(`unknown view ${name}`);
  Object.assign(orbit, { yaw: v.yaw, pitch: v.pitch, dist: v.dist });
  orbit.target.set(...v.t);
  viewName = name;
  for (const b of all('[data-view]')) b.setAttribute('aria-pressed', String(b.dataset.view === name));
  placeCamera();
}
// Point the camera at the cut face of the slab, close in, the way an MRI slice is read: axial from above,
// sagittal from the lateral side, coronal from the front. Called when the slice axis changes; the slider then
// moves the target with the slab.
const SLICE_VIEW = { axial: { yaw: -0.3, pitch: 1.45, dist: 0.26 }, sagittal: { yaw: -Math.PI / 2, pitch: 0.06, dist: 0.42 }, coronal: { yaw: 0, pitch: 0.06, dist: 0.42 } };
function sliceTarget() {
  const k = { axial: 1, sagittal: 0, coronal: 2 }[slice.axis];
  const t = [0, 1, 2].map((i) => (bounds.min[i] + bounds.max[i]) / 2);
  if (slice.axis !== 'axial') t[1] = Math.max(bounds.min[1], Math.min(bounds.max[1], 0)); // the elbow, not the middle of the arm
  t[k] = slabCentre(slice.axis, slice.at, bounds);
  return t;
}
function frameSlice() {
  if (!slice || !bounds) return;
  Object.assign(orbit, SLICE_VIEW[slice.axis]);
  orbit.target.set(...sliceTarget());
  viewName = null;
  for (const b of all('[data-view]')) b.setAttribute('aria-pressed', 'false');
  placeCamera();
}
function followSlice() { if (slice && bounds && viewName === null) { orbit.target.set(...sliceTarget()); placeCamera(); } }
const pointers = new Map();
let dragged = 0, pinch = 0;
const setPointer = (id, xy) => { const n = pointers.size; if (xy) pointers.set(id, xy); else pointers.delete(id); if (pointers.size !== n) pinch = 0; };
canvas.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  canvas.setPointerCapture(e.pointerId);
  setPointer(e.pointerId, [e.clientX, e.clientY]);
  if (pointers.size === 1) dragged = 0;
});
canvas.addEventListener('pointermove', (e) => {
  if (!pointers.has(e.pointerId)) return;
  if (e.pointerType === 'mouse' && e.buttons === 0) { setPointer(e.pointerId, null); return; }
  if (pointers.size > 2) return;
  const [x, y] = pointers.get(e.pointerId);
  pointers.set(e.pointerId, [e.clientX, e.clientY]);
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (pinch && d) orbit.dist = Math.max(0.05, Math.min(1.6, orbit.dist * pinch / d));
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
canvas.addEventListener('lostpointercapture', lift);
canvas.addEventListener('wheel', (e) => { e.preventDefault(); orbit.dist = Math.max(0.05, Math.min(1.6, orbit.dist * Math.exp(e.deltaY * 0.001))); placeCamera(); }, { passive: false });

// ---------- picking ----------
const ray = new THREE.Raycaster();
let lit = null;
function pick(e) {
  if (!rig) return;
  const r = canvas.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
  // Skip the skin when other layers show, so a click reaches what is under it.
  const others = (layer.bones.on && layer.bones.opacity > 0) || (layer.muscles.on && layer.muscles.opacity > 0);
  const targets = [...bones.map((b) => b.mesh), ...softs.map((s) => s.mesh)].filter((m) => m.visible && !(others && m.userData.kind === 'skin'));
  if (mode !== 'mine') { if (markers.visible) targets.push(...markers.children.filter((m) => m.userData.label)); if (pinGroup.visible) targets.push(...pinGroup.children.filter((m) => m.userData.label)); }
  const planes = slice ? slabPlanes(slice.axis, slice.at, slice.thick / 1000, bounds) : null;
  const hit = ray.intersectObjects(targets, false).find((h) => !planes || keptBy(planes, h.point.toArray()));
  if (lit) { lit.material.emissive?.setHex(0x000000); lit = null; if (colourMode === 'injury') applyColours(); }
  if (!hit) { picked.textContent = 'Nothing picked.'; dirty = true; return; }
  const u = hit.object.userData;
  if (mode === 'mine' && (u.kind === 'bone' || u.kind === 'muscles' || u.kind === 'skin')) {
    // Store the point in the model's own frame, on the segment it lies on, so the pin follows the pose.
    let seg;
    if (u.kind === 'bone') seg = SEG[u.seg];
    else {
      const s = softs.find((x) => x.mesh === hit.object), i = hit.face.a;
      const w = [0, 1, 2, 3].map((k) => s.weights[i * 4 + k]);
      seg = w.indexOf(Math.max(...w));
    }
    const at = transformPoint(invertRigid(mats[seg]), hit.point.toArray());
    addPin({ x: at[0], y: at[1], z: at[2], segment: SEG_NAMES[seg], on: u.label, pain: 5 });
    picked.textContent = `Pin added on ${u.label}. Give it a label and a pain score below.`;
    return;
  }
  if (hit.object.material.emissive) { hit.object.material.emissive.setHex(0x2f4a3a); lit = hit.object; }
  picked.textContent = u.fma ? `${u.label}: ${u.fma}, BodyParts3D ${u.id}` : u.label;
  dirty = true;
}

// ---------- clips ----------
let clip = null; // { name, def, t, playing }
let h3Series = null;
async function loadH3() {
  if (!h3Series) h3Series = await (await fetch(H3, { credentials: 'omit' })).json();
  return h3Series;
}
function clipDef(name) {
  if (name === 'overhead') return h3Clip(h3Series.series.baseline.samples, rig.rest);
  const ex = EXERCISES[name];
  if (!ex) throw new Error(`unknown clip ${name}`);
  return { label: ex.label, text: ex.text, duration: clipDuration(ex), at: (t) => sampleClip(ex, t) };
}
async function play(name, { start = true } = {}) {
  if (!rig) return;
  if (name !== 'overhead' && !EXERCISES[name]) throw new Error(`unknown clip ${name}`);
  if (name === 'overhead') {
    try { await loadH3(); } catch { callout.textContent = 'The stroke file did not load.'; return; }
  }
  clip = { name, def: clipDef(name), t: 0, playing: start };
  for (const b of all('[data-play]')) b.setAttribute('aria-pressed', String(b.dataset.play === name));
  if (EXERCISES[name]) $('exercise-text').textContent = `${clip.def.label}: ${clip.def.text}`;
  applyClipFrame();
}
function stopClip() { if (clip) clip.playing = false; }
function applyClipFrame() {
  if (!clip) return;
  const s = clip.def.at(clip.t);
  for (const j of JOINTS) pose[j] = clampJoint(j, s.pose[j]);
  resisted = s.resisted || [];
  arrowKind = clip.name === 'overhead' ? null : s.arrow; // the flexion arrow belongs to the backhand run, not this overhead stroke
  poseDirty = true; dirty = true;
  const contact = !!s.contact;
  callout.textContent = clip.name === 'overhead' ? (contact ? 'Impact: in this designed stroke the racket reaches top speed exactly here.' : 'The stroke, 20 times slower.')
    : s.arrow === 'resist' ? 'The arrow is the push of a hand or band; the wrist holds still against it.' : '';
  for (const el of all('[data-scrub]')) if (document.activeElement !== el) el.value = (clip.t / clip.def.duration).toFixed(3);
}
function frame(f) {
  if (!clip) throw new Error('nothing to show: play a clip first');
  clip.playing = false;
  clip.t = Math.max(0, Math.min(1, f)) * clip.def.duration * 0.9999;
  applyClipFrame();
}

// ---------- modes ----------
function setMode(name) {
  if (!document.querySelector(`[data-mode="${name}"]`)) throw new Error(`unknown mode ${name}`);
  const from = mode;
  mode = name;
  for (const b of all('[data-mode]')) b.setAttribute('aria-pressed', String(b.dataset.mode === name));
  for (const p of all('.lab-panel')) p.hidden = p.id !== PANEL[name];
  colourMode = ['muscles', 'racket', 'exercises', 'code'].includes(name) ? 'state' : name === 'injury' ? 'injury' : 'anatomy';
  markers.visible = name === 'injury';
  pinGroup.visible = name === 'mine' || name === 'code';
  callout.textContent = '';
  picked.textContent = name === 'mine' ? 'Click or tap the model to drop a pin.' : 'Nothing picked.';
  if (name !== 'code' && clip && !((name === 'racket' && clip.name === 'overhead') || (name === 'exercises' && EXERCISES[clip.name]))) {
    stopClip(); clip = null; arrowKind = null; resisted = []; placeArrow(); $('contact').classList.remove('lit');
  }
  if (rig && from !== name) {
    if (name === 'injury') { setPose(PRESETS.neutral.pose); setView('lateral'); }
    if (name === 'racket' && !clip) { setView('arm'); play('overhead', { start: !reduceMotion }); }
    if (name === 'exercises' && !clip) { setView('arm'); play('eccentric', { start: !reduceMotion }); }
  }
  if (name === 'mine') { renderPins(); renderLog(); }
  applyColours();
}

// Open the mode named by the address (#injury, #my-elbow, ...), press its button and move focus there.
function openFromHash(focus) {
  const m = MODE_OF[decodeURIComponent(location.hash.slice(1))];
  if (!m) return false;
  setMode(m);
  const b = document.querySelector(`[data-mode="${m}"]`);
  if (focus && b) b.focus({ preventScroll: true });
  if (focus) $(PANEL[m]).scrollIntoView({ block: 'start' });
  return true;
}

// ---------- the readouts ----------
const STATE_WORDS = { lengthening: 'Lengthening', shortening: 'Shortening', holding: 'Holding', resting: 'Resting' };
function renderReadout() {
  const tb = $('readout');
  if (mode !== 'muscles') return;
  tb.replaceChildren(...report.map((r) => {
    const tr = document.createElement('tr');
    const cells = [r.name, `${r.length_change_pct >= 0 ? '+' : ''}${r.length_change_pct.toFixed(1)}%`, r.velocity.toFixed(1), STATE_WORDS[r.working]];
    cells.forEach((c, i) => { const td = document.createElement(i ? 'td' : 'th'); if (!i) td.scope = 'row'; td.textContent = c; if (i === 3) td.className = `st st-${r.working}`; tr.append(td); });
    return tr;
  }));
}
function renderExerciseLive() {
  if (mode !== 'exercises' || !clip) return;
  $('exercise-live').textContent = `Now: ${describe(report)}`;
}
function renderState() {
  if (mode !== 'code') return;
  const el = $('state'), text = JSON.stringify(state(), null, 2);
  if (el.textContent !== text) el.textContent = text;
}

// ---------- My elbow: lists, log and chart ----------
function renderPins() {
  const ol = $('pins');
  $('pins-empty').hidden = pins.length > 0;
  ol.replaceChildren(...pins.map((p, i) => {
    const li = document.createElement('li');
    const lab = document.createElement('label'); lab.htmlFor = `pin-label-${i}`; lab.textContent = `Pin ${i + 1}${p.on ? ' (' + p.on + ')' : ''}`;
    const input = document.createElement('input'); input.id = `pin-label-${i}`; input.type = 'text'; input.maxLength = 80; input.value = p.label; input.placeholder = 'What it feels like';
    input.addEventListener('change', () => { p.label = input.value.slice(0, 80); saveMine(); placePins(); });
    const pl = document.createElement('label'); pl.htmlFor = `pin-pain-${i}`; pl.textContent = 'Pain (0 to 10)';
    const pain = document.createElement('input'); pain.id = `pin-pain-${i}`; pain.type = 'range'; pain.min = 0; pain.max = 10; pain.step = 1; pain.value = p.pain;
    const out = document.createElement('output'); out.htmlFor = pain.id; out.textContent = p.pain;
    pain.addEventListener('input', () => { p.pain = +pain.value; out.textContent = p.pain; saveMine(); placePins(); });
    const del = document.createElement('button'); del.type = 'button'; del.textContent = `Remove pin ${i + 1}`;
    del.addEventListener('click', () => { pins = pins.filter((x) => x !== p); saveMine(); placePins(); renderPins(); });
    li.append(lab, input, pl, pain, out, del);
    return li;
  }));
}
const SVG = 'http://www.w3.org/2000/svg';
function svg(tag, attrs, text) { const e = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (text !== undefined) e.textContent = text; return e; }
function renderLog() {
  const c = $('chart'), m = chartModel(log);
  c.replaceChildren(c.querySelector('title'));
  for (const t of m.yTicks) {
    c.append(svg('line', { x1: m.pad.l, x2: m.w - m.pad.r, y1: t.y, y2: t.y, class: 'grid' }));
    c.append(svg('text', { x: m.pad.l - 6, y: t.y + 4, class: 'tick', 'text-anchor': 'end' }, String(t.v)));
  }
  for (const t of m.xTicks) c.append(svg('text', { x: t.x, y: m.h - 8, class: 'tick', 'text-anchor': 'middle' }, t.label));
  if (!log.length) c.append(svg('text', { x: m.w / 2, y: m.h / 2, class: 'tick', 'text-anchor': 'middle' }, 'No days logged yet.'));
  for (const s of m.series) {
    if (s.points.length > 1) c.append(svg('polyline', { points: s.polyline, class: `series series-${s.key}`, fill: 'none' }));
    for (const p of s.points) { const dot = svg('circle', { cx: p[0], cy: p[1], r: 4, class: `dot series-${s.key}` }); dot.append(svg('title', {}, `${p[2]}: ${s.label.toLowerCase()} ${p[3]}`)); c.append(dot); }
  }
  $('log-list').replaceChildren(...[...log].reverse().map((e) => {
    const li = document.createElement('li');
    const parts = [`${e.date}:`, e.rest !== null ? `rest ${e.rest}` : '', e.activity !== null ? `activity ${e.activity}` : '', e.worst !== null ? `worst ${e.worst}` : '', e.grip_kg !== null ? `grip ${e.grip_kg} kg` : ''].filter(Boolean);
    li.textContent = parts.join(' ') + (e.note ? `. ${e.note}` : '');
    const del = document.createElement('button'); del.type = 'button'; del.textContent = `Remove ${e.date}`;
    del.addEventListener('click', () => { log = log.filter((x) => x !== e); saveMine(); renderLog(); });
    li.append(' ', del);
    return li;
  }));
}

// ---------- the API ----------
// state() never includes pins or the log: only elbow.pins() and elbow.log() read them, when called.
function state() {
  return {
    mode, view: viewName,
    pose: Object.fromEntries(JOINTS.map((j) => [j, +pose[j].toFixed(1)])),
    ranges: RANGES,
    layers: Object.fromEntries(LAYERS.map((n) => [n, { on: layer[n].on, opacity: layer[n].opacity, ...(n === 'skin' ? { available: layer.skin.ready } : {}) }])),
    slice: slice ? { ...slice } : null,
    clip: clip ? { name: clip.name, t: +(clip.t / clip.def.duration).toFixed(3), playing: clip.playing } : null,
    arrow: arrowKind,
    muscles: report.map((r) => ({ ...r })),
  };
}
const api = {
  state,
  set(joint, deg) { if (!JOINTS.includes(joint)) throw new Error(`unknown joint ${joint}`); setPose({ [joint]: deg }); return { ...pose }; },
  pose(p) {
    if (typeof p === 'string') {
      if (p === 'rest') setPose(rig.rest);
      else if (PRESETS[p]) {
        setPose(PRESETS[p].pose); setArrow(PRESETS[p].arrow); resisted = PRESETS[p].resisted || [];
        for (const b of all('[data-preset]')) b.setAttribute('aria-pressed', String(b.dataset.preset === p));
        $('preset-text').textContent = PRESETS[p].text;
      } else throw new Error(`unknown pose ${p}`);
    } else setPose(p || {});
    return { ...pose };
  },
  layer(name, v) {
    if (!layer[name]) throw new Error(`unknown layer ${name}`);
    if (typeof v === 'boolean') layer[name].on = v;
    else if (typeof v === 'number' && v >= 0 && v <= 1) { layer[name].opacity = v; layer[name].on = v > 0; }
    else throw new Error('layer: true, false or an opacity from 0 to 1');
    applyLayers();
    return { ...layer[name] };
  },
  slice(s) {
    const before = slice && slice.axis;
    if (s === null || s === 'off' || s === false || s === undefined) slice = null;
    else slice = checkCommands([{ slice: s }])[0].args[0];
    applyClipping();
    if (slice && slice.axis !== before) frameSlice(); else followSlice();
    return slice;
  },
  view(name) { setView(name); return name; },
  mode(name) { setMode(name); return name; },
  play(name) { return play(name); },
  pause() { stopClip(); return true; },
  resume() { if (clip) clip.playing = true; return true; },
  frame(t) { frame(t); return state().clip; },
  muscles() { return report.map((r) => ({ ...r })); },
  pins() { return pins.map((p) => ({ ...p })); },
  log() { return log.map((e) => ({ ...e })); },
  addPin(p) { return addPin(p); },
  clearPins() { pins = []; saveMine(); placePins(); renderPins(); return true; },
  commands(list) { return runCommands(checkCommands(list), api); },
};

// ---------- the loop ----------
let last = performance.now(), lastDom = 0;
function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  const pr = renderer.getPixelRatio();
  if (canvas.width !== Math.round(w * pr) || canvas.height !== Math.round(h * pr)) {
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    dirty = true;
  }
}
function tick(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (rig) {
    if (clip && clip.playing) { clip.t = (clip.t + dt) % clip.def.duration; applyClipFrame(); }
    if (poseDirty) updatePose();
    const key = () => lines.map((l) => stateOf(l.name)).join();
    const before = key();
    report = stepLines(lines, mats, dt, resisted);
    if (report.some((r) => r.velocity !== 0)) dirty = true;
    if (key() !== before) applyColours();
    if (now - lastDom > 120) { lastDom = now; renderReadout(); renderExerciseLive(); renderState(); }
  }
  resize();
  if (dirty) { renderer.render(scene, camera); dirty = false; }
  requestAnimationFrame(tick);
}

// ---------- controls ----------
function localDate() { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); }
function wire() {
  for (const b of all('[data-mode]')) b.addEventListener('click', () => {
    setMode(b.dataset.mode);
    try { history.replaceState(null, '', `#${PANEL[b.dataset.mode]}`); } catch { /* not allowed here */ }
  });
  window.addEventListener('hashchange', () => openFromHash(true));
  for (const b of all('[data-view]')) b.addEventListener('click', () => setView(b.dataset.view));
  for (const el of all('[data-joint]')) el.addEventListener('input', () => setPose({ [el.dataset.joint]: +el.value }));
  $('rest').addEventListener('click', () => setPose(rig.rest));
  for (const el of all('[data-layer]')) el.addEventListener('change', () => api.layer(el.dataset.layer, el.checked));
  for (const el of all('[data-opacity]')) el.addEventListener('input', () => { layer[el.dataset.opacity].opacity = +el.value; applyLayers(); });
  for (const b of all('[data-axis]')) b.addEventListener('click', () => api.slice(b.dataset.axis === 'off' ? null : { axis: b.dataset.axis, at: +$('slice-at').value, thick: +$('slice-thick').value }));
  $('slice-at').addEventListener('input', (e) => { $('slice-at-out').textContent = (+e.target.value).toFixed(2); if (slice) { slice.at = +e.target.value; applyClipping(); followSlice(); } });
  $('slice-thick').addEventListener('input', (e) => { $('slice-thick-out').textContent = e.target.value; if (slice) { slice.thick = +e.target.value; applyClipping(); } });
  for (const b of all('[data-play]')) b.addEventListener('click', () => play(b.dataset.play));
  for (const b of all('[data-pause]')) b.addEventListener('click', () => stopClip());
  for (const b of all('[data-resume]')) b.addEventListener('click', () => api.resume());
  for (const el of all('[data-scrub]')) el.addEventListener('input', () => { if (clip) frame(+el.value); });
  for (const b of all('[data-preset]')) b.addEventListener('click', () => api.pose(b.dataset.preset));
  $('run').addEventListener('click', () => {
    const out = $('cmd-result');
    try {
      const done = runCommands(parseCommands($('cmd').value), api);
      out.textContent = `Ran ${done.length} command${done.length === 1 ? '' : 's'}: ${done.join(', ')}.`;
    } catch (e) { out.textContent = `Nothing ran past the error. ${e.message}`; }
  });
  $('log-date').value = localDate();
  $('log-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const clean = cleanEntry(Object.fromEntries(new FormData(e.target).entries()));
    if (!clean) { $('log-saved').textContent = 'Add a date and at least one score, grip or note.'; return; }
    log = upsertEntry(log, clean); saveMine(); renderLog();
    $('log-saved').textContent = `Saved ${clean.date} on this device.`;
  });
  $('export').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(exportDocument(pins, log), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `my-elbow-${localDate()}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    $('mine-status').textContent = 'Saved to a file on this device.';
  });
  $('import').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const merged = mergeImport({ pins, log }, await file.text());
      pins = merged.pins.map((p) => ({ ...p, id: p.id || newId() })); log = merged.log;
      saveMine(); placePins(); renderPins(); renderLog();
      $('mine-status').textContent = `Loaded ${file.name}: ${pins.length} pins and ${log.length} days here now.`;
    } catch (err) { $('mine-status').textContent = err.message; }
    e.target.value = '';
  });
  $('wipe').addEventListener('click', () => {
    if (!window.confirm('Delete every pin and every day of the log kept on this device? This cannot be undone.')) return;
    pins = []; log = []; store.del(PINS_KEY); store.del(LOG_KEY);
    placePins(); renderPins(); renderLog();
    $('mine-status').textContent = 'Deleted from this device.';
  });
}

async function main() {
  window.elbow = api;
  loadMine();
  wire();
  renderPins(); renderLog();
  openFromHash(true);
  requestAnimationFrame(tick);
  new ResizeObserver(() => { dirty = true; }).observe(canvas);
  try {
    model = await (await fetch(MODEL, { credentials: 'omit' })).json();
  } catch { status.textContent = 'The bones did not load. Try reloading the page.'; return; }
  const r = model.rig;
  landmarks = r.landmarks;
  rig = { axes: Object.fromEntries(JOINTS.map((j) => [j, r[j].axis])), rest: Object.fromEntries(JOINTS.map((j) => [j, r[j].rest_deg])) };
  const boneNames = { humerus: 'Right humerus (upper arm bone)', ulna: 'Right ulna (forearm, little-finger side)', radius: 'Right radius (forearm, thumb side)' };
  for (const [name, b] of Object.entries(model.bones)) addBone(b, name, boneNames[name]);
  for (const [name, b] of Object.entries(model.hand)) addBone(b, 'hand', `Right ${name}`);
  buildForearmMuscles(model);
  const box = new THREE.Box3();
  for (const b of bones) { b.mesh.geometry.computeBoundingBox(); box.union(b.mesh.geometry.boundingBox); }
  bounds = { min: box.min.toArray(), max: box.max.toArray() };
  marker(landmarks.lateral_epicondyle, 0xff9a3c, 'Lateral epicondyle: the common extensor origin (tennis or padel elbow)');
  marker(landmarks.medial_epicondyle, 0x5a8fd9, "Medial epicondyle: the common flexor origin (golfer's elbow)");
  markers.visible = false;
  arrow = new THREE.ArrowHelper(new THREE.Vector3(0, -1, 0), new THREE.Vector3(), 0.07, 0xffd43b, 0.02, 0.012);
  arrow.visible = false;
  arrow.traverse((o) => { o.renderOrder = 7; if (o.material) { o.material.depthTest = false; o.material.transparent = true; } });
  scene.add(arrow);
  Object.assign(pose, rig.rest);
  updatePose();
  applyLayers();
  applyColours();
  setView('arm');
  if (MODE_OF[decodeURIComponent(location.hash.slice(1))]) { mode = 'explore'; openFromHash(true); } // now the pose and clip can follow
  $('skin-note').textContent = 'Loading.';
  $('muscle-note').textContent = 'The upper-arm muscles are loading.';
  status.textContent = '';
  try {
    const res = await fetch(LAYERS_FILE, { credentials: 'omit' });
    if (!res.ok) throw new Error(String(res.status));
    buildLayers(await res.json());
    $('skin-note').textContent = layer.skin.ready ? '' : 'Not available.';
    $('muscle-note').textContent = '';
    const box2 = new THREE.Box3(new THREE.Vector3(...bounds.min), new THREE.Vector3(...bounds.max));
    for (const s of softs) { s.mesh.geometry.computeBoundingBox(); box2.union(s.mesh.geometry.boundingBox); }
    bounds = { min: box2.min.toArray(), max: box2.max.toArray() };
    if (slice) applyClipping();
  } catch {
    $('skin-note').textContent = 'Not available yet.';
    $('muscle-note').textContent = 'The upper-arm muscles are not available yet; the forearm muscles are shown.';
  }
  applyColours();
  document.documentElement.dataset.labReady = 'true';
}
main();
