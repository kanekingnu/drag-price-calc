import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

// 薬価は毎日更新されうるので、金額を確かめるテストでは固定のデータに差し替える。
const FIXTURE = {
  version: 1,
  sources: ["内用薬", "注射薬", "外用薬", "歯科用薬剤"].map((category) => ({
    category, effectiveDate: "2026-12-15", pageUrl: "https://www.mhlw.go.jp/", fileUrl: "", sha256: "", count: 1,
  })),
  drugs: [
    ["2171022F1010", 0, "アムロジピン錠5mg「テスト」", "5mg1錠", "アムロジピンベシル酸塩", "テスト製薬", 1010, "R9.3.31まで"],
    ["2171022F1028", 0, "後発アムロ錠5mg", "5mg1錠", "成分X", "後発製薬", 900, ""],
    ["3999999A1010", 1, "超高額点滴静注", "1組", "テスト成分", "テスト製薬", 30497204200, ""],
    ["2649999Q1010", 2, "テスト消毒液", "10mL", "テスト成分", "", 650, ""],
    ["2710803U1044", 3, "歯科用テスト注射液", "1.8mL1管", "リドカイン", "", 8330, ""],
  ],
};

const BASELINE = { version: 1, asOf: "2026-03-31", sources: [], prices: [["2171022F1010", 1200], ["2649999Q1010", 600]] };

async function open(page: Page) {
  await page.route("**/data/yakka.json*", (route) => route.fulfill({ json: FIXTURE }));
  await page.goto("./");
}
const total = (page: Page) => page.getByRole("status", { name: "合計" });
const quantity = (page: Page, name: string) => page.getByRole("textbox", { name: `${name}の数量` });

async function add(page: Page, query: string, name: string) {
  await page.getByRole("searchbox", { name: "薬を探す" }).fill(query);
  await page.getByRole("list", { name: "検索結果" }).getByRole("button", { name }).click();
}

test("探して数量を入れると合計が出て、開き直しても残る", async ({ page }) => {
  await open(page);
  await add(page, "あむろじぴん", "アムロジピン錠5mg");
  await expect(quantity(page, "アムロジピン錠5mg「テスト」")).toBeFocused();
  await page.keyboard.type("３");
  await add(page, "消毒", "テスト消毒液");
  await page.keyboard.type("2.5");

  // 10.10 × 3 + 6.50 × 2.5 = 46.55
  await expect(total(page)).toHaveText("46.55円");
  await expect(page.getByText("×10mL")).toBeVisible();

  await page.reload();
  await expect(total(page)).toHaveText("46.55円");
});

test("JavaScript が動き出す前に打った文字も、消えずに検索される", async ({ page }) => {
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/*.js", async (route) => {
    await gate;
    await route.continue();
  });
  await page.route("**/data/yakka.json*", (route) => route.fulfill({ json: FIXTURE }));
  await page.goto("./", { waitUntil: "commit" });
  const search = page.getByRole("searchbox", { name: "薬を探す" });
  await search.fill("アムロジピン");
  release();
  await expect(page.getByRole("list", { name: "検索結果" }).getByRole("button", { name: "アムロジピン錠5mg" })).toBeVisible();
  await expect(search).toHaveValue("アムロジピン");
});

test("キーボードだけで続けて入力できる", async ({ page }) => {
  await open(page);
  const search = page.getByRole("searchbox", { name: "薬を探す" });
  await search.fill("テスト");
  await expect(page.getByText("4件見つかりました。")).toBeVisible();
  await search.press("Enter");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  await page.keyboard.type("2");
  await page.keyboard.press("Enter");
  await expect(search).toBeFocused();
  await expect(total(page)).not.toHaveText("0.00円");
});

