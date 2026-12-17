// Geometry hints never modify the official course. Roundabouts require explicit source data.
export type ManeuverType = "slight" | "turn" | "sharp" | "uturn" | "roundabout";
export type Maneuver = { at: number; lat: number; lon: number; type: ManeuverType; side: "left" | "right" };
export type Track = { pts: [number, number][]; cum: number[] };
const R = 6371000;
const rad = (d: number) => (d * Math.PI) / 180;
export function meters(a: [number, number], b: [number, number]) {
  return Math.hypot(rad(b[1] - a[1]) * Math.cos(rad((a[0] + b[0]) / 2)), rad(b[0] - a[0])) * R;
}
function bearing(a: [number, number], b: [number, number]) {
  const y = Math.sin(rad(b[1] - a[1])) * Math.cos(rad(b[0]));
  const x = Math.cos(rad(a[0])) * Math.sin(rad(b[0])) - Math.sin(rad(a[0])) * Math.cos(rad(b[0])) * Math.cos(rad(b[1] - a[1]));
  return Math.atan2(y, x) * 180 / Math.PI;
}
const norm = (d: number) => ((d % 360) + 540) % 360 - 180;
/** Derived samples are for progress and analysis only, never displayed as a replacement shape. */
export function resample(line: [number, number][], step = 10): Track {
  const pts: [number, number][] = [], cum: number[] = [];
  const first = line[0];
  if (!first || !Number.isFinite(step) || step <= 0) return { pts, cum };
  pts.push(first); cum.push(0);
  let carry = 0, total = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i];
    if (!a || !b) continue;
    const d = meters(a, b);
    if (!Number.isFinite(d) || d === 0) continue;
    let t = step - carry;
    while (t <= d) {
      const f = t / d;
      pts.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
      cum.push(total + t); t += step;
    }
    carry = d - (t - step); total += d;
  }
  const last = line[line.length - 1];
  if (last && total > (cum[cum.length - 1] ?? 0)) { pts.push(last); cum.push(total); }
  return { pts, cum };
}
export function detectManeuvers(line: [number, number][]): Maneuver[] {
  const w = 3;
  const { pts, cum } = resample(line);
  const n = pts.length;
  if (n < 2 * w + 1) return [];
  const seg: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    if (a && b) seg.push(bearing(a, b));
  }
  const delta: number[] = new Array(n).fill(0);
  for (let i = w; i < n - w; i++) {
    const a = pts[i - w], b = pts[i], c = pts[i + w];
    if (a && b && c) delta[i] = norm(bearing(b, c) - bearing(a, b));
  }
  const out: Maneuver[] = [];
  let i = w;
  while (i < n - w) {
    if (Math.abs(delta[i] ?? 0) < 35) { i++; continue; }
    let j = i, gap = 0;
    while (j + 1 < n - w && gap < 3) { j++; if (Math.abs(delta[j] ?? 0) < 20) gap++; else gap = 0; }
    j -= gap;
    let net = 0;
    for (let k = Math.max(0, i - w); k < Math.min(seg.length - 1, j + w); k++) {
      net += norm((seg[k + 1] ?? 0) - (seg[k] ?? 0));
    }
    let peak = i;
    for (let k = i; k <= j; k++) if (Math.abs(delta[k] ?? 0) > Math.abs(delta[peak] ?? 0)) peak = k;
    // An S-curve or loop alone does not prove a roundabout or its exit.
    const a = Math.abs(norm(net));
    const type = a >= 155 ? "uturn" : a >= 115 ? "sharp" : a >= 55 ? "turn" : a >= 30 ? "slight" : null;
    const p = pts[peak], at = cum[peak];
    if (type && p && at !== undefined) out.push({ at, lat: p[0], lon: p[1], type, side: net >= 0 ? "right" : "left" });
    i = j + w;
  }
  return out;
}
/** First fix searches the entire route; subsequent fixes prefer nearby progress to avoid crossing jumps. */
export function progressOn(track: Track, p: { lat: number; lon: number }, hint?: number) {
  let best = 0, bd = Infinity;
  const search = (from: number, to: number) => {
    for (let k = from; k < to; k++) {
      const pt = track.pts[k];
      if (!pt) continue;
      const d = meters(pt, [p.lat, p.lon]);
      if (d < bd) { bd = d; best = k; }
    }
  };
  if (hint === undefined) search(0, track.pts.length);
  else {
    search(Math.max(0, hint - 20), Math.min(track.pts.length, hint + 80));
    if (bd > 120) search(0, track.pts.length);
  }
  return { index: best, along: track.cum[best] ?? 0, distance: bd };
}
/** One advance and one near cue per maneuver; mute, stopped GPS and off-route are gated by caller. */
export function maneuverCue(distance: number, far: boolean, near: boolean): "far" | "near" | null {
  if (!Number.isFinite(distance) || distance < -10 || distance > 320) return null;
  if (distance <= 70) return near ? null : "near";
  return far ? null : "far";
}
const sideWord = (s: "left" | "right") => s === "right" ? "à direita" : "à esquerda";
export function maneuverText(m: Maneuver) {
  switch (m.type) {
    case "roundabout": return "Siga o percurso na rotatória";
    case "uturn": return "Faça o retorno";
    case "sharp": return `Curva acentuada ${sideWord(m.side)}`;
    case "turn": return `Vire ${sideWord(m.side)}`;
    default: return `Curva suave ${sideWord(m.side)}`;
  }
}
