import type { Metadata, Viewport } from "next";
import "./globals.css";

const title = "薬価計算｜棚卸と見積のための薬価合計";
const description = "医薬品を検索して数量を入れると、最新の薬価で金額を合計します。登録不要で、入力内容はお使いのブラウザの中だけに保存されます。";
// SNS は相対 URL の画像を読めないので、公開先の URL で指定する。
const siteUrl = "https://kanekingnu.github.io/drug-price-calc/";

export const metadata: Metadata = {
  title,
  description,
  openGraph: {
    type: "website",
    locale: "ja_JP",
    siteName: "薬価計算",
    title,
    description,
    url: siteUrl,
    images: [{ url: `${siteUrl}og.png`, width: 1200, height: 630, alt: "薬の検索結果と明細、桁ごとに枠のある合計欄" }],
  },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = { themeColor: "#0b5c43" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}
