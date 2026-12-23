import { describe, expect, test } from "vitest";
import { toCsv } from "./csv";
import { drug, sources } from "./domain.fixture";
import { decodeText, mergeLines, parseImport } from "./import";
import { calculate } from "./sheet";

const A = "2171022F1010";
const B = "3319500A3075";
const drugs = new Map(
  [drug({ code: A, name: '内服"A",10mg' }), drug({ code: B, name: "=輸液\n改行", spec: "500mL1袋" })].map((d) => [d.code, d]),
);
const read = (text: string) => parseImport(text, drugs);
const want = [{ code: A, quantity: "2.5" }, { code: B, quantity: "1000" }];

describe("貼り付けの読み取り", () => {
  test.each([
    ["Excel からコピーした 2 列", `${A}\t2.5\r\n${B}\t1,000\r\n`],
    ["前後に別の列がある", `アムロ\t${A}\t2.5\t備考\n輸液\t${B}\t1000\t`],
    ["見出し付きで列の順番が違う", `数量\t品名\t薬価基準コード\n2.5\tアムロ\t${A}\n1000\t輸液\t${B}`],
    ["カンマ区切り", `${A},2.5\n${B},"1,000"`],
    ["空白区切り、全角、小文字", `２１７１０２２ｆ１０１０　２．５\n\n${B.toLowerCase()} 1000`],
  ])("%s", (_, text) => {
    expect(read(text)).toEqual({ lines: want, problems: [], combined: 0 });
  });

  test("同じ薬の行は数量を足す", () => {
    expect(read(`${A} 1.5\n${B} 1\n${A} 2\n${A}`)).toEqual({
      lines: [{ code: A, quantity: "3.5" }, { code: B, quantity: "1" }],
      problems: [],
      combined: 1,
    });
  });

  test("読めない行は、行番号と理由を返す", () => {
    const r = read(`${A}\t1\n\nアムロジピン\t5\n9999999F9999\t1\n${B}\t-3\n${A}\t999999.999`);
    expect(r.lines).toEqual([{ code: A, quantity: "1" }]);
    expect(r.problems.map((p) => [p.row, p.message])).toEqual([
      [3, "薬価基準コード（英数字12桁）が見つかりません"],
      [4, "今の薬価データにないコードです"],
      [5, "数量を読めません。0以上の数で入力してください"],
      [6, "同じ薬の数量を足すと、上限の999,999.999を超えます"],
    ]);
  });

  test("空なら何も返さない", () => {
    expect(read(" \n\n")).toEqual({ lines: [], problems: [], combined: 0 });
  });
});

describe("保存した CSV の読み込み", () => {
  const lines = [...want, { code: "9999999F9999", quantity: "1" }];
  const csv = toCsv(calculate(lines, drugs), sources);

  test("同じ明細に戻る（合計の行は読み飛ばす）", () => {
    const r = read(csv);
    expect(r.lines).toEqual(want);
    // 薬価データから消えた薬だけは、理由を示して除く。行番号は、品名の中の改行も数えた位置
    expect(r.problems).toEqual([{ row: 5, text: "（薬価データにありません） 9999999F9999 1", message: "今の薬価データにないコードです" }]);
  });
  test("数量が未入力の行も戻る", () => {
    expect(read(toCsv(calculate([{ code: A, quantity: "" }], drugs), sources)).lines).toEqual([{ code: A, quantity: "" }]);
  });
  test("Excel で保存し直してタブ区切りになっても読める", () => {
    expect(read(`品名\t薬価基準コード\t数量\nアムロ\t${A}\t2.5\n合計\t\t`).lines).toEqual([want[0]]);
  });
});

test("文字コードを見分ける", () => {
  expect(decodeText(new TextEncoder().encode("\uFEFF薬価"))).toBe("薬価");
  expect(decodeText(new Uint8Array([0x96, 0xf2, 0x89, 0xbf]))).toBe("薬価"); // Shift_JIS
  expect(decodeText(new Uint8Array([0xff, 0xfe, 0xac, 0x85, 0xa1, 0x4f]))).toBe("薬価"); // UTF-16
});

describe("今の明細に足す", () => {
  test("ある薬は数量を足し、ない薬は後ろに加える", () => {
    expect(mergeLines([{ code: A, quantity: "１" }], want)).toEqual({
      lines: [{ code: A, quantity: "3.5" }, { code: B, quantity: "1000" }],
      conflicts: [],
    });
  });
  test("未入力の行には、読み取った数量が入る。逆に、数量のない行で消さない", () => {
    expect(mergeLines([{ code: A, quantity: "" }], [want[0]!]).lines).toEqual([want[0]]);
    expect(mergeLines([want[0]!], [{ code: A, quantity: "" }]).lines).toEqual([want[0]]);
  });
  test("足せないときは今の数量を残す", () => {
    const current = [{ code: A, quantity: "999999" }, { code: B, quantity: "1,5" }];
    expect(mergeLines(current, want)).toEqual({ lines: current, conflicts: [A, B] });
  });
});