test("桁の大きい金額も正確で、画面からはみ出さない", async ({ page }) => {
  await open(page);
  await add(page, "超高額", "超高額点滴静注");
  await page.keyboard.type("999999.999");
  await expect(total(page)).toHaveText("304,972,041,695,027.96円");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test("数量の誤りを知らせ、合計から除く", async ({ page }) => {
  await open(page);
  await add(page, "アムロジピン", "アムロジピン錠5mg");
  await page.keyboard.type("1,5");
  const input = quantity(page, "アムロジピン錠5mg「テスト」");
  await expect(input).toHaveAttribute("aria-invalid", "true");
  await expect(input).toHaveAccessibleDescription("0以上の数で入力してください");
  await expect(total(page)).toHaveText("0.00円");
  await expect(page.getByText("1件は、合計に入っていません")).toBeVisible();
});

test("同じ薬を選び直すと、行を増やさず元の数量欄に移る", async ({ page }) => {
  await open(page);
  await add(page, "アムロジピン", "アムロジピン錠5mg");
  await page.keyboard.type("4");
  await add(page, "アムロジピン", "アムロジピン錠5mg");
  const input = quantity(page, "アムロジピン錠5mg「テスト」");
  await expect(input).toHaveCount(1);
  await expect(input).toBeFocused();
  await expect(input).toHaveValue("4");
});

test("すべて消しても元に戻せる", async ({ page }) => {
  await open(page);
  await add(page, "アムロジピン", "アムロジピン錠5mg");
  await page.keyboard.type("4");
  await page.getByRole("button", { name: "すべて消す" }).click();
  await expect(total(page)).toHaveText("0.00円");
  await page.getByRole("button", { name: "元に戻す" }).click();
  await expect(total(page)).toHaveText("40.40円");
});

test("同じ成分・剤形・規格の安い薬に切り替えられる", async ({ page }) => {
  await open(page);
  await add(page, "アムロジピン", "アムロジピン錠5mg");
  await page.keyboard.type("4");
  await page.getByText("薬価の安い同種の薬（1件）").click();
  await page.getByRole("button", { name: "後発アムロ錠5mgに切り替える" }).click();
  await expect(quantity(page, "後発アムロ錠5mg")).toHaveValue("4");
  await expect(quantity(page, "後発アムロ錠5mg")).toBeFocused();
  await expect(total(page)).toHaveText("36.00円");
  await page.getByRole("button", { name: "元に戻す" }).click();
  await expect(total(page)).toHaveText("40.40円");
});

test("薬価改定の前後で比べられる", async ({ page }) => {
  let requests = 0;
  await page.route("**/data/baseline.json*", (route) => {
    requests++;
    return route.fulfill({ json: BASELINE });
  });
  await open(page);
  await add(page, "アムロジピン", "アムロジピン錠5mg");
  await page.keyboard.type("10");
  await add(page, "歯科用", "歯科用テスト注射液");
  await page.keyboard.type("1");
  expect(requests).toBe(0); // 開くまでは読み込まない

  await page.getByText("薬価改定の前後で比べる").click();
  await expect(page.getByText("−19.00円（−15.8%）")).toBeVisible(); // 12.00 × 10 → 10.10 × 10
  await expect(page.getByText("改定前の薬価がない1件は")).toBeVisible();
  await quantity(page, "アムロジピン錠5mg「テスト」").fill("20");
  await expect(page.getByText("−38.00円（−15.8%）")).toBeVisible();
  expect(requests).toBe(1);
});

test("CSV を保存できる", async ({ page }) => {
  await open(page);
  await add(page, "アムロジピン", "アムロジピン錠5mg");
  await page.keyboard.type("4");
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "CSVを保存" }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/^薬価計算_\d{8}_\d{4}\.csv$/);
  const csv = await readFile(await download.path(), "utf8");
  expect(csv).toContain("アムロジピン錠5mg「テスト」,2171022F1010,内用薬,テスト製薬,5mg1錠,4,10.10,40.40,2026-");
});

