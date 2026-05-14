const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");

const host = "127.0.0.1";
const port = Number(process.env.FRONTEND_PORT || 5175);
const root = path.join(process.cwd(), "frontend", "dist");

const mimeTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon"
};

function sendFile(res, filePath) {
  const ext = path.extname(filePath);
  const stream = fs.createReadStream(filePath);

  res.writeHead(200, {
    "Cache-Control": "no-store",
    "Content-Type": mimeTypes[ext] || "application/octet-stream"
  });

  stream.pipe(res);
}

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent(new URL(req.url, `http://${host}:${port}`).pathname);
  const requestedPath = path.normalize(path.join(root, urlPath));
  const safeRoot = root + path.sep;

  if (!requestedPath.startsWith(safeRoot) && requestedPath !== root) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  const filePath =
    fs.existsSync(requestedPath) && fs.statSync(requestedPath).isFile()
      ? requestedPath
      : path.join(root, "index.html");

  sendFile(res, filePath);
});

server.listen(port, host, () => {
  console.log(`Frontend app running at http://${host}:${port}/`);
});
