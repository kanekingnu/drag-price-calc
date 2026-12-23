import type { Drug } from "./dataset";

/**
 * 薬価基準コードの先頭 9 桁は、薬効・成分・剤形・規格を表す。残りは商品ごとの番号。
 *
 * 成分名と規格の文字だけで比べると、普通錠と口腔内崩壊錠のような
 * 剤形の違う薬まで同じとみなしてしまうため、コードで判断する。
 */
const GROUP_LENGTH = 9;

export type Alternatives = ReadonlyMap<string, Drug[]>;

/** 同じ成分・剤形・規格の薬を、安い順にまとめる。 */
export function groupAlternatives(drugs: readonly Drug[]): Alternatives {
  const groups = new Map<string, Drug[]>();
  for (const drug of drugs) {
    // 経過措置の薬は期限が来ると使えなくなるので、切り替え先としては勧めない。
    if (drug.until) continue;
    const key = drug.code.slice(0, GROUP_LENGTH);
    const group = groups.get(key);
    if (group) group.push(drug);
    else groups.set(key, [drug]);
  }
  for (const group of groups.values()) group.sort((a, b) => a.priceSen - b.priceSen);
  return groups;
}

/** drug より薬価の安い薬を、安い順に返す。 */
export function findCheaper(groups: Alternatives, drug: Drug): Drug[] {
  const group = groups.get(drug.code.slice(0, GROUP_LENGTH)) ?? [];
  return group.filter((d) => d.priceSen < drug.priceSen && d.spec === drug.spec);
}
