"use client";

import { useState } from "react";
import { changeRate, compareWithBaseline, decodeBaseline } from "@/domain/compare";
import { formatDate } from "@/domain/date";
import { formatSignedYen, formatYen } from "@/domain/money";
import type { Sheet } from "@/domain/sheet";
import styles from "./revision-panel.module.css";
import { useRemoteData } from "./use-remote-data";

/** 改定前の薬価データの場所と、いつ時点のものか */
export type BaselineInfo = { url: string; asOf: string };

/** 同じ明細を、薬価改定の前後で比べる。 */
export function RevisionPanel({ sheet, baseline }: { sheet: Sheet; baseline: BaselineInfo }) {
  // 一度開いたら中身を置いたままにする。開くまでは置かないので、
  // 比べない人は改定前の薬価データを読み込まずに済む。
  const [opened, setOpened] = useState(false);
  return (
    <details className={styles.panel} onToggle={(e) => e.currentTarget.open && setOpened(true)}>
      <summary>薬価改定の前後で比べる</summary>
      {opened && <Comparison sheet={sheet} baseline={baseline} />}
    </details>
  );
}

function Comparison({ sheet, baseline }: { sheet: Sheet; baseline: BaselineInfo }) {
  const remote = useRemoteData(baseline.url, decodeBaseline);

  if (remote.status === "loading") return <p role="status">改定前の薬価を読み込んでいます…</p>;
  if (remote.status === "error") {
    return (
      <p role="alert">
        改定前の薬価を読み込めませんでした。
        <button type="button" onClick={remote.retry}>
          もう一度読み込む
        </button>
      </p>
    );
  }

  const { rows, before, after, missing } = compareWithBaseline(sheet, remote.data);
  if (rows.length === 0 && missing.length === 0) return <p>薬と数量を入れると、改定の前後で比べられます。</p>;

  return (
    <>
      {rows.length > 0 && (
        <>
          <dl className={styles.summary}>
            <div>
              <dt>改定前（{formatDate(baseline.asOf)}）</dt>
              <dd>{formatYen(before)}円</dd>
            </div>
            <div>
              <dt>今の薬価</dt>
              <dd>{formatYen(after)}円</dd>
            </div>
            <div className={styles.diff}>
              <dt>差</dt>
              <dd>
                {formatSignedYen(after - before)}（{changeRate(before, after) ?? "―"}）
              </dd>
            </div>
          </dl>
          <ul aria-label="薬ごとの差（大きい順）" className={styles.rows}>
            {rows.map((r) => (
              <li key={r.code}>
                <span className={styles.name}>{r.name}</span>
                <span className={styles.change}>
                  {formatYen(r.before)}円<span className={styles.to}>から</span>
                  {formatYen(r.after)}円
                </span>
                <span className={styles.rowDiff}>{formatSignedYen(r.after - r.before)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {missing.length > 0 && (
        <p className={styles.note}>
          改定前の薬価がない{missing.length}件は、比較に入れていません（新しく収載された薬や、コードや規格が変わった薬）：
          {missing.join("、")}
        </p>
      )}
    </>
  );
}