test("保存した CSV を読み込むと、同じ明細に戻る", async ({ page }) => {
  await open(page);
  await add(page, "アムロジピン", "アムロジピン錠5mg");
  await page.keyboard.type("4");
  await add(page, "消毒", "テスト消毒液");
  await page.keyboard.type("2.5");
  await expect(total(page)).toHaveText("56.65円");
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "CSVを保存" }).click();
  const csv = await readFile(await (await downloading).path());

  await page.getByRole("button", { name: "すべて消す" }).click();
  await page.getByRole("button", { name: "まとめて入れる" }).click();
  await page.getByLabel("CSVファイルを選ぶ").setInputFiles({ name: "棚卸.csv", mimeType: "text/csv", buffer: csv });
  await expect(page.getByText("2件の薬を読み取りました。")).toBeVisible();
  await page.getByRole("button", { name: "明細に入れる" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(total(page)).toHaveText("56.65円");
  await expect(quantity(page, "テスト消毒液")).toHaveValue("2.5");
});

test("貼り付けた内容を今の明細に足し、元に戻せる", async ({ page }) => {
  await open(page);
  await add(page, "アムロジピン", "アムロジピン錠5mg");
  await page.keyboard.type("4");
  await page.getByRole("button", { name: "まとめて入れる" }).click();
  const box = page.getByRole("textbox", { name: "貼り付け欄" });
  await box.fill("2171022F1010\t6\n2649999Q1010\t2\nなぞの薬\t1");
  await expect(page.getByText("3行目：薬価基準コード（英数字12桁）が見つかりません")).toBeVisible();
  await page.getByRole("button", { name: "今の明細に足す" }).click();
  await expect(total(page)).toHaveText("114.00円"); // 10.10 × 10 + 6.50 × 2
  await page.getByRole("button", { name: "元に戻す" }).click();
  await expect(total(page)).toHaveText("40.40円");

  // 開き直すと空に戻っている。Esc で閉じても明細は変わらない
  await page.getByRole("button", { name: "まとめて入れる" }).click();
  await expect(box).toHaveValue("");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await page.getByRole("button", { name: "まとめて入れる" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("別のタブの変更が反映される", async ({ context, page }) => {
  await open(page);
  const other = await context.newPage();
  await open(other);
  await add(page, "アムロジピン", "アムロジピン錠5mg");
  await page.keyboard.type("5");
  await expect(total(other)).toHaveText("50.50円");
});

test("データを読み込めなければ、再試行できる", async ({ page }) => {
  await page.route("**/data/yakka.json*", (route) => route.abort());
  await page.goto("./");
  await expect(page.getByText("薬価データを読み込めませんでした")).toBeVisible();
  await page.route("**/data/yakka.json*", (route) => route.fulfill({ json: FIXTURE }));
  await page.getByRole("button", { name: "もう一度読み込む" }).click();
  await add(page, "アムロジピン", "アムロジピン錠5mg");
});

test("実際に公開するデータで動き、エラーが出ない", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  // 保存済みの明細がある状態で開き、静的な HTML との食い違い（ハイドレーションエラー）も確かめる
  await page.addInitScript(() =>
    localStorage.setItem("drug-price-calc:sheet", '{"version":1,"lines":[{"code":"0000000A0000","quantity":"1"}]}'),
  );
  await page.goto("./");
  await expect(page.getByText("今の薬価データに載っていないため、計算できません")).toBeVisible();
  await page.getByRole("searchbox", { name: "薬を探す" }).fill("アムロジピン 5mg");
  await expect(page.getByText(/件見つかりました|件を表示しています/)).toBeVisible();
  // 長い検索結果は枠の中でスクロールし、ページ自体を伸ばさない
  const { page: pageHeight, content } = await page.evaluate(() => ({
    page: document.documentElement.scrollHeight,
    content: Math.max(document.body.getBoundingClientRect().height, innerHeight),
  }));
  expect(pageHeight).toBeLessThanOrEqual(Math.ceil(content) + 1);
  await expect(page.getByRole("link", { name: /薬価基準収載品目リスト/ }).first()).toHaveAttribute("href", /^https:\/\/www\.mhlw\.go\.jp\/topics\//);
  expect(errors).toEqual([]);
});
