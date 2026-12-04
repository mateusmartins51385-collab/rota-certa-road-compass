import { describe, expect, it } from "vitest";
import { detectManeuvers } from "./maneuvers";

const d = 0.0009; // ~100 m
describe("detectManeuvers", () => {
  it("straight line has no maneuvers", () => {
    expect(detectManeuvers([[0, 0], [0, d * 3]])).toEqual([]);
  });
  it("east then south is a right turn", () => {
    const m = detectManeuvers([[0, 0], [0, d * 3], [-d * 3, d * 3]]);
    expect(m.length).toBe(1);
    expect(m[0]!.type).toBe("turn");
    expect(m[0]!.side).toBe("right");
  });
  it("east then north is a left turn", () => {
    const m = detectManeuvers([[0, 0], [0, d * 3], [d * 3, d * 3]]);
    expect(m[0]!.side).toBe("left");
  });
  it("going back is a U-turn", () => {
    const m = detectManeuvers([[0, 0], [0, d * 3], [0.0001, d * 3], [0.0001, 0]]);
    expect(m[0]!.type).toBe("uturn");
  });
});
