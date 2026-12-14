import { describe, expect, it } from "vitest";
import {
  filterQuery,
  ilikePattern,
  isOverdue,
  normaliseWebsite,
  parseFilters,
  parseTags,
} from "./crm-core";

describe("crm filters", () => {
  it("parses, defaults and round-trips the query string", () => {
    const f = parseFilters({
      q: " Пратки ",
      sort: "updated",
      page: "2",
      view: "board",
      stage: "bad",
    });
    expect(f).toMatchObject({ q: "Пратки", sort: "updated", page: 2, view: "board", stage: null });
    expect(filterQuery(f)).toBe(
      "?q=%D0%9F%D1%80%D0%B0%D1%82%D0%BA%D0%B8&sort=updated&page=2&view=board",
    );
    expect(filterQuery(f, { page: 1, view: "list" })).toBe(
      "?q=%D0%9F%D1%80%D0%B0%D1%82%D0%BA%D0%B8&sort=updated",
    );
    expect(parseFilters({ sort: "drop table", page: "-3" })).toMatchObject({
      sort: "name",
      page: 1,
    });
  });
});

describe("parseTags", () => {
  it("splits, trims and drops duplicates ignoring case", () => {
    expect(parseTags(" транспорт, София;  ключов клиент ,ТРАНСПОРТ,,")).toEqual([
      "транспорт",
      "София",
      "ключов клиент",
    ]);
    expect(parseTags(Array.from({ length: 30 }, (_, i) => `t${i}`).join(","))).toHaveLength(20);
  });
});

describe("helpers", () => {
  it("escapes ilike patterns", () => {
    expect(ilikePattern("50%_off,(x)")).toBe("%50\\%\\_off  x %");
  });
  it("normalises websites", () => {
    expect(normaliseWebsite("firma.bg")).toBe("https://firma.bg");
    expect(normaliseWebsite("http://firma.bg/")).toBe("http://firma.bg");
    expect(normaliseWebsite("not a site")).toBeNull();
    expect(normaliseWebsite("")).toBeNull();
  });
  it("knows overdue tasks", () => {
    expect(isOverdue("2026-12-01", "open", "2026-12-13")).toBe(true);
    expect(isOverdue("2026-12-13", "open", "2026-12-13")).toBe(false);
    expect(isOverdue("2026-12-01", "done", "2026-12-13")).toBe(false);
  });
});
