import type { Drug, Source } from "./dataset";
import { CATEGORIES } from "./dataset";

export function drug(over: Partial<Drug> = {}): Drug {
  return {
    code: "2171022F1010", category: "内用薬", name: "アムロジピン錠5mg「A」", spec: "5mg1錠",
    ingredient: "アムロジピンベシル酸塩", maker: "A製薬", priceSen: 1010, until: "", ...over,
  };
}

export const sources: Source[] = CATEGORIES.map((category) => ({
  category, effectiveDate: category === "外用薬" ? "2026-12-04" : "2026-12-15", pageUrl: "", fileUrl: "", sha256: "", count: 1,
}));
