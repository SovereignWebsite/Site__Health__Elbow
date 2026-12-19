// Pure helpers for "My elbow": checking pins and daily log entries (from the form or from an imported file),
// merging an import, and laying out the log chart. No DOM, no storage, no network.

export const PINS_KEY = 'elbow.pins.v1';
export const LOG_KEY = 'elbow.log.v1';
export const SEGMENT_NAMES = ['humerus', 'ulna', 'radius', 'hand'];

const score = (x) => { const v = Number(x); return Number.isFinite(v) && x !== '' && x !== null ? Math.max(0, Math.min(10, Math.round(v))) : null; };
const text = (x, n) => (typeof x === 'string' ? x.slice(0, n) : '');
const DATE = /^\d{4}-\d{2}-\d{2}$/;

// A pin: where it hurts, in the model's own frame (metres, the pose as scanned), on one segment so it follows the
// pose. Returns null if it is not a usable pin.
export function cleanPin(p) {
  if (!p || typeof p !== 'object') return null;
  const x = Number(p.x), y = Number(p.y), z = Number(p.z);
  if (![x, y, z].every((v) => Number.isFinite(v) && Math.abs(v) <= 1)) return null;
  const seg = SEGMENT_NAMES.includes(p.segment) ? p.segment : null;
  if (!seg) return null;
  return {
    id: typeof p.id === 'string' && /^[a-z0-9-]{1,40}$/i.test(p.id) ? p.id : null,
    x: +x.toFixed(5), y: +y.toFixed(5), z: +z.toFixed(5), segment: seg,
    label: text(p.label, 80), pain: score(p.pain) ?? 0,
    on: typeof p.on === 'string' ? text(p.on, 80) : '',
  };
}

// The segment a model-frame point most likely belongs to, by height along the arm as scanned (the arm hangs along
// y): above the elbow centre the humerus, below the wrist centre the hand, between the forearm (radius).
export function segmentForPoint(p, landmarks) {
  if (p[1] > 0.005) return 'humerus';
  if (p[1] < landmarks.wrist_centre[1]) return 'hand';
  return 'radius';
}

// A log entry: one day. Pain scores 0 to 10, optional pain-free grip in kg, a free note.
export function cleanEntry(e) {
  if (!e || typeof e !== 'object' || !DATE.test(e.date || '')) return null;
  const out = { date: e.date, rest: score(e.rest), activity: score(e.activity), worst: score(e.worst), grip_kg: null, note: text(e.note, 500) };
  const g = Number(e.grip_kg);
  if (e.grip_kg !== null && e.grip_kg !== undefined && e.grip_kg !== '' && Number.isFinite(g) && g >= 0 && g <= 200) out.grip_kg = +g.toFixed(1);
  if (out.rest === null && out.activity === null && out.worst === null && out.grip_kg === null && !out.note) return null;
  return out;
}

// Add or replace a day; the log stays sorted by date.
export function upsertEntry(log, entry) {
  const e = cleanEntry(entry);
  if (!e) return log;
  return [...log.filter((x) => x.date !== e.date), e].sort((a, b) => a.date.localeCompare(b.date));
}

// Read stored or imported text safely: whatever fails gives an empty list.
export function readList(textValue, clean) {
  try {
    const v = JSON.parse(textValue);
    return Array.isArray(v) ? v.map(clean).filter(Boolean) : [];
  } catch { return []; }
}

// An import file: { pins: [...], log: [...] }. Merged into what is here: pins by id (new ids kept), log by date
// (the imported day wins).
export function mergeImport(current, fileText) {
  let data;
  try { data = JSON.parse(fileText); } catch { throw new Error('That file is not JSON.'); }
  if (!data || typeof data !== 'object' || (!Array.isArray(data.pins) && !Array.isArray(data.log))) throw new Error('That file has no pins or log.');
  const pins = [...current.pins];
  for (const p of (data.pins || []).map(cleanPin).filter(Boolean)) {
    const i = pins.findIndex((q) => q.id && q.id === p.id);
    if (i >= 0) pins[i] = p; else pins.push(p);
  }
  let log = current.log;
  for (const e of data.log || []) log = upsertEntry(log, e);
  return { pins, log };
}

export function exportDocument(pins, log, now = new Date()) {
  return {
    about: 'My elbow: pins and a daily log kept in one browser, exported by the person who kept them. Not medical advice.',
    version: 1, exported: now.toISOString(), pins, log,
  };
}

// The chart: dates along x (one day apart at least), pain 0 to 10 up y. Returns polyline point strings for each
// series, the points themselves (for dots) and the axis ticks.
export const SERIES = [['rest', 'At rest'], ['activity', 'With activity'], ['worst', 'Worst']];
export function chartModel(log, { w = 600, h = 220, pad = { l: 34, r: 12, t: 12, b: 28 } } = {}) {
  const days = log.map((e) => Date.parse(e.date + 'T00:00:00Z') / 864e5);
  const d0 = days.length ? Math.min(...days) : 0, d1 = days.length ? Math.max(...days) : 1;
  const span = Math.max(1, d1 - d0);
  const X = (d) => pad.l + ((d - d0) / span) * (w - pad.l - pad.r);
  const Y = (v) => pad.t + (1 - v / 10) * (h - pad.t - pad.b);
  const series = SERIES.map(([key, label]) => {
    const pts = log.map((e, i) => (e[key] === null || e[key] === undefined ? null : [+X(days[i]).toFixed(1), +Y(e[key]).toFixed(1), e.date, e[key]])).filter(Boolean);
    return { key, label, points: pts, polyline: pts.map((p) => `${p[0]},${p[1]}`).join(' ') };
  });
  const yTicks = [0, 2, 4, 6, 8, 10].map((v) => ({ v, y: +Y(v).toFixed(1) }));
  const xTicks = log.length ? [...new Set([0, log.length - 1])].map((i) => ({ label: log[i].date, x: +X(days[i]).toFixed(1) })) : [];
  return { w, h, pad, series, yTicks, xTicks };
}
