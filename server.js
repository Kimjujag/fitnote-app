// 내 컴퓨터에서 확인할 때만 쓰는 서버. 실행: node server.js → http://localhost:3001
const http = require("http");
const fs = require("fs");
const path = require("path");

try {
  for (const line of fs.readFileSync(path.join(__dirname, ".env.local"), "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
} catch {
  console.log(".env.local 파일이 없어요. AI 기능은 동작하지 않아요.");
}

const API = { "/api/ai": require("./api/ai.js"), "/api/account": require("./api/account.js") };
const PUBLIC = path.join(__dirname, "public");
const TYPES = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript", ".svg": "image/svg+xml", ".webp": "image/webp", ".png": "image/png" };

http.createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (data) => {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify(data));
  };
  if (API[url.pathname]) {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => { req.body = Buffer.concat(chunks).toString("utf8"); API[url.pathname](req, res); });
    return;
  }
  const file = path.join(PUBLIC, url.pathname === "/" ? "index.html" : path.normalize(url.pathname));
  if (!file.startsWith(PUBLIC + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    return res.status(404).end("404");
  }
  res.setHeader("Content-Type", (TYPES[path.extname(file)] || "application/octet-stream") + "; charset=utf-8");
  fs.createReadStream(file).pipe(res);
}).listen(3001, () => console.log("http://localhost:3001"));
