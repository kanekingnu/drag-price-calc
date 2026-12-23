import { QUANTITY_DECIMALS } from "./money";

/** 数量の上限（整数部 6 桁）。桁の打ち間違いに気づけるようにするためのもの。 */
export const MAX_INTEGER_DIGITS = 6;

const MAX_MILLI = 10n ** BigInt(MAX_INTEGER_DIGITS + QUANTITY_DECIMALS) - 1n;

export function isWithinLimit(milli: bigint): boolean {
  return milli <= MAX_MILLI;
}

export type Quantity =
  | { kind: "empty" }
  | { kind: "invalid"; message: string }
  | { kind: "ok"; milli: bigint };

/**
 * 入力された文字列を数量として読む。
 * 日本語入力のまま打たれた「１２。５」も 12.5 として受け付ける。
 */
export function parseQuantity(input: string): Quantity {
  const text = input.normalize("NFKC").trim().replace("。", ".");
  if (text === "") return { kind: "empty" };

  // 桁区切りのカンマは、3 桁ごとの正しい位置にあるときだけ取り除く。
  // 「1,5」を 15 と読むと金額が 10 倍になる。
  const digits = /^\d{1,3}(,\d{3})+(\.\d*)?$/.test(text) ? text.replaceAll(",", "") : text;

  const m = /^(\d*)(?:\.(\d*))?$/.exec(digits);
  const integer = m?.[1] ?? "";
  const fraction = m?.[2] ?? "";
  if (!m || (integer === "" && fraction === "")) {
    return { kind: "invalid", message: "0以上の数で入力してください" };
  }
  if (fraction.length > QUANTITY_DECIMALS) {
    return { kind: "invalid", message: `小数は${QUANTITY_DECIMALS}桁までです` };
  }
  if (integer.replace(/^0+/, "").length > MAX_INTEGER_DIGITS) {
    return { kind: "invalid", message: "999,999.999以下で入力してください" };
  }
  return { kind: "ok", milli: BigInt((integer || "0") + fraction.padEnd(QUANTITY_DECIMALS, "0")) };
}

/** 余分な 0 を除いた表記（例: 12500n → "12.5"） */
export function formatQuantity(milli: bigint): string {
  const digits = milli.toString().padStart(QUANTITY_DECIMALS + 1, "0");
  const integer = digits.slice(0, -QUANTITY_DECIMALS);
  const fraction = digits.slice(-QUANTITY_DECIMALS).replace(/0+$/, "");
  return fraction ? `${integer}.${fraction}` : integer;
}
