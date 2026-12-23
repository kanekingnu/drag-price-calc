import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "薬価計算｜棚卸と見積のための薬価合計",
  description: "医薬品を検索して数量を入れると、最新の薬価で金額を合計します。登録不要で、入力内容はお使いのブラウザの中だけに保存されます。",
};

export const viewport: Viewport = { themeColor: "#0b5c43" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}
