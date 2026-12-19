// The lab's command language: a JSON array of one-key objects, applied in order through window.elbow.
// Parsed with JSON.parse only; never eval or Function. Unknown commands and bad arguments are refused before
// anything runs. No command reads, returns or exports pins or the daily log: those stay behind explicit calls.

export const JOINTS = ['elbow_flex', 'pro_sup', 'wrist_flex', 'wrist_dev'];
export const LAYERS = ['skin', 'muscles', 'lines', 'bones'];
export const VIEWS = ['arm', 'elbow', 'lateral', 'wrist', 'front', 'side', 'medial'];
export const CLIPS = ['backhand', 'isometric', 'eccentric', 'tyler', 'rotation', 'grip'];
export const PRESET_NAMES = ['mills', 'cozens', 'neutral', 'rest'];
export const MODES = ['explore', 'muscles', 'racket', 'injury', 'exercises', 'mine', 'code'];
export const COMMANDS = ['set', 'pose', 'layer', 'slice', 'view', 'play', 'pause', 'frame', 'mode', 'addPin', 'clearPins'];
export const MAX_COMMANDS = 200;

const num = (x, what) => { if (typeof x !== 'number' || !Number.isFinite(x)) throw new Error(`${what}: a number is needed`); return x; };
const oneOf = (x, list, what) => { if (!list.includes(x)) throw new Error(`${what}: one of ${list.join(', ')}`); return x; };
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

// Check one command and return it in a normal form: { op, args }.
export function normalise(cmd) {
  if (!isObj(cmd)) throw new Error('each command is an object such as {"set": ["wrist_flex", -30]}');
  const keys = Object.keys(cmd);
  if (keys.length !== 1) throw new Error('each command has exactly one key');
  const op = keys[0], a = cmd[op];
  if (!COMMANDS.includes(op)) throw new Error(`unknown command "${op}"; known: ${COMMANDS.join(', ')}`);
  switch (op) {
    case 'set':
      if (!Array.isArray(a) || a.length !== 2) throw new Error('set: ["joint", degrees]');
      return { op, args: [oneOf(a[0], JOINTS, 'set joint'), num(a[1], 'set degrees')] };
    case 'pose':
      if (typeof a === 'string') return { op, args: [oneOf(a, PRESET_NAMES, 'pose preset')] };
      if (!isObj(a)) throw new Error('pose: an object of joints or a preset name');
      for (const [j, v] of Object.entries(a)) { oneOf(j, JOINTS, 'pose joint'); num(v, `pose ${j}`); }
      return { op, args: [{ ...a }] };
    case 'layer': {
      if (!Array.isArray(a) || a.length !== 2) throw new Error('layer: ["name", true|false|opacity 0..1]');
      oneOf(a[0], LAYERS, 'layer name');
      if (typeof a[1] !== 'boolean') { num(a[1], 'layer opacity'); if (a[1] < 0 || a[1] > 1) throw new Error('layer opacity: 0 to 1'); }
      return { op, args: [a[0], a[1]] };
    }
    case 'slice':
      if (a === null || a === 'off' || a === false) return { op, args: [null] };
      if (!isObj(a)) throw new Error('slice: {"axis": "axial", "at": 0, "thick": 12} or "off"');
      oneOf(a.axis, ['axial', 'sagittal', 'coronal'], 'slice axis');
      if (a.at !== undefined) { num(a.at, 'slice at'); if (a.at < -1 || a.at > 1) throw new Error('slice at: -1 to 1'); }
      if (a.thick !== undefined) { num(a.thick, 'slice thick (mm)'); if (a.thick < 1 || a.thick > 100) throw new Error('slice thick: 1 to 100 mm'); }
      return { op, args: [{ axis: a.axis, at: a.at ?? 0, thick: a.thick ?? 12 }] };
    case 'view': return { op, args: [oneOf(a, VIEWS, 'view')] };
    case 'play': return { op, args: [oneOf(a, CLIPS, 'play')] };
    case 'pause': return { op, args: [] };
    case 'frame': { num(a, 'frame'); if (a < 0 || a > 1) throw new Error('frame: 0 to 1 (a share of the clip)'); return { op, args: [a] }; }
    case 'mode': return { op, args: [oneOf(a, MODES, 'mode')] };
    case 'addPin': {
      if (!isObj(a)) throw new Error('addPin: {"x": 0, "y": 0, "z": 0, "label": "", "pain": 0}');
      const p = { x: num(a.x, 'addPin x'), y: num(a.y, 'addPin y'), z: num(a.z, 'addPin z') };
      if (Math.abs(p.x) > 1 || Math.abs(p.y) > 1 || Math.abs(p.z) > 1) throw new Error('addPin: x, y, z are metres in the model frame, within 1');
      if (a.label !== undefined) { if (typeof a.label !== 'string') throw new Error('addPin label: text'); p.label = a.label.slice(0, 80); }
      if (a.pain !== undefined) { num(a.pain, 'addPin pain'); p.pain = Math.max(0, Math.min(10, Math.round(a.pain))); }
      return { op, args: [p] };
    }
    case 'clearPins': return { op, args: [] };
  }
  throw new Error(`unknown command "${op}"`);
}

// Parse text into a checked list. Throws with a plain message on anything that is not a JSON array of known
// commands.
export function parseCommands(text) {
  if (typeof text !== 'string') throw new Error('commands come as JSON text');
  let data;
  try { data = JSON.parse(text); } catch (e) { throw new Error(`not JSON: ${e.message}`); }
  return checkCommands(data);
}
export function checkCommands(data) {
  if (!Array.isArray(data)) throw new Error('a JSON array of commands is needed, e.g. [{"set": ["wrist_flex", -30]}]');
  if (data.length > MAX_COMMANDS) throw new Error(`at most ${MAX_COMMANDS} commands`);
  return data.map((c, i) => { try { return normalise(c); } catch (e) { throw new Error(`command ${i + 1}: ${e.message}`); } });
}

// Apply a checked list through an api object whose methods have the commands' names.
export function runCommands(list, api) {
  const done = [];
  for (const { op, args } of list) { api[op](...args); done.push(op); }
  return done;
}
