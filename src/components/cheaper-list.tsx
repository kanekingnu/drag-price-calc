import type { Drug } from "@/domain/dataset";
import { formatYen } from "@/domain/money";
import styles from "./cheaper-list.module.css";

const LIMIT = 5;

type Props = {
  drug: Drug;
  cheaper: Drug[];
  /** すでに明細にある薬のコード */
  used: ReadonlySet<string>;
  onSwitch: (from: Drug, to: Drug) => void;
};

/**
 * 成分・剤形・規格が同じで、薬価の安い薬の候補。
 * 開閉はブラウザ標準の details に任せるので、React の state は要らない。
 */
export function CheaperList({ drug, cheaper, used, onSwitch }: Props) {
  if (cheaper.length === 0) return null;
  return (
    <details className={styles.cheaper}>
      <summary>薬価の安い同種の薬（{cheaper.length}件）</summary>
      <p className={styles.note}>
        成分・剤形・規格が同じ薬です。効能や添加物が違うことがあるので、切り替えてよいかは薬剤師が確かめてください。
        {cheaper.length > LIMIT && `安い順に${LIMIT}件を表示しています。`}
      </p>
      <ul>
        {cheaper.slice(0, LIMIT).map((d) => (
          <li key={d.code}>
            <span className={styles.name}>
              {d.name}
              {d.maker && <span className={styles.maker}>{d.maker}</span>}
            </span>
            <span className={styles.price}>
              {formatYen(d.priceSen)}円（−{formatYen(drug.priceSen - d.priceSen)}円）
            </span>
            <button
              type="button"
              disabled={used.has(d.code)}
              onClick={() => onSwitch(drug, d)}
              aria-label={used.has(d.code) ? `${d.name}は明細にあります` : `${d.name}に切り替える`}
            >
              {used.has(d.code) ? "明細にあります" : "切り替える"}
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}
