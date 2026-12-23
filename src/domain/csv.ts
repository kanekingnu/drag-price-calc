import type { Category, Source } from "./dataset";
import { plainYen } from "./money";
import { formatQuantity } from "./quantity";
import type { Sheet } from "./sheet";

// 読み込むとき（import.ts）の目印にもなる名前
export const CODE_HEADER = "薬価基準コード";
export const QUANTITY_HEADER = "数量";
export const TOTAL_LABEL = "合計";

const HEADER = ["品名", CODE_HEADER, "区分", "メーカー", "規格単位", QUANTITY_HEADER, "薬価(円)", "金額(円)", "薬価適用日"];

/**
 * 明細を CSV にする。
 * 先頭の BOM は、Excel に UTF-8 だと伝えて文字化けを防ぐためのもの。
 */
export function toCsv(sheet: Sheet, sources: readonly Source[]): string {
  const dates = new Map<Category, string>(sources.map((s) => [s.category, s.effectiveDate]));
  const rows = sheet.rows.map(({ code, quantity, parsed, drug, amount }) => [
    drug?.name ?? "（薬価データにありません）",
    code,
    drug?.category ?? "",
    drug?.maker ?? "",
    drug?.spec ?? "",
    parsed.kind === "ok" ? formatQuantity(parsed.milli) : quantity,
    drug ? plainYen(drug.priceSen) : "",
    amount === null ? "" : plainYen(amount),
    (drug && dates.get(drug.category)) ?? "",
  ]);
  const total = [TOTAL_LABEL, "", "", "", "", "", "", plainYen(sheet.total), ""];
  return "\uFEFF" + [HEADER, ...rows, total].map((r) => r.map(escapeCell).join(",") + "\r\n").join("");
}

function escapeCell(value: string): string {
  // = や + で始まるセルは、表計算ソフトが数式として実行してしまうので文字列にする。
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** 例: 薬価計算_20261224_0322.csv */
export function csvFileName(now: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `薬価計算_${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}_${p(now.getHours())}${p(now.getMinutes())}.csv`;
}
