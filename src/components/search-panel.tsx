"use client";

import { memo, useDeferredValue, useEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import type { Drug } from "@/domain/dataset";
import { formatYen, groupDigits } from "@/domain/money";
import { search, type SearchIndex } from "@/domain/search";
import { CategoryMark } from "./category-mark";
import styles from "./search-panel.module.css";

type Props = {
  index: SearchIndex;
  status: "loading" | "error" | "ready";
  onRetry: () => void;
  onAdd: (code: string) => void;
  inputRef: RefObject<HTMLInputElement | null>;
};

export const SearchPanel = memo(function SearchPanel({ index, status, onRetry, onAdd, inputRef }: Props) {
  const [query, setQuery] = useState("");
  // 回線が遅いと、JavaScript が動き出す前に入力欄だけが使える時間がある。value を渡して
  // React に管理させると、動き出した瞬間に空へ戻され、打った文字が消える。
  // 入力欄の中身はブラウザに持たせ、すでに打たれていた文字をここで読み取る。
  useEffect(() => {
    if (inputRef.current?.value) setQuery(inputRef.current.value);
  }, [inputRef]);

  // 入力欄はすぐに更新し、約 1.3 万件の検索と一覧の描画は後回しにする。
  // 続けて打つと途中の描画は捨てられるので、結果が重くても入力が引っかからない。
  const deferredQuery = useDeferredValue(query);
  const result = useMemo(() => search(index, deferredQuery), [index, deferredQuery]);
  const list = useRef<HTMLUListElement>(null);

  const focusResult = (position: number) => {
    const buttons = list.current?.querySelectorAll("button");
    buttons?.[Math.max(0, Math.min(position, buttons.length - 1))]?.focus();
  };

  const onInputKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    // 日本語の変換を確定する Enter は無視する。
    if (e.nativeEvent.isComposing) return;
    if (e.key === "ArrowDown" || e.key === "Enter") {
      e.preventDefault();
      focusResult(0);
    }
  };

  const onListKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const buttons = [...(list.current?.querySelectorAll("button") ?? [])];
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (current < 0) return;
    e.preventDefault();
    focusResult(current + (e.key === "ArrowDown" ? 1 : -1));
  };

  return (
    <section className={styles.panel} aria-labelledby="search-title">
      <h2 id="search-title">
        <label htmlFor="search">薬を探す</label>
      </h2>
      <input
        ref={inputRef}
        id="search"
        type="search"
        className={styles.input}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={onInputKeyDown}
        placeholder="例：アムロジピン 5mg"
        aria-describedby="search-help"
        autoComplete="off"
        spellCheck={false}
      />
      <p id="search-help" className={styles.help}>
        品名・成分名・メーカー・薬価基準コードで探せます。空白で区切ると絞り込めます。
      </p>

      <p role="status" className={styles.status}>
        {statusText(status, deferredQuery, result.total, result.drugs.length, result.similar)}
      </p>
      {status === "error" && (
        <button type="button" className={styles.retry} onClick={onRetry}>
          もう一度読み込む
        </button>
      )}

      <ul ref={list} className={styles.results} onKeyDown={onListKeyDown} aria-label="検索結果">
        {result.drugs.map((d) => (
          <ResultItem key={d.code} drug={d} onAdd={onAdd} />
        ))}
      </ul>
    </section>
  );
});

function ResultItem({ drug, onAdd }: { drug: Drug; onAdd: (code: string) => void }) {
  return (
    <li>
      <button type="button" className={styles.result} onClick={() => onAdd(drug.code)}>
        <CategoryMark category={drug.category} />
        <span className={styles.body}>
          <span className={styles.name}>{drug.name}</span>
          <span className={styles.meta}>
            {drug.spec}
            {drug.maker && <span>{drug.maker}</span>}
          </span>
          {drug.until && <span className={styles.until}>経過措置 {drug.until}</span>}
        </span>
        <span className={styles.price}>{formatYen(drug.priceSen)}円</span>
        <span className="visually-hidden">を明細に追加</span>
      </button>
    </li>
  );
}

function statusText(status: Props["status"], query: string, total: number, shown: number, similar: boolean): string {
  if (status === "loading") return "薬価データを読み込んでいます…";
  if (status === "error") return "薬価データを読み込めませんでした。通信状態を確かめてください。";
  if (query.trim() === "") return "";
  if (total === 0) return "見つかりませんでした。品名の一部だけでも探せます。";
  if (similar) return "一致する薬がないため、似た名前の薬を表示しています。";
  const count = `${groupDigits(String(total))}件`;
  return total > shown ? `${count}のうち${shown}件を表示しています。語を足すと絞り込めます。` : `${count}見つかりました。`;
}
