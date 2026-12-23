import type { Drug } from "./dataset";
import { isRecord } from "./dataset";
import { amountSen } from "./money";
import { parseQuantity, type Quantity } from "./quantity";

/**
 * 明細の 1 行。保存するのはコードと入力された数量だけで、薬価は保存しない。
 * こうすると、薬価改定のあとに開いたときも必ず最新の薬価で計算される。
 */
export type SheetLine = { code: string; quantity: string };

/** 計算済みの 1 行。drug がなければ、そのコードは今の薬価データに載っていない。 */
export type SheetRow = {
  code: string;
  quantity: string;
  parsed: Quantity;
  drug: Drug | undefined;
  /** 合計に入れた金額。計算できない行は null */
  amount: bigint | null;
};

export type Sheet = { rows: SheetRow[]; total: bigint; /** 合計に入っていない行の数 */ excluded: number };

export function calculate(lines: readonly SheetLine[], drugs: ReadonlyMap<string, Drug>): Sheet {
  let total = 0n;
  let excluded = 0;
  const rows = lines.map(({ code, quantity }): SheetRow => {
    const drug = drugs.get(code);
    const parsed = parseQuantity(quantity);
    const amount = drug && parsed.kind === "ok" ? amountSen(drug.priceSen, parsed.milli) : null;
    if (amount === null) excluded++;
    else total += amount;
    return { code, quantity, parsed, drug, amount };
  });
  return { rows, total, excluded };
}

const STORAGE_VERSION = 1;

export function serializeLines(lines: readonly SheetLine[]): string {
  return JSON.stringify({ version: STORAGE_VERSION, lines });
}

/** 保存された内容を読む。壊れていたり古い形式だったりしたら、空の明細として扱う。 */
export function deserializeLines(text: string | null): SheetLine[] {
  if (!text) return [];
  try {
    const raw: unknown = JSON.parse(text);
    if (!isRecord(raw) || raw.version !== STORAGE_VERSION || !Array.isArray(raw.lines)) return [];
    const seen = new Set<string>();
    const lines: SheetLine[] = [];
    for (const l of raw.lines as unknown[]) {
      if (!isRecord(l) || typeof l.code !== "string" || typeof l.quantity !== "string" || seen.has(l.code)) continue;
      seen.add(l.code);
      lines.push({ code: l.code, quantity: l.quantity });
    }
    return lines;
  } catch {
    return [];
  }
}
