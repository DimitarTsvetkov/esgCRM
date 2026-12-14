import { describe, expect, it } from "vitest";
import { formatVerifyCode, generateVerifyCode, snapshotHash, validUntil } from "./snapshot";
import { EXAMPLE_SNAPSHOT } from "./example";

describe("snapshotHash", () => {
  it("is the same for the same content in any key order", () => {
    const copy = Object.fromEntries(
      Object.entries(structuredClone(EXAMPLE_SNAPSHOT)).reverse(),
    ) as typeof EXAMPLE_SNAPSHOT;
    expect(snapshotHash(copy)).toBe(snapshotHash(EXAMPLE_SNAPSHOT));
    expect(snapshotHash(EXAMPLE_SNAPSHOT)).toMatch(/^[0-9a-f]{64}$/);
  });

  it("changes when a figure changes", () => {
    const changed = {
      ...EXAMPLE_SNAPSHOT,
      totals: { ...EXAMPLE_SNAPSHOT.totals, totalKg: "1.000" },
    };
    expect(snapshotHash(changed)).not.toBe(snapshotHash(EXAMPLE_SNAPSHOT));
  });
});

describe("verify codes", () => {
  it("are 12 Crockford characters in three groups", () => {
    for (let i = 0; i < 200; i += 1) {
      expect(generateVerifyCode()).toMatch(
        /^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/,
      );
    }
  });

  it("read typed input forgivingly", () => {
    expect(formatVerifyCode("7k3m q9tx 4hde")).toBe("7K3M-Q9TX-4HDE");
    expect(formatVerifyCode("OOOO-IIII-LLLL")).toBe("0000-1111-1111");
    expect(formatVerifyCode("7K3M-Q9TX")).toBeNull();
    expect(formatVerifyCode("7K3M-Q9TX-4HDU")).toBeNull();
  });
});

describe("validUntil", () => {
  it("is one year after the issue date", () => {
    expect(validUntil(new Date("2026-12-13T08:00:00Z"))).toBe("2027-12-13");
  });
});
