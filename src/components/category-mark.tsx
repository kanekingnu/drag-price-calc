import type { Category } from "@/domain/dataset";
import styles from "./category-mark.module.css";

const MARKS: Record<Category, { char: string; className: string | undefined }> = {
  内用薬: { char: "内", className: styles.oral },
  注射薬: { char: "注", className: styles.injection },
  外用薬: { char: "外", className: styles.external },
  歯科用薬剤: { char: "歯", className: styles.dental },
};

/** 区分の印。薬袋の慣習にならい、外用薬は赤にする。 */
export function CategoryMark({ category }: { category: Category }) {
  const { char, className } = MARKS[category];
  return (
    <span className={`${styles.mark} ${className}`} title={category}>
      <span aria-hidden="true">{char}</span>
      <span className="visually-hidden">{category}</span>
    </span>
  );
}
