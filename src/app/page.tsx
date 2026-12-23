import { readFile } from "node:fs/promises";
import path from "node:path";
import { Calculator } from "@/components/calculator";
import { SourceNotes } from "@/components/source-notes";
import { decodeDataset } from "@/domain/dataset";
import styles from "./page.module.css";

/**
 * サーバーコンポーネント。静的書き出しなので、next build のときに 1 回だけ実行される。
 *
 * 適用日と出典はここで HTML に埋め込む。約 1.3 万件の品目は HTML に入れず、
 * ブラウザから別ファイルとして取得する（HTML が重くならず、キャッシュも効く）。
 */
export default async function Page() {
  const file = await readFile(path.join(process.cwd(), "public/data/yakka.json"), "utf8");
  const { sources } = decodeDataset(JSON.parse(file));

  // データが変わったときだけ URL が変わるので、古いキャッシュを読むことがない。
  const version = sources.map((s) => s.sha256.slice(0, 6)).join("");
  const dataUrl = `${process.env.NEXT_PUBLIC_BASE_PATH}/data/yakka.json?v=${version}`;

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1>薬価計算</h1>
        <p>薬を探して数量を入れると、薬価で金額を合計します。棚卸や見積の下書きに。</p>
      </header>
      <main>
        <Calculator dataUrl={dataUrl} sources={sources} />
      </main>
      <SourceNotes sources={sources} />
    </div>
  );
}
