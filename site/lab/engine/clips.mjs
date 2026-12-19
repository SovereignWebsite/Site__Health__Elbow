// Pure data and maths for the lab's poses and animations: pose presets, exercise loops as key poses over time, and
// the mapping of Simulation's synthetic H3 stroke onto this rig. No DOM, no three.js.

export const RANGES = { elbow_flex: [0, 130], pro_sup: [-90, 90], wrist_flex: [-70, 70], wrist_dev: [-25, 35] };

export const EXTENSORS = ['ECRB', 'ECRL', 'extensor digitorum', 'ECU'];

// Positions clinicians use (as poses only). pro_sup +90 is full pronation (palm down or back), wrist_flex positive
// is flexion, negative extension.
export const PRESETS = {
  mills: { label: "Mill's position", pose: { elbow_flex: 0, pro_sup: 90, wrist_flex: 70, wrist_dev: 0 }, arrow: null,
    text: 'Elbow straight, forearm turned palm down (pronated), wrist bent down (flexed): the wrist extensors, ECRB among them, are drawn out.' },
  cozens: { label: "Cozen's position", pose: { elbow_flex: 90, pro_sup: 90, wrist_flex: -45, wrist_dev: 0 }, arrow: 'resist', resisted: EXTENSORS,
    text: 'Elbow bent about 90 degrees, forearm pronated, wrist bent back (extended) while a hand pushes it the other way (the arrow): the wrist extensors work against the push.' },
  neutral: { label: 'Neutral', pose: { elbow_flex: 90, pro_sup: 0, wrist_flex: 0, wrist_dev: 0 }, arrow: null, text: '' },
};

// Exercises as loops of key poses. Each key: { t (seconds), pose, resisted?: [line names held against effort],
// arrow?: 'resist' }. Between keys the pose moves with a smooth (cosine) ease; the clip loops at its last key.
const P = (elbow_flex, pro_sup, wrist_flex, wrist_dev = 0) => ({ elbow_flex, pro_sup, wrist_flex, wrist_dev });
export const EXERCISES = {
  isometric: {
    label: 'Isometric wrist extension',
    text: 'The wrist stays still, level with the forearm, while a hand or a band pushes the back of the hand down (the arrow). Nothing moves, so no line changes length: the wrist extensors hold.',
    keys: [
      { t: 0, pose: P(90, 90, 0), resisted: EXTENSORS, arrow: 'resist' },
      { t: 5, pose: P(90, 90, 0), resisted: EXTENSORS, arrow: 'resist' },
      { t: 5.01, pose: P(90, 90, 0) },
      { t: 7, pose: P(90, 90, 0) },
    ],
  },
  eccentric: {
    label: 'Slow lowering (eccentric) wrist extension',
    text: 'Forearm on a table, palm down, elbow bent about 90 degrees: the wrist lowers slowly from bent back to bent down over about four seconds, then is lifted back up (often with the other hand).',
    keys: [
      { t: 0, pose: P(90, 90, -50) },
      { t: 4, pose: P(90, 90, 40) },
      { t: 5.5, pose: P(90, 90, -50) },
      { t: 6, pose: P(90, 90, -50) },
    ],
  },
  tyler: {
    label: 'Twist bar (Tyler twist)',
    text: 'The wrist starts bent back holding the bar, the arms straighten in front, then the wrist slowly lets the bar untwist into flexion while the forearm stays palm down.',
    keys: [
      { t: 0, pose: P(90, 90, -50) },
      { t: 1.5, pose: P(10, 90, -50) },
      { t: 5.5, pose: P(10, 90, 40) },
      { t: 7, pose: P(90, 90, -50) },
      { t: 7.5, pose: P(90, 90, -50) },
    ],
  },
  rotation: {
    label: 'Forearm rotation with a light weight',
    text: 'Elbow bent about 90 degrees, wrist level: the forearm turns slowly from palm up to palm down and back.',
    keys: [
      { t: 0, pose: P(90, -80, 0) },
      { t: 3, pose: P(90, 80, 0) },
      { t: 6, pose: P(90, -80, 0) },
    ],
  },
  grip: {
    label: 'Grip',
    text: 'Closing the hand is not modelled here (the fingers are fixed as scanned), so this shows only the wrist held level, thumb up, with the elbow bent.',
    keys: [
      { t: 0, pose: P(90, 0, 0) },
      { t: 4, pose: P(90, 0, 0) },
    ],
  },
};

