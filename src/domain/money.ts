/**
 * 金額の計算。
 *
 * 0.1 + 0.2 が 0.30000000000000004 になる誤差を避けるため、すべて整数で扱う。
 *   - 金額は「銭」（1/100 円）
 *   - 数量は「1/1000 単位」
 * 薬価は最高で約 3 億円あり、銭 × 1/1000 × 数量は Number で正確に表せる範囲
 * （約 9000 兆）を超えうるので、BigInt を使う。
 */

/** 数量の小数の桁数 */
export const QUANTITY_DECIMALS = 3;
const QUANTITY_SCALE = 1000n;

/** 薬価 × 数量。銭未満は四捨五入する。 */
export function amountSen(priceSen: number, quantityMilli: bigint): bigint {
  return (BigInt(priceSen) * quantityMilli + QUANTITY_SCALE / 2n) / QUANTITY_SCALE;
}

/** 円の部分と銭の部分に分ける。 */
export function splitSen(sen: bigint): { yen: string; sen: string } {
  return { yen: (sen / 100n).toString(), sen: (sen % 100n).toString().padStart(2, "0") };
}

/** 表示用（例: 1,234.50） */
export function formatYen(sen: bigint | number): string {
  const parts = splitSen(BigInt(sen));
  return `${groupDigits(parts.yen)}.${parts.sen}`;
}

/** 差額の表示用（例: −1,234.50円） */
export function formatSignedYen(sen: bigint): string {
  const sign = sen === 0n ? "±" : sen < 0n ? "−" : "+";
  return `${sign}${formatYen(sen < 0n ? -sen : sen)}円`;
}

/** CSV 用（例: 1234.50）。表計算ソフトで数値として読めるよう、桁区切りは付けない。 */
export function plainYen(sen: bigint | number): string {
  const parts = splitSen(BigInt(sen));
  return `${parts.yen}.${parts.sen}`;
}

export function groupDigits(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+$)/g, ",");
}
