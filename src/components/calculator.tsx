"use client";

import { useCallback, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { groupAlternatives } from "@/domain/alternatives";
import { decodeDataset, type Drug, type Source } from "@/domain/dataset";
import { buildIndex } from "@/domain/search";
import { calculate } from "@/domain/sheet";
import { createSheetStore } from "@/state/sheet-store";
import styles from "./calculator.module.css";
import type { BaselineInfo } from "./revision-panel";
import { SearchPanel } from "./search-panel";
import { SheetPanel } from "./sheet-panel";
import { useRemoteData } from "./use-remote-data";

const store = createSheetStore(() => window);
const NO_DRUGS: Drug[] = [];

type Props = { dataUrl: string; baseline: BaselineInfo; sources: Source[] };

export function Calculator({ dataUrl, baseline, sources }: Props) {
  const data = useRemoteData(dataUrl, decodeDataset);
  const drugs = data.status === "ready" ? data.data.drugs : NO_DRUGS;

  // 静的な HTML には利用者の明細が入っていない。useSyncExternalStore は、最初の表示では
  // getServerSnapshot（空）を使って HTML と一致させ、その直後に保存済みの内容へ切り替える。
  // useState の初期値で localStorage を読むと、HTML と食い違ってエラーになる。
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);

  // 約 1.3 万件の下ごしらえなので、データが変わったときだけやり直す。
  const index = useMemo(() => buildIndex(drugs), [drugs]);
  const byCode = useMemo(() => new Map(drugs.map((d) => [d.code, d])), [drugs]);

  const alternatives = useMemo(() => groupAlternatives(drugs), [drugs]);

  // 合計は state に持たず、明細と薬価から毎回計算する。持つと更新漏れで食い違う。
  const sheet = calculate(state.lines, byCode);

  // 追加した行の数量欄へカーソルを移す指示。同じ薬を続けて選んでも
  // 新しい指示として扱えるよう、文字列ではなくオブジェクトで持つ。
  const [focusRequest, setFocusRequest] = useState<{ code: string } | null>(null);
  const searchInput = useRef<HTMLInputElement>(null);

  // SearchPanel を memo 化しているので、渡す関数も同じものを使い回す。
  // 数量を 1 文字打つたびに検索結果まで描き直すのを防ぐ。
  const add = useCallback((code: string) => {
    store.add(code);
    setFocusRequest({ code });
  }, []);

  return (
    <div className={styles.layout}>
      <SearchPanel index={index} status={data.status} onRetry={data.retry} onAdd={add} inputRef={searchInput} />
      <SheetPanel
        sheet={sheet}
        state={state}
        store={store}
        sources={sources}
        baseline={baseline}
        drugs={byCode}
        ready={data.status === "ready"}
        alternatives={alternatives}
        onSwitch={(from, to) => {
          store.replace(from.code, to.code, `「${from.name}」を「${to.name}」に切り替えました`);
          setFocusRequest({ code: to.code });
        }}
        focusRequest={focusRequest}
        onQuantityDone={() => searchInput.current?.select()}
      />
    </div>
  );
}