export const ease = (k) => (1 - Math.cos(Math.PI * Math.max(0, Math.min(1, k)))) / 2;

// The clip's length in seconds.
export const clipDuration = (clip) => clip.keys[clip.keys.length - 1].t;

// The pose (and flags) of a key-pose clip at time t seconds, looping.
export function sampleClip(clip, t) {
  const keys = clip.keys, T = clipDuration(clip);
  const tt = T > 0 ? ((t % T) + T) % T : 0;
  let i = keys.findIndex((k) => k.t > tt);
  if (i <= 0) i = i === 0 ? 1 : keys.length - 1;
  const a = keys[i - 1], b = keys[i];
  const k = b.t > a.t ? ease((tt - a.t) / (b.t - a.t)) : 1;
  const pose = {};
  for (const j of Object.keys(a.pose)) pose[j] = a.pose[j] + k * (b.pose[j] - a.pose[j]);
  return { pose, resisted: a.resisted || [], arrow: a.arrow || null, t: tt };
}

// Simulation's H3 series (Rajagopal2016): pro_sup_r is 0 at full supination and 90 at neutral, so this rig's
// pro_sup = pro_sup_r - 90, as the viewer does. The wrist is held as scanned, as the viewer does.
export const RAJAGOPAL_PS_OFFSET = -90;
export const H3_SLOW = 20; // shown 20 times slower
export const H3_HOLD = 2.5; // seconds held at contact before the loop starts again

export function h3Sample(samples, t) {
  if (t <= samples[0].t) return samples[0];
  const last = samples[samples.length - 1];
  if (t >= last.t) return last;
  const i = samples.findIndex((x) => x.t >= t);
  const a = samples[i - 1], b = samples[i], k = (t - a.t) / (b.t - a.t);
  return { t, elbow_flex_r: a.elbow_flex_r + k * (b.elbow_flex_r - a.elbow_flex_r), pro_sup_r: a.pro_sup_r + k * (b.pro_sup_r - a.pro_sup_r) };
}
export const h3Pose = (s, rest) => ({ elbow_flex: s.elbow_flex_r, pro_sup: s.pro_sup_r + RAJAGOPAL_PS_OFFSET, wrist_flex: rest.wrist_flex, wrist_dev: rest.wrist_dev });

// The stroke as a clip in display seconds: the slowed stroke, then a hold at contact (the end of the series, where
// the profile puts peak speed at impact).
export function h3Clip(samples, rest) {
  const T = samples[samples.length - 1].t;
  return {
    label: 'Synthetic stroke (Simulation H3)',
    duration: T * H3_SLOW + H3_HOLD,
    at(t) {
      const D = T * H3_SLOW + H3_HOLD, tt = ((t % D) + D) % D;
      const st = Math.min(T, tt / H3_SLOW);
      return { pose: h3Pose(h3Sample(samples, st), rest), contact: tt >= T * H3_SLOW, resisted: [], arrow: tt >= T * H3_SLOW ? 'contact' : null, t: tt };
    },
  };
}

// Clamp each joint to the lab's ranges.
export function clampJoint(j, deg) {
  const r = RANGES[j];
  if (!r) throw new Error(`unknown joint ${j}`);
  const v = Number(deg);
  if (!Number.isFinite(v)) throw new Error(`${j}: not a number`);
  return Math.max(r[0], Math.min(r[1], v));
}
