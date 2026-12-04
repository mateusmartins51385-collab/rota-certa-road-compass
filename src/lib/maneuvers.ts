// Turn-by-turn hints derived only from the official route geometry (never changes the course).
export type ManeuverType = "slight" | "turn" | "sharp" | "uturn" | "roundabout";
export type Maneuver = { at: number; lat: number; lon: number; type: ManeuverType; side: "left" | "right" };
export type Track = { pts: [number, number][]; cum: number[] };

const R = 6371000;
const rad = (d: number) => (d * Math.PI) / 180;
export function meters(a: [number, number], b: [number, number]) {
  const x = rad(b[1] - a[1]) * Math.cos(rad((a[0] + b[0]) / 2));
  const y = rad(b[0] - a[0]);
  return Math.hypot(x, y) * R;
}
function bearing(a: [number, number], b: [number, number]) {
  const y = Math.sin(rad(b[1] - a[1])) * Math.cos(rad(b[0]));
  const x = Math.cos(rad(a[0])) * Math.sin(rad(b[0])) - Math.sin(rad(a[0])) * Math.cos(rad(b[0])) * Math.cos(rad(b[1] - a[1]));
  return (Math.atan2(y, x) * 180) / Math.PI;
}
const norm = (d: number) => ((d % 360) + 540) % 360 - 180;

/** Resample the line every `step` meters along the original geometry. */
export function resample(line: [number, number][], step = 10): Track {
  const pts: [number, number][] = [];
  const cum: number[] = [];
  if (!line.length) return { pts, cum };
  pts.push(line[0]!); cum.push(0);
  let carry = 0, total = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!, b = line[i]!;
    const d = meters(a, b);
    let t = step - carry;
    while (t <= d) {
      const f = t / d;
      pts.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
      cum.push(total + t);
      t += step;
    }
    carry = d - (t - step);
    total += d;
  }
  return { pts, cum };
}

export function detectManeuvers(line: [number, number][]): Maneuver[] {
  const step = 10, w = 3; // compare 30 m before vs 30 m after
  const { pts, cum } = resample(line, step);
  const n = pts.length;
  if (n < 2 * w + 1) return [];
  const seg: number[] = [];
  for (let i = 0; i < n - 1; i++) seg.push(bearing(pts[i]!, pts[i + 1]!));
  const delta: number[] = new Array(n).fill(0);
  for (let i = w; i < n - w; i++) delta[i] = norm(bearing(pts[i]!, pts[i + w]!) - bearing(pts[i - w]!, pts[i]!));
  const out: Maneuver[] = [];
  let i = w;
  while (i < n - w) {
    if (Math.abs(delta[i]!) < 35) { i++; continue; }
    // group the curve: consecutive points with notable rotation (allow small gaps)
    let j = i, gap = 0;
    while (j + 1 < n - w && gap < 3) { j++; if (Math.abs(delta[j]!) < 20) gap++; else gap = 0; }
    j -= gap;
    let net = 0, abs = 0;
    for (let k = Math.max(0, i - w); k < Math.min(seg.length - 1, j + w); k++) {
      const d = norm(seg[k + 1]! - seg[k]!);
      net += d; abs += Math.abs(d);
    }
    let peak = i;
    for (let k = i; k <= j; k++) if (Math.abs(delta[k]!) > Math.abs(delta[peak]!)) peak = k;
    const span = cum[j]! - cum[i]!;
    const side = net >= 0 ? "right" : "left";
    let type: ManeuverType | null = null;
    if (abs > 200 && span < 160 && abs > Math.abs(net) * 1.6) type = "roundabout";
    else {
      const a = Math.abs(net);
      if (a >= 155) type = "uturn";
      else if (a >= 115) type = "sharp";
      else if (a >= 55) type = "turn";
      else if (a >= 30) type = "slight";
    }
    if (type) out.push({ at: cum[peak]!, lat: pts[peak]![0], lon: pts[peak]![1], type, side });
    i = j + w;
  }
  return out;
}

/** Distance along the track nearest to the position, searching forward from a hint index. */
export function progressOn(track: Track, p: { lat: number; lon: number }, hint = 0) {
  let best = -1, bd = Infinity;
  const from = Math.max(0, hint - 30), to = Math.min(track.pts.length, hint + 400);
  for (let k = from; k < to; k++) {
    const d = meters(track.pts[k]!, [p.lat, p.lon]);
    if (d < bd) { bd = d; best = k; }
  }
  if (bd > 120) for (let k = 0; k < track.pts.length; k++) {
    const d = meters(track.pts[k]!, [p.lat, p.lon]);
    if (d < bd) { bd = d; best = k; }
  }
  return { index: Math.max(0, best), along: track.cum[Math.max(0, best)] ?? 0 };
}

const sideWord = (s: "left" | "right") => (s === "right" ? "à direita" : "à esquerda");
export function maneuverText(m: Maneuver) {
  switch (m.type) {
    case "roundabout": return `Na rotatória, saia ${sideWord(m.side)}`;
    case "uturn": return "Faça o retorno";
    case "sharp": return `Curva acentuada ${sideWord(m.side)}`;
    case "turn": return `Vire ${sideWord(m.side)}`;
    default: return `Mantenha-se ${sideWord(m.side)}`;
  }
}
