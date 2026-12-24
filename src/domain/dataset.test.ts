import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { CATEGORIES, decodeDataset } from "./dataset";
import { groupAlternatives } from "./alternatives";
import { buildIndex, search } from "./search";

// Go が書き出した公開用のファイルを、実際に TypeScript 側で読めるか確かめる。
// 毎日更新されるので、特定の薬価や件数には依存させない。
const dataset = decodeDataset(JSON.parse(readFileSync("public/data/yakka.json", "utf8")));

describe("公開する薬価データ", () => {
  test("4 区分がそろい、件数が記録と合う", () => {
    expect(dataset.sources.map((s) => s.category)).toEqual([...CATEGORIES]);
    for (const s of dataset.sources) {
      expect(dataset.drugs.filter((d) => d.category === s.category)).toHaveLength(s.count);
      expect(s.effectiveDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(new URL(s.pageUrl).host).toBe("www.mhlw.go.jp");
    }
  });
  test("コードは重複せず、薬価は正の整数", () => {
    expect(new Set(dataset.drugs.map((d) => d.code)).size).toBe(dataset.drugs.length);
    expect(dataset.drugs.every((d) => d.priceSen > 0 && d.spec !== "")).toBe(true);
  });
  test("コードの先頭 9 桁が同じ薬は、規格も同じ（安い薬を探す前提）", () => {
    for (const group of groupAlternatives(dataset.drugs).values()) {
      expect(new Set(group.map((d) => d.spec)).size, group[0]?.code).toBe(1);
    }
  });
  test("よく使われる薬が見つかる", () => {
    const { drugs, similar } = search(buildIndex(dataset.drugs), "あむろじぴん 5mg");
    expect(drugs.length).toBeGreaterThan(0);
    expect(similar).toBe(false);
    for (const d of drugs) expect(d.spec).not.toContain("2.5mg");
  });
});

test("形式の版が違えば読まない", () => {
  expect(() => decodeDataset({ version: 2, sources: [], drugs: [] })).toThrow();
  expect(() => decodeDataset({ version: 1, sources: [], drugs: [["A"]] })).toThrow();
});
