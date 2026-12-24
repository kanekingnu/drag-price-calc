"use client";

import { useEffect, useRef, useState } from "react";
import { findCheaper, type Alternatives } from "@/domain/alternatives";
import type { Drug, Source } from "@/domain/dataset";
import { csvFileName, toCsv } from "@/domain/csv";
import type { Sheet } from "@/domain/sheet";
import type { SheetState, SheetStore } from "@/state/sheet-store";
import { AmountBox } from "./amount-box";
import { CheaperList } from "./cheaper-list";
import { ImportDialog } from "./import-dialog";
import { RevisionPanel, type BaselineInfo } from "./revision-panel";
import { SheetRowItem } from "./sheet-row";
import styles from "./sheet-panel.module.css";

type Props = {
  sheet: Sheet;
  state: SheetState;
  store: SheetStore;
  sources: Source[];
  baseline: BaselineInfo;
  drugs: ReadonlyMap<string, Drug>;
  /** 薬価データを読み込み終えたか */
  ready: boolean;
  alternatives: Alternatives;
  onSwitch: (from: Drug, to: Drug) => void;
  focusRequest: { code: string } | null;
  onQuantityDone: () => void;
};

export function SheetPanel({ sheet, state, store, sources, baseline, drugs, ready, alternatives, onSwitch, focusRequest, onQuantityDone }: Props) {
  const [importing, setImporting] = useState(false);
  const inputs = useRef(new Map<string, HTMLInputElement>());

  // 追加した直後は、その行の入力欄がまだ画面にない。useEffect は画面に反映された
  // あとで動くので、ここなら確実に入力欄をつかめる。
  useEffect(() => {
    if (focusRequest) inputs.current.get(focusRequest.code)?.focus();
  }, [focusRequest]);

  const codes = new Set(sheet.rows.map((r) => r.code));
  const isEmpty = sheet.rows.length === 0;

  return (
    <section className={styles.sheet} aria-labelledby="sheet-title">
      <div className={styles.head}>
        <h2 id="sheet-title">明細{!isEmpty && `（${sheet.rows.length}件）`}</h2>
        <div className={styles.actions}>
          <button type="button" className={styles.secondary} onClick={() => setImporting(true)} disabled={!ready}>
            まとめて入れる
          </button>
          <button type="button" onClick={() => downloadCsv(sheet, sources)} disabled={isEmpty || !ready}>
            CSVを保存
          </button>
          <button type="button" className={styles.danger} onClick={() => store.clear()} disabled={isEmpty}>
            すべて消す
          </button>
        </div>
      </div>

      <div role="status">
        {state.undo && (
          <p className={styles.undo}>
            {state.undo.label}
            <button type="button" onClick={() => store.undo()}>
              元に戻す
            </button>
          </p>
        )}
      </div>
      {state.saveFailed && (
        <p role="alert" className={styles.warning}>
          ブラウザに保存できませんでした。ページを閉じると明細が消えるので、CSVを保存してください。
        </p>
      )}

      {isEmpty ? (
        <p className={styles.empty}>薬を探して選ぶと、ここに並びます。Excelの表や保存したCSVは「まとめて入れる」から取り込めます。入力した内容はこのブラウザに自動で保存され、外部には送信されません。</p>
      ) : (
        <ul>
          {sheet.rows.map((row) => (
            <SheetRowItem
              key={row.code}
              row={row}
              ready={ready}
              inputRef={(el) => {
                inputs.current.set(row.code, el!);
                return () => void inputs.current.delete(row.code);
              }}
              onQuantityChange={(q) => store.setQuantity(row.code, q)}
              onQuantityDone={onQuantityDone}
              onRemove={() => store.remove(row.code, `「${row.drug?.name ?? row.code}」を消しました`)}
            >
              {row.drug && (
                <CheaperList drug={row.drug} cheaper={findCheaper(alternatives, row.drug)} used={codes} onSwitch={onSwitch} />
              )}
            </SheetRowItem>
          ))}
        </ul>
      )}

      <div className={styles.total}>
        <AmountBox label="合計" sen={sheet.total} />
        {ready && sheet.excluded > 0 && (
          <p className={styles.excluded}>未入力などの{sheet.excluded}件は、合計に入っていません。</p>
        )}
      </div>

      {ready && !isEmpty && <RevisionPanel sheet={sheet} baseline={baseline} />}

      {/* 開いている間だけ置く。閉じると中の state も消えるので、次は必ず空の状態から始まる */}
      {importing && (
        <ImportDialog
          drugs={drugs}
          current={state.lines}
          onImport={(lines, label) => store.replaceAll(lines, label)}
          onClose={() => setImporting(false)}
        />
      )}
    </section>
  );
}

function downloadCsv(sheet: Sheet, sources: Source[]) {
  const url = URL.createObjectURL(new Blob([toCsv(sheet, sources)], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = csvFileName(new Date());
  a.click();
  // 保存が始まる前に URL を無効にすると失敗するブラウザがあるため、少し待つ。
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
