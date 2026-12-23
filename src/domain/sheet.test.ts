import { describe, expect, test } from "vitest";
import { drug, sources } from "./domain.fixture";
import { csvFileName, toCsv } from "./csv";
import { calculate, deserializeLines, serializeLines } from "./sheet";

const drugs = new Map([
  drug({ code: "A", name: '内服"A",10mg', priceSen: 1010 }),
  drug({ code: "B", name: "=点眼液", category: "外用薬", spec: "5mL1瓶", priceSen: 8830 }),
].map((d) => [d.code, d]));

const sheet = calculate(
  [
    { code: "A", quantity: "２．５" },
    { code: "B", quantity: "3" },
    { code: "B2", quantity: "1" }, // 薬価データにないコード
    { code: "A", quantity: "" },
    { code: "A", quantity: "x" },
  ],
  drugs,
);

describe("明細の計算", () => {
  test("計算できる行だけを合計し、除いた行数を数える", () => {
    expect(sheet.rows.map((r) => r.amount)).toEqual([2525n, 26490n, null, null, null]);
    expect(sheet.total).toBe(29015n);
    expect(sheet.excluded).toBe(3);
  });
});

describe("保存と復元", () => {
  test("往復しても変わらない", () => {
    const lines = [{ code: "A", quantity: "2." }, { code: "B", quantity: "" }];
    expect(deserializeLines(serializeLines(lines))).toEqual(lines);
  });
  test.each([null, "", "{", "[]", '{"version":0,"lines":[]}', '{"version":1,"lines":{}}'])("壊れた内容 %j は空として扱う", (text) => {
    expect(deserializeLines(text)).toEqual([]);
  });
  test("形の合わない行と重複は捨てる", () => {
    const text = JSON.stringify({ version: 1, lines: [null, { code: 1, quantity: "1" }, { code: "A", quantity: "1" }, { code: "A", quantity: "2" }] });
    expect(deserializeLines(text)).toEqual([{ code: "A", quantity: "1" }]);
  });
});

describe("CSV", () => {
  test("BOM・CRLF・引用符・数式対策", () => {
    expect(toCsv(sheet, sources)).toBe(
      "\uFEFF" +
        [
          "品名,薬価基準コード,区分,メーカー,規格単位,数量,薬価(円),金額(円),薬価適用日",
          '"内服""A"",10mg",A,内用薬,A製薬,5mg1錠,2.5,10.10,25.25,2026-12-15',
          "'=点眼液,B,外用薬,A製薬,5mL1瓶,3,88.30,264.90,2026-12-04",
          "（薬価データにありません）,B2,,,,1,,,",
          '"内服""A"",10mg",A,内用薬,A製薬,5mg1錠,,10.10,,2026-12-15',
          '"内服""A"",10mg",A,内用薬,A製薬,5mg1錠,x,10.10,,2026-12-15',
          "合計,,,,,,,290.15,",
          "",
        ].join("\r\n"),
    );
  });
  test("ファイル名", () => {
    expect(csvFileName(new Date(2026, 0, 5, 3, 7))).toBe("薬価計算_20260105_0307.csv");
  });
});
