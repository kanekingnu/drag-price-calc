import { formatYen, splitSen } from "@/domain/money";
import styles from "./amount-box.module.css";

/** 伝票の金額欄の桁の見出し（右から） */
const HEADS = ["円", "十", "百", "千", "万", "十", "百", "千", "億", "十", "百", "千", "兆", "十", "百", "千", "京"];
const MIN_CELLS = 8;

/** 伝票の金額欄。1 桁ずつ枠に入れ、桁の読み違いを防ぐ。 */
export function AmountBox({ label, sen }: { label: string; sen: bigint }) {
  const parts = splitSen(sen);
  const text = `¥${parts.yen}`;
  const width = Math.max(MIN_CELLS, text.length);
  const cells = text.padStart(width).split("");

  return (
    <div className={styles.wrap}>
      <span className={styles.label} id="total-label">
        {label}
      </span>
      {/* 1 桁ずつ読み上げられないよう、読み上げ用には普通の数字を渡す */}
      <output className="visually-hidden" aria-labelledby="total-label">
        {formatYen(sen)}円
      </output>
      <div className={styles.box} aria-hidden="true">
        {cells.map((c, i) => {
          const place = width - 1 - i;
          return (
            <span key={place} className={styles.cell} data-group={place % 3 === 0 && place > 0 ? "" : undefined}>
              <span className={styles.head}>{HEADS[place]}</span>
              <span className={styles.digit}>{c.trim()}</span>
            </span>
          );
        })}
        <span className={`${styles.cell} ${styles.sen}`}>
          <span className={styles.head}>銭</span>
          <span className={styles.digit}>{parts.sen}</span>
        </span>
      </div>
    </div>
  );
}
