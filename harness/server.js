import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const HOMURA_DIR = path.join(REPO_ROOT, "browser", "homura");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".xhtml": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
};

function safeResolve(baseDir, relPath) {
  const cleanRel = relPath.replace(/^\/+/, "");
  const target = path.resolve(baseDir, cleanRel);
  if (!target.startsWith(baseDir + path.sep) && target !== baseDir) {
    return null;
  }
  return target;
}

export function createHarnessServer() {
  return http.createServer((req, res) => {
    const reqUrl = new URL(req.url || "/", "http://127.0.0.1");
    let pathname = decodeURIComponent(reqUrl.pathname);

    if (pathname === "/") {
      pathname = "/shell/homura-simulator.html";
    } else if (pathname === "/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, app: "Homura Preview Harness" }));
      return;
    }

    let filePath = null;
    if (pathname.startsWith("/homura/")) {
      filePath = safeResolve(HOMURA_DIR, pathname.slice("/homura/".length));
    } else if (pathname.startsWith("/branding/")) {
      filePath = safeResolve(path.join(REPO_ROOT, "branding", "homura"), pathname.slice("/branding/".length));
    } else {
      filePath = safeResolve(__dirname, pathname);
    }

    if (!filePath || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
    if (ext === ".xhtml") {
      let html = fs.readFileSync(filePath, "utf-8");
      html = html
        .replace(/chrome:\/\/homura\/content\//g, "/homura/")
        .replace(/chrome:\/\/branding\/content\/icon(\d+)\.png/g, "/branding/default$1.png")
        .replace(/chrome:\/\/branding\/content\/favicon\.ico/g, "/branding/favicon.ico");
      res.end(html);
      return;
    }
    fs.createReadStream(filePath).pipe(res);
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 4177);
  const server = createHarnessServer();
  server.listen(port, "127.0.0.1", () => {
    console.log(`Homura Preview Harness running at http://127.0.0.1:${port}/`);
  });
}
