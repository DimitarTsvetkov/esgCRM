import { describe, expect, it } from "vitest";
import { checkVat, splitVatNumber } from "./vies";

const reply = (status: number, body: unknown) =>
  (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe("VIES", () => {
  it("splits VAT numbers", () => {
    expect(splitVatNumber("de 123 456 789")).toEqual({ country: "DE", number: "123456789" });
    expect(splitVatNumber("GR123456789")).toEqual({ country: "EL", number: "123456789" });
    expect(splitVatNumber("123456789", "AT")).toEqual({ country: "AT", number: "123456789" });
    expect(splitVatNumber("??")).toBeNull();
  });

  it("reads a valid answer with a consultation number", async () => {
    let sent: unknown;
    const f = (async (_url: string, init: RequestInit) => {
      sent = JSON.parse(String(init.body));
      return new Response(
        JSON.stringify({
          valid: true,
          requestDate: "2026-12-13T10:00:00Z",
          requestIdentifier: "WAPIAAAA123",
          name: "BEISPIEL GMBH",
          address: "---",
        }),
      );
    }) as unknown as typeof fetch;
    const r = await checkVat(
      { country: "DE", number: "123456789" },
      { fetch: f, requester: { country: "BG", number: "131468980" } },
    );
    expect(sent).toEqual({
      countryCode: "DE",
      vatNumber: "123456789",
      requesterMemberStateCode: "BG",
      requesterNumber: "131468980",
    });
    expect(r).toEqual({
      status: "valid",
      checkedAt: "2026-12-13T10:00:00Z",
      requestId: "WAPIAAAA123",
      name: "BEISPIEL GMBH",
      address: null,
    });
  });

  it("tells invalid from unavailable", async () => {
    expect(
      (await checkVat({ country: "DE", number: "1" }, { fetch: reply(200, { valid: false }) }))
        .status,
    ).toBe("invalid");
    const down = await checkVat(
      { country: "DE", number: "1" },
      { fetch: reply(500, { actionSucceed: false, errorWrappers: [{ error: "MS_UNAVAILABLE" }] }) },
    );
    expect(down).toMatchObject({ status: "unavailable", error: "MS_UNAVAILABLE" });
    const broken = await checkVat(
      { country: "DE", number: "1" },
      {
        fetch: (async () => {
          throw new TypeError("fetch failed");
        }) as unknown as typeof fetch,
      },
    );
    expect(broken.status).toBe("unavailable");
  });
});
