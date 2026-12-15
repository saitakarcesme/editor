import http from "node:http";
import { readFile } from "node:fs/promises";
const mime = {
  html: "text/html",
  css: "text/css",
  js: "text/javascript",
  json: "application/json",
  wasm: "application/wasm",
};
http
  .createServer(async (req, res) => {
    const path = req.url.split("?")[0];
    const file = ["/editor", "/", "/editor/"].includes(path)
      ? "index.html"
      : path.match(/^\/assets\/editor\/([\w.-]+)$/)?.[1];
    try {
      if (!file || file.startsWith(".")) throw Error();
      const data = await readFile("dist/" + file);
      res
        .writeHead(200, {
          "Cross-Origin-Opener-Policy": "same-origin",
          "Cross-Origin-Embedder-Policy": "require-corp",
          "Content-Type":
            mime[file.split(".").pop()] || "application/octet-stream",
        })
        .end(data);
    } catch {
      res.writeHead(404).end();
    }
  })
  .listen(8793, "127.0.0.1");
