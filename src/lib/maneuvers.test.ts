import { describe, expect, it } from "vitest";
import { detectManeuvers, maneuverCue, progressOn, resample } from "./maneuvers";
const d = 0.0009;
describe("official-shape maneuver guidance", () => {
  it("keeps straight travel free of maneuver prompts", () => {
    expect(detectManeuvers([[0, 0], [0, d * 3]])).toEqual([]);
  });
  it("recognizes a right turn from east to south", () => {
    const m = detectManeuvers([[0, 0], [0, d * 3], [-d * 3, d * 3]]);
    expect(m).toHaveLength(1);
    expect(m[0]?.type).toBe("turn"); expect(m[0]?.side).toBe("right");
  });
  it("recognizes a left turn from east to north", () => {
    expect(detectManeuvers([[0, 0], [0, d * 3], [d * 3, d * 3]])[0]?.side).toBe("left");
  });
  it("recognizes a sharp right curve", () => {
    expect(detectManeuvers([[0, 0], [0, d * 3], [-d * 2, d]])[0]?.type).toBe("sharp");
  });
  it("recognizes a return without changing the route", () => {
    const line: [number, number][] = [[0, 0], [0, d * 3], [0.0001, d * 3], [0.0001, 0]];
    const original = JSON.stringify(line);
    expect(detectManeuvers(line)[0]?.type).toBe("uturn");
    expect(JSON.stringify(line)).toBe(original);
  });
  it("does not invent a roundabout from winding geometry", () => {
    const line: [number, number][] = [[0, 0], [0, d * 3], [-d, d * 3], [-d, d * 4], [0, d * 4], [0, d * 6]];
    const m = detectManeuvers(line);
    expect(m.length).toBeGreaterThan(0);
    expect(m.some((x) => x.type === "roundabout")).toBe(false);
  });
  it("retains the final location in the analysis track", () => {
    const t = resample([[0, 0], [0, 0.00003]]);
    expect(t.pts.at(-1)).toEqual([0, 0.00003]);
    expect(t.cum.at(-1)).toBeGreaterThan(3);
  });
  it("finds the correct progress when GPS starts in the middle of a route", () => {
    const t = resample([[0, 0], [0, 0.2]]);
    const p = progressOn(t, { lat: 0, lon: 0.1 });
    expect(p.along).toBeGreaterThan(11000); expect(p.along).toBeLessThan(11200);
    expect(p.distance).toBeLessThan(6);
  });
});
describe("spoken maneuver cues", () => {
  it("gives an advance cue before a turn", () => {
    expect(maneuverCue(300, false, false)).toBe("far");
    expect(maneuverCue(100, false, false)).toBe("far");
  });
  it("gives a second cue close to the turn", () => {
    expect(maneuverCue(60, true, false)).toBe("near");
  });
  it("does not repeat cues or announce passed turns", () => {
    expect(maneuverCue(280, true, false)).toBeNull();
    expect(maneuverCue(60, true, true)).toBeNull();
    expect(maneuverCue(-30, false, false)).toBeNull();
  });
});
