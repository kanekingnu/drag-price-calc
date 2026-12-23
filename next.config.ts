import type { NextConfig } from "next";

// GitHub Pages では https://<user>.github.io/<リポジトリ名>/ で配信されるため、
// 公開時だけ BASE_PATH="/<リポジトリ名>" を渡す。
const basePath = process.env.BASE_PATH ?? "";

const nextConfig: NextConfig = {
  output: "export",
  basePath,
  // next/link や next/script と違い、fetch の URL には basePath が付かない。
  // データの URL を自分で組み立てられるよう、コードからも読めるようにする。
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
};

export default nextConfig;
