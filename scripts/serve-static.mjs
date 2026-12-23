// out/ を GitHub Pages と同じパス（/<リポジトリ名>/）で配信する、確認用の小さなサーバー。
// ルート直下で確かめると、basePath の付け忘れによるリンク切れを見落とす。
import { createReadStream, statSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";

const root = path.resolve("out");
const base = process.env.BASE_PATH ?? "";
const port = Number(process.env.PORT ?? 3000);
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".txt": "text/plain",
};

createServer((req, res) => {
  const { pathname } = new URL(req.url, "http://localhost");
  const relative = pathname.startsWith(`${base}/`) ? decodeURIComponent(pathname.slice(base.length)) : null;
  const file = relative && path.join(root, relative.endsWith("/") ? `${relative}index.html` : relative);
  if (!file || !file.startsWith(root + path.sep) || !statSync(file, { throwIfNoEntry: false })?.isFile()) {
    res.writeHead(404).end("Not Found");
    return;
  }
  res.writeHead(200, { "Content-Type": types[path.extname(file)] ?? "application/octet-stream" });
  createReadStream(file).pipe(res);
}).listen(port, () => console.log(`http://localhost:${port}${base}/`));
