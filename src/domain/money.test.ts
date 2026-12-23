import { describe, expect, test } from "vitest";
import { amountSen, formatYen, plainYen } from "./money";
import { formatQuantity, parseQuantity } from "./quantity";

function milli(input: string): bigint {
  const q = parseQuantity(input);
  if (q.kind !== "ok") throw new Error(`${input}: ${q.kind}`);
  return q.milli;
}

describe("金額の計算", () => {
  test("浮動小数点なら誤差が出る組み合わせでも正確", () => {
    expect(10.1 * 3).not.toBe(30.3); // Number で計算した場合
    expect(formatYen(amountSen(1010, milli("3")))).toBe("30.30");
    expect(1.005 * 100).not.toBe(100.5);
    expect(formatYen(amountSen(10000, milli("1.005")))).toBe("100.50");
  });

  test("銭未満は四捨五入する", () => {
    expect(amountSen(590, milli("0.001"))).toBe(1n); // 0.59 銭
    expect(amountSen(500, milli("0.001"))).toBe(1n); // 0.5 銭
    expect(amountSen(490, milli("0.001"))).toBe(0n); // 0.49 銭
  });

  test("実在する最高額の薬価 × 最大の数量でも桁あふれしない", () => {
    // 304,972,042 円 × 999,999.999。銭で表すと Number の安全な範囲を超える
    const sen = amountSen(30497204200, milli("999999.999"));
    expect(sen > BigInt(Number.MAX_SAFE_INTEGER)).toBe(true);
    expect(formatYen(sen)).toBe("304,972,041,695,027.96");
  });

  test("0.1 円を 10 万回足しても狂わない", () => {
    let total = 0n;
    for (let i = 0; i < 100_000; i++) total += amountSen(10, milli("1"));
    expect(formatYen(total)).toBe("10,000.00");
  });

  test("表示用は桁区切りあり、CSV 用はなし", () => {
    expect(formatYen(123456789n)).toBe("1,234,567.89");
    expect(plainYen(123456789n)).toBe("1234567.89");
    expect(formatYen(5)).toBe("0.05");
  });
});

describe("数量の読み取り", () => {
  test.each([
    ["3", 3000n],
    ["0", 0n],
    ["2.5", 2500n],
    ["0.125", 125n],
    [".5", 500n],
    ["5.", 5000n],
    ["１２．５", 12500n],
    ["１２。５", 12500n],
    [" 7 ", 7000n],
    ["1,000", 1000000n],
    ["007", 7000n],
    ["999999.999", 999999999n],
  ])("%j", (input, want) => {
    expect(parseQuantity(input)).toEqual({ kind: "ok", milli: want });
  });

  test.each(["-1", "1,5", "1.2.3", "abc", ".", "1e3", "0.0001", "1000000", "10錠"])("%j は受け付けない", (input) => {
    expect(parseQuantity(input).kind).toBe("invalid");
  });

  test("空欄は誤りではなく未入力", () => {
    expect(parseQuantity("　")).toEqual({ kind: "empty" });
  });

  test("表記を整える", () => {
    expect(formatQuantity(12500n)).toBe("12.5");
    expect(formatQuantity(1000n)).toBe("1");
    expect(formatQuantity(5n)).toBe("0.005");
  });
});
