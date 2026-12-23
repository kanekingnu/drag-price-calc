import { deserializeLines, serializeLines, type SheetLine } from "@/domain/sheet";

export type SheetState = {
  lines: readonly SheetLine[];
  /** 直前に消したり切り替えたりする前の内容。「元に戻す」で使う */
  undo: { lines: readonly SheetLine[]; label: string } | null;
  /** ブラウザに保存できなかったとき true（プライベートブラウズや容量不足など） */
  saveFailed: boolean;
};

export const EMPTY_SHEET: SheetState = { lines: [], undo: null, saveFailed: false };
export const STORAGE_KEY = "drug-price-calc:sheet";

type Browser = Pick<Window, "localStorage" | "addEventListener" | "removeEventListener">;

/**
 * 明細の状態。React の外に置き、useSyncExternalStore でつなぐ。
 *
 * 明細の本当の置き場所は localStorage で、別のタブからも変わる。React の state に写すと
 * 二重管理になるため、ここを唯一の置き場所にして React には読ませるだけにする。
 */
export function createSheetStore(getBrowser: () => Browser) {
  let state: SheetState | null = null; // 最初に読まれるまで localStorage に触らない
  const listeners = new Set<() => void>();

  const load = () => {
    try {
      return deserializeLines(getBrowser().localStorage.getItem(STORAGE_KEY));
    } catch {
      return [];
    }
  };
  // 変化がない限り同じオブジェクトを返す。毎回新しいものを返すと React が無限に再描画する。
  const getSnapshot = (): SheetState => (state ??= { ...EMPTY_SHEET, lines: load() });

  const update = (lines: readonly SheetLine[], undo: SheetState["undo"]) => {
    let saveFailed = false;
    try {
      getBrowser().localStorage.setItem(STORAGE_KEY, serializeLines(lines));
    } catch {
      saveFailed = true;
    }
    state = { lines, undo, saveFailed };
    listeners.forEach((notify) => notify());
  };

  const onStorage = (e: StorageEvent) => {
    if (e.key !== STORAGE_KEY && e.key !== null) return; // null は localStorage.clear()
    state = { ...EMPTY_SHEET, lines: load() };
    listeners.forEach((notify) => notify());
  };

  return {
    getSnapshot,
    getServerSnapshot: () => EMPTY_SHEET,
    subscribe(listener: () => void) {
      if (listeners.size === 0) getBrowser().addEventListener("storage", onStorage);
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) getBrowser().removeEventListener("storage", onStorage);
      };
    },
    /** 追加する。すでに明細にある薬なら何もしない。 */
    add(code: string) {
      const { lines } = getSnapshot();
      if (!lines.some((l) => l.code === code)) update([...lines, { code, quantity: "" }], null);
    },
    setQuantity(code: string, quantity: string) {
      const { lines } = getSnapshot();
      // 消した直後に別の行を直しても「元に戻す」で入力が巻き戻らないよう、ここで取り消しを終える。
      update(lines.map((l) => (l.code === code ? { code, quantity } : l)), null);
    },
    remove(code: string, label: string) {
      const { lines } = getSnapshot();
      update(lines.filter((l) => l.code !== code), { lines, label });
    },
    /** 数量と並び順を保ったまま、別の薬に切り替える。切り替え先がすでにあれば何もしない。 */
    replace(from: string, to: string, label: string) {
      const { lines } = getSnapshot();
      if (lines.some((l) => l.code === to)) return;
      update(lines.map((l) => (l.code === from ? { ...l, code: to } : l)), { lines, label });
    },
    /** 明細をまとめて置き換える。 */
    replaceAll(next: readonly SheetLine[], label: string) {
      const { lines } = getSnapshot();
      update(next, { lines, label });
    },
    clear() {
      const { lines } = getSnapshot();
      update([], { lines, label: `明細${lines.length}件を消しました` });
    },
    undo() {
      const { undo } = getSnapshot();
      if (undo) update(undo.lines, null);
    },
  };
}

export type SheetStore = ReturnType<typeof createSheetStore>;
