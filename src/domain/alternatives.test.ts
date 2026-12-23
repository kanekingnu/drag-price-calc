import { expect, test } from "vitest";
import { findCheaper, groupAlternatives } from "./alternatives";
import { drug } from "./domain.fixture";

const brand = drug({ code: "2171022F1010", priceSen: 1500 });
const generic = drug({ code: "2171022F1028", priceSen: 1010 });
const cheapest = drug({ code: "2171022F1036", priceSen: 900 });
const groups = groupAlternatives([
  brand,
  generic,
  cheapest,
  drug({ code: "2171022F1044", priceSen: 500, until: "R9.3.31まで" }),
  drug({ code: "2171022F3012", priceSen: 600 }), // 成分名と規格は同じだが、剤形の違う薬（口腔内崩壊錠）
]);
const codes = (d: typeof brand) => findCheaper(groups, d).map((x) => x.code);

test("同じ成分・剤形・規格の安い薬だけを、安い順に返す", () => {
  expect(codes(brand)).toEqual([cheapest.code, generic.code]);
  expect(codes(generic)).toEqual([cheapest.code]);
});
test("最も安い薬、同額の薬、似た薬のない薬には候補を出さない", () => {
  expect(codes(cheapest)).toEqual([]);
  expect(codes(drug({ code: "2171022F1099", priceSen: 900 }))).toEqual([]);
  expect(codes(drug({ code: "9999999F1010" }))).toEqual([]);
});
test("経過措置の薬からの切り替え先は出す", () => {
  expect(codes(drug({ code: "2171022F1051", priceSen: 950, until: "R9.3.31まで" }))).toEqual([cheapest.code]);
});
