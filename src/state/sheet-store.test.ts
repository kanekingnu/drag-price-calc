import { beforeEach, describe, expect, test, vi } from "vitest";
import { createSheetStore, STORAGE_KEY } from "./sheet-store";

function fakeBrowser() {
  const data = new Map<string, string>();
  const target = new EventTarget();
  return {
    data,
    localStorage: {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    } as Storage,
    addEventListener: target.addEventListener.bind(target) as Window["addEventListener"],
    removeEventListener: target.removeEventListener.bind(target) as Window["removeEventListener"],
    /** 別のタブが保存したときの動き */
    writeFromOtherTab(value: string) {
      data.set(STORAGE_KEY, value);
      target.dispatchEvent(Object.assign(new Event("storage"), { key: STORAGE_KEY }));
    },
  };
}

let browser: ReturnType<typeof fakeBrowser>;
let store: ReturnType<typeof createSheetStore>;
beforeEach(() => {
  browser = fakeBrowser();
  store = createSheetStore(() => browser);
});
const lines = () => store.getSnapshot().lines;

describe("明細の状態", () => {
  test("変えるたびに保存し、開き直しても残る", () => {
    store.add("A");
    store.setQuantity("A", "2.5");
    expect(createSheetStore(() => browser).getSnapshot().lines).toEqual([{ code: "A", quantity: "2.5" }]);
  });
  test("同じ薬を追加しても行は増えず、数量も消えない", () => {
    store.add("A");
    store.setQuantity("A", "3");
    store.add("A");
    expect(lines()).toEqual([{ code: "A", quantity: "3" }]);
  });
  test("一括消去は元に戻せる", () => {
    store.add("A");
    store.add("B");
    store.clear();
    expect(lines()).toEqual([]);
    store.undo();
    expect(lines().map((l) => l.code)).toEqual(["A", "B"]);
    expect(store.getSnapshot().undo).toBeNull();
  });
  test("消したあとに編集したら、取り消しは終わる", () => {
    store.add("A");
    store.add("B");
    store.remove("A", "");
    store.setQuantity("B", "1");
    store.undo();
    expect(lines()).toEqual([{ code: "B", quantity: "1" }]);
  });
  test("切り替えると数量と位置はそのままで、元に戻せる", () => {
    store.add("A");
    store.add("B");
    store.setQuantity("A", "3");
    store.replace("A", "C", "");
    expect(lines()).toEqual([{ code: "C", quantity: "3" }, { code: "B", quantity: "" }]);
    store.undo();
    expect(lines()[0]).toEqual({ code: "A", quantity: "3" });
  });
  test("切り替え先がすでに明細にあれば、行を重複させない", () => {
    store.add("A");
    store.add("B");
    store.replace("A", "B", "");
    expect(lines().map((l) => l.code)).toEqual(["A", "B"]);
  });
  test("変化がなければ同じオブジェクトを返す", () => {
    expect(store.getSnapshot()).toBe(store.getSnapshot());
    expect(store.getServerSnapshot()).toBe(store.getServerSnapshot());
  });
  test("別のタブの変更を取り込み、購読をやめたら知らせない", () => {
    const notify = vi.fn();
    const unsubscribe = store.subscribe(notify);
    browser.writeFromOtherTab('{"version":1,"lines":[{"code":"Z","quantity":"9"}]}');
    expect(notify).toHaveBeenCalledTimes(1);
    expect(lines()).toEqual([{ code: "Z", quantity: "9" }]);
    unsubscribe();
    store.add("A");
    expect(notify).toHaveBeenCalledTimes(1);
  });
  test("保存できなくても入力は続けられる", () => {
    browser.localStorage.setItem = () => {
      throw new DOMException("full", "QuotaExceededError");
    };
    store.add("A");
    expect(store.getSnapshot()).toMatchObject({ lines: [{ code: "A" }], saveFailed: true });
  });
});
