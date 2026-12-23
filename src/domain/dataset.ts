/** 区分。並び順は JSON の区分番号と一致する。 */
export const CATEGORIES = ["内用薬", "注射薬", "外用薬", "歯科用薬剤"] as const;
export type Category = (typeof CATEGORIES)[number];

/** データの形式の版。tools/yakka/dataset の SchemaVersion と揃える。 */
export const SCHEMA_VERSION = 1;

export type Source = {
  category: Category;
  /** 適用日 YYYY-MM-DD */
  effectiveDate: string;
  pageUrl: string;
  fileUrl: string;
  sha256: string;
  count: number;
};

export type Drug = {
  code: string;
  category: Category;
  name: string;
  /** 規格単位。薬価はこの単位あたりの金額（例: 10mg1錠、10mL） */
  spec: string;
  ingredient: string;
  maker: string;
  /** 薬価（銭） */
  priceSen: number;
  /** 経過措置による使用期限。なければ空文字 */
  until: string;
};

export type Dataset = { sources: Source[]; drugs: Drug[] };

/** 1 品目 1 配列の JSON を、扱いやすいオブジェクトに直す。 */
export function decodeDataset(raw: unknown): Dataset {
  if (!isRecord(raw) || raw.version !== SCHEMA_VERSION || !Array.isArray(raw.sources) || !Array.isArray(raw.drugs)) {
    throw new Error("薬価データの形式が想定と違います");
  }
  return { sources: raw.sources as Source[], drugs: raw.drugs.map(decodeDrug) };
}

function decodeDrug(row: unknown): Drug {
  if (!Array.isArray(row) || row.length !== 8) throw new Error("品目の形式が想定と違います");
  const [code, categoryIndex, name, spec, ingredient, maker, priceSen, until] = row;
  const category = CATEGORIES[categoryIndex as number];
  if (typeof code !== "string" || typeof name !== "string" || !category || !Number.isSafeInteger(priceSen)) {
    throw new Error(`品目 ${String(code)} の形式が想定と違います`);
  }
  return { code, category, name, spec, ingredient, maker, priceSen, until };
}

export function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
