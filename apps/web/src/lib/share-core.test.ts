import { describe, expect, it } from "vitest";
import { expiryFrom, isExpiryDays, isShareToken, linkState, shareUrl } from "./share-core";

describe("share-core", () => {
  const now = new Date("2026-12-13T12:00:00Z");
  it("tells active, expired and revoked links apart", () => {
    expect(linkState({ revokedAt: null, expiresAt: "2026-12-14T00:00:00Z" }, now)).toBe("active");
    expect(linkState({ revokedAt: null, expiresAt: "2026-12-13T12:00:00Z" }, now)).toBe("expired");
    expect(
      linkState({ revokedAt: "2026-12-01T00:00:00Z", expiresAt: "2027-01-01T00:00:00Z" }, now),
    ).toBe("revoked");
  });
  it("builds the address and checks input", () => {
    const token = "f".repeat(64);
    expect(shareUrl("https://app.example.com/", "en", token)).toBe(
      `https://app.example.com/en/s/${token}`,
    );
    expect(isShareToken(token)).toBe(true);
    expect(isShareToken("x")).toBe(false);
    expect(isExpiryDays(30)).toBe(true);
    expect(isExpiryDays(31)).toBe(false);
    expect(expiryFrom(now, 7).toISOString()).toBe("2026-12-20T12:00:00.000Z");
  });
});
