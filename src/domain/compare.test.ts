import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { changeRate, compareWithBaseline, decodeBaseline } from "./compare";
import { decodeDataset } from "./dataset";
import { drug } from "./domain.fixture";
import { formatSignedYen } from "./money";
import { calculate } from "./sheet";

const drugs = new Map(
  [
    drug({ code: "A", name: "少し下がる薬", priceSen: 1000 }),
    drug({ code: "B", name: "大きく上がる薬", priceSen: 5000 }),
    drug({ code: "NEW", name: "新しい薬", priceSen: 90000 }),
  ].map((d) => [d.code, d]),
);
const baseline = decodeBaseline({ version: 1, prices: [["A", 1200], ["B", 3000], ["GONE", 1]] });
const line = (code: string, quantity: string) => ({ code, quantity });

describe("改定前との比較", () => {
  test("両方の薬価がある薬だけを合計し、差の大きい順に並べる", () => {
    const sheet = calculate([line("A", "2.5"), line("B", "1"), line("NEW", "1"), line("GONE", "1"), line("A", "")], drugs);
    expect(compareWithBaseline(sheet, baseline)).toEqual({
      rows: [
        { code: "B", name: "大きく上がる薬", before: 3000n, after: 5000n },
        { code: "A", name: "少し下がる薬", before: 3000n, after: 2500n },
      ],
      before: 6000n,
      after: 7500n,
      missing: ["新しい薬"], // 未入力の行と、今の薬価がない薬は、そもそも合計に入っていない
    });
  });
  test("割合", () => {
    expect(changeRate(3000n, 2500n)).toBe("−16.7%");
    expect(changeRate(6000n, 7500n)).toBe("+25.0%");
    expect(changeRate(1000n, 1000n)).toBe("±0.0%");
    expect(changeRate(0n, 0n)).toBeNull();
  });
  test("差額の表示", () => {
    expect([-123456n, 50n, 0n].map(formatSignedYen)).toEqual(["−1,234.56円", "+0.50円", "±0.00円"]);
  });
  test("形式が違えば読まない", () => {
    expect(() => decodeBaseline({ version: 2, prices: [] })).toThrow();
    expect(() => decodeBaseline({ version: 1, prices: [["A", 1.5]] })).toThrow();
  });
});

test("公開する改定前のデータが、今のデータと対応している", () => {
  const read = (name: string) => JSON.parse(readFileSync(`public/data/${name}.json`, "utf8"));
  const raw = read("baseline");
  const current = decodeDataset(read("yakka"));
  const known = decodeBaseline(raw);
  // 適用日が 4 月 1 日より前の区分があっても、最新の区分は必ず改定後のもの
  const latest = current.sources.map((s) => s.effectiveDate).sort().at(-1)!;
  expect(raw.asOf).toMatch(/^\d{4}-03-31$/);
  expect(latest > raw.asOf).toBe(true);
  expect(current.drugs.filter((d) => known.has(d.code)).length).toBeGreaterThan(current.drugs.length * 0.6);
});
