import type { Drug } from "./dataset";
import { CODE_HEADER, QUANTITY_HEADER, TOTAL_LABEL } from "./csv";
import { formatQuantity, isWithinLimit, parseQuantity } from "./quantity";
import type { SheetLine } from "./sheet";

export type ImportProblem = { row: number; text: string; message: string };

export type ImportResult = {
  lines: SheetLine[];
  problems: ImportProblem[];
  /** 同じコードの行があり、数量を足した薬の数 */
  combined: number;
};

const CODE = /^\d{7}[A-Z]\d{4}$/;

/**
 * 貼り付けた文字や CSV から、コードと数量を取り出す。
 *
 * 次の 3 つを受け付ける。
 *   - このアプリの CSV など、見出しのある表（列の順番は問わない）
 *   - Excel からコピーした表（タブ区切り）。見出しがなければ、コードの右隣を数量とみなす
 *   - 「コード 数量」を空白で区切った行
 *
 * 読めない行は黙って捨てず、行番号と理由を返す。
 */
export function parseImport(text: string, drugs: ReadonlyMap<string, Drug>): ImportResult {
  const problems: ImportProblem[] = [];
  const found = new Map<string, { milli: bigint | null; count: number }>();
  let columns: { code: number; quantity: number } | null = null;

  for (const { row, cells } of parseTable(text)) {
    if (cells.every((c) => c === "")) continue;

    const header = findHeader(cells);
    if (header) {
      columns = header;
      continue;
    }
    if (columns && cells[0] === TOTAL_LABEL) continue;

    const problem = (message: string) => problems.push({ row, text: cells.filter(Boolean).join(" ").slice(0, 40), message });

    const codeIndex: number = columns?.code ?? cells.findIndex((c) => CODE.test(toCode(c)));
    const code = toCode(cells[codeIndex] ?? "");
    if (!CODE.test(code)) {
      problem("薬価基準コード（英数字12桁）が見つかりません");
      continue;
    }
    if (!drugs.has(code)) {
      problem("今の薬価データにないコードです");
      continue;
    }
    const quantity = parseQuantity(cells[columns?.quantity ?? codeIndex + 1] ?? "");
    if (quantity.kind === "invalid") {
      problem(`数量を読めません。${quantity.message}`);
      continue;
    }

    const milli = quantity.kind === "ok" ? quantity.milli : null;
    const before = found.get(code);
    const sum = addQuantity(before?.milli ?? null, milli);
    if (sum !== null && !isWithinLimit(sum)) {
      problem("同じ薬の数量を足すと、上限の999,999.999を超えます");
      continue;
    }
    found.set(code, { milli: sum, count: (before?.count ?? 0) + 1 });
  }

  const entries = [...found];
  return {
    lines: entries.map(([code, { milli }]) => ({ code, quantity: milli === null ? "" : formatQuantity(milli) })),
    problems,
    combined: entries.filter(([, { count }]) => count > 1).length,
  };
}

/**
 * 読み取った行を今の明細に足す。すでにある薬は数量を足す。
 * 上限を超えるなど足せないものは、今の数量を残して conflicts で返す。
 */
export function mergeLines(current: readonly SheetLine[], added: readonly SheetLine[]): { lines: SheetLine[]; conflicts: string[] } {
  const merged = new Map(current.map((l) => [l.code, l.quantity]));
  const conflicts: string[] = [];
  for (const { code, quantity } of added) {
    const before = merged.get(code);
    if (before === undefined) {
      merged.set(code, quantity);
      continue;
    }
    const a = parseQuantity(before);
    const b = parseQuantity(quantity);
    const sum = addQuantity(a.kind === "ok" ? a.milli : null, b.kind === "ok" ? b.milli : null);
    if (a.kind === "invalid" || (sum !== null && !isWithinLimit(sum))) conflicts.push(code);
    else if (sum !== null) merged.set(code, formatQuantity(sum));
  }
  return { lines: [...merged].map(([code, quantity]) => ({ code, quantity })), conflicts };
}

function addQuantity(a: bigint | null, b: bigint | null): bigint | null {
  return a === null ? b : b === null ? a : a + b;
}

function toCode(cell: string): string {
  return cell.normalize("NFKC").trim().toUpperCase();
}

function findHeader(cells: string[]): { code: number; quantity: number } | null {
  const names = cells.map((c) => c.normalize("NFKC").replace(/\s/g, ""));
  const code = names.findIndex((n) => n === CODE_HEADER || n === "薬価基準収載医薬品コード" || n === "コード");
  const quantity = names.indexOf(QUANTITY_HEADER);
  return code >= 0 && quantity >= 0 ? { code, quantity } : null;
}

/**
 * CSV・TSV を行と列に分ける。引用符の中のカンマや改行は、値の一部として扱う。
 * row は元の文字での行番号（1 始まり）。
 */
export function parseTable(text: string): { row: number; cells: string[] }[] {
  const body = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const delimiter = body.includes("\t") ? "\t" : ",";
  const rows: { row: number; cells: string[] }[] = [];
  let cells: string[] = [];
  let cell = "";
  let quoted = false;
  let line = 1;
  let startLine = 1;

  const endCell = () => {
    // 数式対策で付けた先頭の ' は取り除く。
    cells.push(cell.trim().replace(/^'(?=[=+\-@])/, ""));
    cell = "";
  };
  const endRow = () => {
    endCell();
    const only = cells.length === 1 ? cells[0]! : "";
    rows.push({ row: startLine, cells: only ? only.split(/\s+/) : cells });
    cells = [];
    startLine = line;
  };

  for (let i = 0; i < body.length; i++) {
    const c = body[i]!;
    if (c === "\n") line++;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (body[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === delimiter) endCell();
    else if (c === "\n") endRow();
    else cell += c;
  }
  if (cell !== "" || cells.length > 0) endRow();
  return rows;
}

/**
 * ファイルの中身を文字にする。
 * このアプリの CSV は UTF-8 だが、Excel で保存し直すと Shift_JIS や UTF-16 になることがある。
 */
export function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("shift_jis").decode(bytes);
  }
}
