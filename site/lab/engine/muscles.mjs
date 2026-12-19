// Pure maths for "muscles working": the length of each muscle's straight-line stand-in against the pose as
// scanned, its rate of change, and a label for what it is doing. No DOM, no three.js.
// This is geometry from the joint angles: lengthening or shortening of a line, not a muscle force and not a
// measured activation.
import { pathLength } from '../../viewer/pose.mjs';
import { transformPoint } from './blend.mjs';

export const STATES = ['lengthening', 'shortening', 'holding', 'resting'];

// Defaults: a line counts as moving when it changes faster than 2 % of its rest length per second, and as held away
// from rest when it is more than 1 % longer or shorter than at rest.
export const THRESHOLDS = { moving_pct_s: 2, held_pct: 1 };

// What a line is doing, from its rate of change (% of rest length per second). A still line is "holding" only
// when the scene says something holds the joint still against effort (an isometric hold, a push against the
// hand); otherwise it is "resting", whatever its length: geometry alone cannot tell a held muscle from a relaxed
// one.
export function classify(pct, velocity, resisted = false, th = THRESHOLDS) {
  if (velocity > th.moving_pct_s) return 'lengthening';
  if (velocity < -th.moving_pct_s) return 'shortening';
  if (resisted) return 'holding';
  return 'resting';
}

// For colour only: whether a still line sits longer or shorter than at rest (beyond held_pct), or near rest.
export const restingShade = (pct, th = THRESHOLDS) => (pct > th.held_pct ? 'longer' : pct < -th.held_pct ? 'shorter' : 'rest');

// The length of a line through points given in the model's frame, each on a segment, under segment matrices.
export function lineLength(points, mats) {
  return pathLength(points.map((p) => transformPoint(mats[p.seg], p.at)));
}

// Smooth the rate of change so a slider drag reads as a steady movement: an exponential moving average with time
// constant tau seconds. Returns the new smoothed rate.
export function smoothRate(prev, raw, dt, tau = 0.25) {
  if (!(dt > 0)) return prev;
  const k = 1 - Math.exp(-dt / tau);
  return prev + k * (raw - prev);
}

// One step for every line: lengths now, previous lengths, rest lengths and smoothed rates in; a report out.
export function step(lines, mats, dt, resistedNames = []) {
  return lines.map((l) => {
    const len = lineLength(l.points, mats);
    const pct = (len / l.rest - 1) * 100;
    const raw = l.prevPct === undefined || !(dt > 0) ? 0 : (pct - l.prevPct) / dt;
    l.rate = smoothRate(l.rate || 0, raw, dt);
    if (Math.abs(l.rate) < 1e-3) l.rate = 0;
    l.prevPct = pct;
    return {
      name: l.name,
      length_mm: +(len * 1000).toFixed(1),
      length_change_pct: +pct.toFixed(2),
      velocity: +l.rate.toFixed(2),
      working: classify(pct, l.rate, resistedNames.includes(l.name)),
    };
  });
}

// A plain sentence for an exercise: which lines lengthen and which shorten now.
export function describe(report) {
  const by = (s) => report.filter((r) => r.working === s).map((r) => r.name);
  const list = (xs) => (xs.length ? xs.join(', ') : 'none');
  return `Lengthening: ${list(by('lengthening'))}. Shortening: ${list(by('shortening'))}. Holding: ${list(by('holding'))}.`;
}
