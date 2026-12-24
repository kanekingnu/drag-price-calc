import { describe, expect, test } from "vitest";
import { drug } from "./domain.fixture";
import { buildIndex, search } from "./search";

const index = buildIndex([
  drug({ code: "1", name: "テルミサルタン・アムロジピン錠「B」", ingredient: "テルミサルタン", maker: "B製薬" }),
  drug({ code: "2", name: "アムロジピン錠5mg「A」" }),
  drug({ code: "3", name: "アムロジピン錠2.5mg「A」", spec: "2.5mg1錠" }),
  drug({ code: "4", name: "ノルバスク錠5mg", maker: "V製薬" }),
  drug({ code: "5", name: "ケナログ口腔用軟膏0.1%", spec: "1g", ingredient: "トリアムシノロン", maker: "C製薬" }),
  drug({ code: "2171014G1020", name: "YDソリタ-T3号輸液", spec: "200mL1袋", ingredient: "維持液", maker: "D製薬" }),
]);
const codes = (q: string) => search(index, q).drugs.map((d) => d.code);

describe("検索", () => {
  test("品名の前方一致、部分一致、成分名の一致の順に並ぶ", () => {
    expect(codes("アムロジピン")).toEqual(["2", "3", "1", "4"]);
  });
  test.each([
    ["ひらがな", "あむろじぴん 2.5mg", ["3"]],
    ["半角カタカナ", "ｱﾑﾛｼﾞﾋﾟﾝ ２．５ｍｇ", ["3"]],
    ["全角空白で区切り、語順は問わない", "5mg　のるばすく", ["4"]],
    ["全角英字とハイフンの違い", "ｙｄソリタ－Ｔ３", ["2171014G1020"]],
    ["コード", "2171014g", ["2171014G1020"]],
    ["メーカー", "V製薬", ["4"]],
  ])("%s", (_, q, want) => {
    expect(codes(q)).toEqual(want);
  });

  test("5mg と打って 2.5mg の薬を出さない", () => {
    expect(codes("アムロジピン 5mg")).toEqual(["2", "1", "4"]);
    expect(codes("アムロジピン 2.5")).toEqual(["3"]);
  });

  test("空の検索語では何も出さない", () => {
    expect(search(index, " 　")).toEqual({ drugs: [], total: 0, similar: false });
  });
  test("一致がなければ似た名前を出す", () => {
    const r = search(index, "アムロジビン"); // ピ と ビ の打ち間違い
    expect(r.similar).toBe(true);
    expect(r.drugs.map((d) => d.code)).toContain("2");
  });
  test("後ろの語が一致しないときは、最初の語に近い品名を出す", () => {
    expect(search(index, "アムロジピン 存在しない会社").drugs[0]?.name).toContain("アムロジピン錠");
  });
  test("似たものもなければ空", () => {
    expect(search(index, "ザザザザ")).toEqual({ drugs: [], total: 0, similar: false });
  });
  test("件数を絞っても総数はわかる", () => {
    const r = search(index, "アムロジピン", 2);
    expect(r.drugs).toHaveLength(2);
    expect(r.total).toBe(4);
  });
});
