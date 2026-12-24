import type { Drug } from "./dataset";

type Entry = { drug: Drug; name: string; haystack: string };
export type SearchIndex = Entry[];

export type SearchResult = {
  drugs: Drug[];
  /** 一致した総数。drugs は先頭の一部だけのことがある */
  total: number;
  /** 一致がなく、似た名前を代わりに出しているとき true */
  similar: boolean;
};

const NONE: SearchResult = { drugs: [], total: 0, similar: false };

/**
 * 表記の揺れをそろえる。
 * 全角と半角、ひらがなとカタカナ、大文字と小文字、ハイフンの種類の違いを無視する。
 */
export function normalize(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60))
    .replace(/[‐‑‒–—−]/g, "-")
    // μ（マイクロ記号とギリシャ文字）は NFKC でそろう。mcg とも書かれるので寄せる。
    .replace(/(\d)mcg/g, "$1μg");
}

/** 検索のたびに正規化しなくて済むよう、読み込み時に 1 回だけ作る。 */
export function buildIndex(drugs: Drug[]): SearchIndex {
  return drugs.map((drug) => {
    const name = normalize(drug.name);
    return {
      drug,
      name,
      haystack: [name, normalize(drug.spec), normalize(drug.ingredient), normalize(drug.maker), drug.code.toLowerCase()].join("\n"),
    };
  });
}

/**
 * 空白区切りの語をすべて含む薬を返す。
 * 並びは、品名が最初の語で始まる → 品名に含む → それ以外（成分名など）の順。
 */
export function search(index: SearchIndex, query: string, limit = 50): SearchResult {
  const terms = normalize(query).split(/\s+/).filter(Boolean);
  const first = terms[0];
  if (!first) return NONE;

  const ranked: [Drug[], Drug[], Drug[]] = [[], [], []];
  for (const e of index) {
    if (!terms.every((t) => includesTerm(e.haystack, t))) continue;
    ranked[e.name.startsWith(first) ? 0 : e.name.includes(first) ? 1 : 2].push(e.drug);
  }
  const hits = ranked.flat();
  if (hits.length > 0) return { drugs: hits.slice(0, limit), total: hits.length, similar: false };

  const drugs = findSimilar(index, first);
  return { drugs, total: drugs.length, similar: drugs.length > 0 };
}

/**
 * 数字で始まる語は、数の途中からは一致させない。
 * 「5mg」で 2.5mg や 15mg の薬が出ると、規格の取り違えにつながる。
 */
function includesTerm(text: string, term: string): boolean {
  if (!/^\d/.test(term)) return text.includes(term);
  for (let i = text.indexOf(term); i >= 0; i = text.indexOf(term, i + 1)) {
    if (i === 0 || !/[\d.]/.test(text[i - 1]!)) return true;
  }
  return false;
}

const SIMILAR_LIMIT = 10;
const SIMILAR_THRESHOLD = 0.5;

/** 打ち間違いに備え、最初の語について、2 文字ずつの並びがどれだけ共通するかで似た品名を探す。 */
function findSimilar(index: SearchIndex, text: string): Drug[] {
  const wanted = bigrams(text);
  if (wanted.size < 2) return [];
  const scored: { drug: Drug; score: number }[] = [];
  for (const e of index) {
    // 品名は「アムロジピン錠5mg「サワイ」」のように長いので、入力と同じくらいの長さだけ比べる。
    const target = bigrams(e.name.slice(0, text.length + 1));
    let common = 0;
    for (const g of wanted) if (target.has(g)) common++;
    const score = (2 * common) / (wanted.size + target.size);
    if (score >= SIMILAR_THRESHOLD) scored.push({ drug: e.drug, score });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, SIMILAR_LIMIT).map((s) => s.drug);
}

function bigrams(text: string): Set<string> {
  const set = new Set<string>();
  for (let i = 0; i < text.length - 1; i++) set.add(text.slice(i, i + 2));
  return set;
}
