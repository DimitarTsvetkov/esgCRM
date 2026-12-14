import { describe, expect, it } from "vitest";
import { authErrorKey, dbErrorKey, safeNextPath } from "./errors";

describe("error codes", () => {
  it("maps known auth errors and falls back to generic", () => {
    expect(authErrorKey({ code: "invalid_credentials" })).toBe("auth.invalidCredentials");
    expect(authErrorKey({ code: "something_new" })).toBe("generic");
    expect(authErrorKey(null)).toBe("generic");
  });
  it("maps database function errors", () => {
    expect(dbErrorKey({ message: "invitation_expired" })).toBe("invite.expired");
    expect(dbErrorKey({ message: "request_claimed" })).toBe("requests.claimed");
    expect(dbErrorKey({ message: "reason_required" })).toBe("requests.reasonRequired");
    expect(dbErrorKey({ message: "organization x must keep at least one active owner" })).toBe(
      "team.lastOwner",
    );
    expect(dbErrorKey({ message: "new row violates row-level security policy" })).toBe(
      "team.notAllowed",
    );
  });
});

describe("safeNextPath", () => {
  it("keeps local paths", () => {
    expect(safeNextPath("/invite/abc")).toBe("/invite/abc");
  });
  it("rejects other sites", () => {
    expect(safeNextPath("https://evil.example")).toBe("/dashboard");
    expect(safeNextPath("//evil.example")).toBe("/dashboard");
    expect(safeNextPath("/\\evil.example")).toBe("/dashboard");
    expect(safeNextPath(undefined)).toBe("/dashboard");
  });
});
