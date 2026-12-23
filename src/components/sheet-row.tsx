import type { ReactNode, Ref } from "react";
import { formatYen } from "@/domain/money";
import type { SheetRow } from "@/domain/sheet";
import { CategoryMark } from "./category-mark";
import styles from "./sheet-row.module.css";

type Props = {
  row: SheetRow;
  ready: boolean;
  inputRef: Ref<HTMLInputElement>;
  onQuantityChange: (quantity: string) => void;
  onQuantityDone: () => void;
  onRemove: () => void;
  /** 行の下に添える内容 */
  children?: ReactNode;
};

export function SheetRowItem({ row, ready, inputRef, onQuantityChange, onQuantityDone, onRemove, children }: Props) {
  const { code, drug, parsed, amount } = row;
  const name = drug?.name ?? code;
  const inputId = `quantity-${code}`;
  const errorId = `${inputId}-error`;
  const error =
    ready && !drug ? "今の薬価データに載っていないため、計算できません" : parsed.kind === "invalid" ? parsed.message : "";

  return (
    <li className={styles.row}>
      <div className={styles.drug}>
        {drug && <CategoryMark category={drug.category} />}
        <div>
          <p>{name}</p>
          <p className={styles.meta}>
            {drug?.maker && <span>{drug.maker}</span>}
            {drug && <span>薬価 {formatYen(drug.priceSen)}円</span>}
            {drug?.until && <span className={styles.until}>経過措置 {drug.until}</span>}
          </p>
        </div>
      </div>

      <div className={styles.quantity}>
        <label htmlFor={inputId} className="visually-hidden">
          {name}の数量{drug && `（1 = ${drug.spec}）`}
        </label>
        <input
          ref={inputRef}
          id={inputId}
          // type="number" は「12.」や全角数字の途中の値を読み取れないため、文字列として扱う
          type="text"
          inputMode="decimal"
          autoComplete="off"
          placeholder="数量"
          value={row.quantity}
          onChange={(e) => onQuantityChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) onQuantityDone();
          }}
          aria-invalid={parsed.kind === "invalid"}
          aria-describedby={error ? errorId : undefined}
        />
        {drug && (
          <span className={styles.unit} aria-hidden="true">
            <span className={styles.times}>×</span>
            {drug.spec}
          </span>
        )}
      </div>

      <p className={styles.amount}>{amount === null ? <span className={styles.none}>―</span> : `${formatYen(amount)}円`}</p>

      <button type="button" className={styles.remove} onClick={onRemove} aria-label={`${name}を明細から消す`}>
        消す
      </button>

      {error && (
        <p id={errorId} className={styles.error}>
          {error}
        </p>
      )}
      {children}
    </li>
  );
}
