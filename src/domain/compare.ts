import { isRecord, SCHEMA_VERSION } from "./dataset";
import { amountSen } from "./money";
import type { Sheet } from "./sheet";

/** 改定前（前年度末）の薬価。コードから薬価（銭）を引く */
export type Baseline = ReadonlyMap<string, number>;

export function decodeBaseline(raw: unknown): Baseline {
  if (!isRecord(raw) || raw.version !== SCHEMA_VERSION || !Array.isArray(raw.prices)) {
    throw new Error("改定前の薬価データの形式が想定と違います");
  }
  return new Map(
    (raw.prices as unknown[]).map((p) => {
      if (!Array.isArray(p) || typeof p[0] !== "string" || !Number.isSafeInteger(p[1])) {
        throw new Error("改定前の薬価データの形式が想定と違います");
      }
      return [p[0], p[1] as number];
    }),
  );
}

export type ComparedRow = { code: string; name: string; before: bigint; after: bigint };

export type Comparison = {
  /** 差の大きい順 */
  rows: ComparedRow[];
  before: bigint;
  after: bigint;
  /** 合計には入っているが、改定前の薬価がなく比べられない薬の名前 */
  missing: string[];
};

/**
 * 同じ数量を、改定前と今の薬価で計算して比べる。
 * 改定前の薬価がない薬を片方だけに入れると差がゆがむので、両方から除く。
 */
export function compareWithBaseline(sheet: Sheet, baseline: Baseline): Comparison {
  const result: Comparison = { rows: [], before: 0n, after: 0n, missing: [] };
  for (const { code, drug, parsed, amount } of sheet.rows) {
    if (!drug || amount === null || parsed.kind !== "ok") continue;
    const price = baseline.get(code);
    if (price === undefined) {
      result.missing.push(drug.name);
      continue;
    }
    const before = amountSen(price, parsed.milli);
    result.rows.push({ code, name: drug.name, before, after: amount });
    result.before += before;
    result.after += amount;
  }
  const size = (r: ComparedRow) => (r.after > r.before ? r.after - r.before : r.before - r.after);
  // BigInt の差は Number にせず、大小だけを返す
  result.rows.sort((a, b) => (size(a) === size(b) ? 0 : size(a) < size(b) ? 1 : -1));
  return result;
}

/** 増減の割合（例: "−3.4%"）。小数第 2 位を四捨五入する。改定前が 0 円なら null */
export function changeRate(before: bigint, after: bigint): string | null {
  if (before === 0n) return null;
  const diff = after - before;
  const permille = ((diff < 0n ? -diff : diff) * 2000n + before) / (before * 2n);
  return `${permille === 0n ? "±" : diff < 0n ? "−" : "+"}${permille / 10n}.${permille % 10n}%`;
}
