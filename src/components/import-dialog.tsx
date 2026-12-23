"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import type { Drug } from "@/domain/dataset";
import { decodeText, mergeLines, parseImport } from "@/domain/import";
import type { SheetLine } from "@/domain/sheet";
import styles from "./import-dialog.module.css";

const MAX_FILE_SIZE = 2 * 1024 * 1024;
const MAX_SHOWN = 100;

type Props = {
  drugs: ReadonlyMap<string, Drug>;
  current: readonly SheetLine[];
  onImport: (lines: SheetLine[], label: string) => void;
  onClose: () => void;
};

export function ImportDialog({ drugs, current, onImport, onClose }: Props) {
  // CSV を選んでも、中身を貼り付け欄に入れるだけにする。
  // 入口が 1 つになるので、読み取りの処理も state も 1 つで済む。
  const [text, setText] = useState("");
  const [fileError, setFileError] = useState("");
  const result = useMemo(() => parseImport(text, drugs), [text, drugs]);
  const merged = useMemo(() => mergeLines(current, result.lines), [current, result]);

  // showModal は DOM の命令なので、画面に置かれたあとに ref から呼ぶ。
  // open 属性で開くと、背景の操作を止めたり Esc で閉じたりする機能が働かない。
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    // 開発時の StrictMode は effect を 2 回動かす。後始末で close() を呼ぶと、その close イベントで
    // 開いた直後に閉じてしまう。要素ごと画面から外れるので、後始末は要らない。
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    setFileError("");
    if (file.size > MAX_FILE_SIZE) {
      setFileError("ファイルが大きすぎます。2MBまでのCSVを選んでください。");
    } else if (/\.xls[xmb]?$/i.test(file.name)) {
      setFileError("Excelのファイルは直接読めません。表をコピーして貼り付けるか、CSVで保存してから選んでください。");
    } else {
      try {
        setText(decodeText(new Uint8Array(await file.arrayBuffer())));
      } catch {
        setFileError("ファイルを読み込めませんでした。もう一度選んでください。");
      }
    }
    input.value = ""; // 同じファイルを直して選び直しても、change が起きるようにする
  };

  const finish = (lines: SheetLine[]) => {
    onImport(lines, `${result.lines.length}件を入れました`);
    onClose();
  };

  const count = result.lines.length;
  const codes = new Set(current.map((l) => l.code));
  const overlap = result.lines.filter((l) => codes.has(l.code)).length;

  return (
    <dialog ref={dialog} className={styles.dialog} aria-labelledby="import-title" onClose={onClose}>
      <h2 id="import-title">まとめて入れる</h2>
      <p id="import-help" className={styles.help}>
        Excelで薬価基準コードと数量の2列をコピーして、貼り付けてください。このアプリで保存したCSVも読み込めます。薬価は今のデータで計算し直します。
      </p>

      <label htmlFor="import-text" className={styles.label}>
        貼り付け欄
      </label>
      <textarea
        id="import-text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        aria-describedby="import-help"
        placeholder={"2189015F2020\t100\n1149019F1560\t30"}
        rows={6}
        spellCheck={false}
        autoComplete="off"
      />
      <label className={styles.file}>
        CSVファイルを選ぶ
        <input type="file" accept=".csv,.tsv,.txt,text/csv,text/plain" onChange={onFile} />
      </label>
      {fileError && (
        <p role="alert" className={styles.problem}>
          {fileError}
        </p>
      )}

      <div role="status" className={styles.status}>
        {text.trim() !== "" && (
          <p>
            {count > 0 ? `${count}件の薬を読み取りました。` : "取り込める薬がありません。"}
            {result.combined > 0 && `同じ薬の行があった${result.combined}件は、数量を足しています。`}
            {result.problems.length > 0 && (
              <span className={styles.problem}>読めなかった{result.problems.length}行は入りません。</span>
            )}
          </p>
        )}
      </div>

      {result.problems.length > 0 && (
        <ul className={styles.list} aria-label="読めなかった行" tabIndex={0}>
          {result.problems.slice(0, MAX_SHOWN).map((p) => (
            <li key={p.row}>
              <span className={styles.problem}>
                {p.row}行目：{p.message}
              </span>
              <span className={styles.source}>{p.text}</span>
            </li>
          ))}
        </ul>
      )}
      {count > 0 && (
        <ul className={styles.list} aria-label="読み取った薬" tabIndex={0}>
          {result.lines.slice(0, MAX_SHOWN).map((l) => (
            <li key={l.code}>
              <span>{drugs.get(l.code)?.name}</span>
              <span className={styles.quantity}>
                {l.quantity || "数量なし"} × {drugs.get(l.code)?.spec}
              </span>
            </li>
          ))}
          {count > MAX_SHOWN && <li>ほか{count - MAX_SHOWN}件</li>}
        </ul>
      )}
      {current.length > 0 && overlap > 0 && (
        <p className={styles.help}>
          {overlap}件はすでに明細にあります。「今の明細に足す」を選ぶと、数量を足します。
          {merged.conflicts.length > 0 && `うち${merged.conflicts.length}件は数量を足せないため、今の数量のままにします。`}
        </p>
      )}

      <div className={styles.buttons}>
        <button type="button" onClick={onClose}>
          やめる
        </button>
        {current.length > 0 ? (
          <>
            <button type="button" disabled={count === 0} onClick={() => finish(result.lines)}>
              今の明細と入れ替える
            </button>
            <button type="button" className={styles.primary} disabled={count === 0} onClick={() => finish(merged.lines)}>
              今の明細に足す
            </button>
          </>
        ) : (
          <button type="button" className={styles.primary} disabled={count === 0} onClick={() => finish(result.lines)}>
            明細に入れる
          </button>
        )}
      </div>
    </dialog>
  );
}
