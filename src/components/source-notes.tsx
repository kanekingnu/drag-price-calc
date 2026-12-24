import type { Source } from "@/domain/dataset";
import { formatDate } from "@/domain/date";
import { groupDigits } from "@/domain/money";
import styles from "./source-notes.module.css";

/** 適用日・出典・免責。操作がないのでサーバーコンポーネントのままにし、JavaScript を配らない。 */
type Props = { sources: Source[]; /** 改定前の薬価の出典 */ oldSources: Source[] };

export function SourceNotes({ sources, oldSources }: Props) {
  const pages = [...new Set(sources.map((s) => s.pageUrl))];
  const oldPages = [...new Set(oldSources.map((s) => s.pageUrl))];
  return (
    <footer className={styles.notes}>
      <section aria-labelledby="dates-title">
        <h2 id="dates-title">薬価の適用日</h2>
        <dl className={styles.dates}>
          {sources.map((s) => (
            <div key={s.category}>
              <dt>{s.category}</dt>
              <dd>
                <time dateTime={s.effectiveDate}>{formatDate(s.effectiveDate)}</time>（{groupDigits(String(s.count))}品目）
              </dd>
            </div>
          ))}
        </dl>
      </section>
      <section aria-labelledby="source-title">
        <h2 id="source-title">出典</h2>
        <p>
          {pages.map((url) => (
            <a key={url} href={url}>
              「薬価基準収載品目リスト及び後発医薬品に関する情報について」（厚生労働省）
            </a>
          ))}
          と、改定前の薬価として
          {oldPages.map((url) => (
            <a key={url} href={url}>
              前年度の同じリスト
            </a>
          ))}
          を、このアプリの作者（kanekingnu）が加工して作成。英数字と記号を半角にし、必要な項目だけを取り出しています。元のデータは
          <a href="https://www.digital.go.jp/resources/open_data/public_data_license_v1.0">公共データ利用規約（第1.0版）PDL1.0</a>
          に従って利用しています。
        </p>
      </section>
      <section aria-labelledby="disclaimer-title">
        <h2 id="disclaimer-title">ご利用にあたって</h2>
        <p>
          個人が作成したもので、厚生労働省とは関係ありません。計算するのは薬価×数量だけで、診療報酬の点数、患者負担額、消費税、仕入れ価格は扱いません。請求や調剤、治療の判断には使わず、正式な薬価は必ず出典で確かめてください。内容の正確さは保証しません。
        </p>
        <p>患者さんの氏名など、個人の情報は入力しないでください。</p>
      </section>
    </footer>
  );
}
