import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
const root = fileURLToPath(new URL("./dist/", import.meta.url));
const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    const name = decodeURIComponent(url.pathname);
    const target = path.resolve(
      root,
      "." + (name === "/" ? "/index.html" : name),
    );
    if (!target.startsWith(root)) {
      res.writeHead(403);
      res.end();
      return;
    }
    if (!(await stat(target)).isFile()) throw Error("Not found");
    res.writeHead(200, {
      "Content-Type": mime[path.extname(target)] || "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-cache",
    });
    res.end(await readFile(target));
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Файл не найден");
  }
});
server.on("error", (e) => {
  console.error("Не удалось запустить сервер:", e.message);
  process.exitCode = 1;
});
server.listen(4173, "127.0.0.1", () =>
  console.log("ОГЭ: http://localhost:4173\nДля остановки нажмите Ctrl+C"),
);
