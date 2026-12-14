import { describe, expect, it } from "vitest";
import { sumExact } from "./index";

describe("sumExact", () => {
  it("adds without floating-point drift", () => {
    expect(sumExact(["0.1", "0.2"]).toString()).toBe("0.3");
  });

  it("returns zero for an empty list", () => {
    expect(sumExact([]).isZero()).toBe(true);
  });
});
