// XTREME Full-Stack Server: SQLite REST API + Background Scheduler + Static SPA Host
const http = require("http");
const fs = require("fs");
const path = require("path");
const { seedDatabase } = require("./backend/seed");
const { startScheduler } = require("./backend/scheduler");
const { createApiRouter } = require("./backend/router");

seedDatabase(false);
startScheduler(60_000);
const routeApi = createApiRouter();

const root = path.join(__dirname, "public");
const port = process.env.PORT || 5000;
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

function safeDecode(rawUrl) {
  try {
    return decodeURIComponent(String(rawUrl || "/").split("?")[0]);
  } catch {
    return null;
  }
}

http
  .createServer((req, res) => {
    const urlPath = safeDecode(req.url);
    if (!urlPath) {
      res.writeHead(400);
      return res.end("Bad Request");
    }
    if (urlPath.startsWith("/api/") || urlPath === "/api") {
      return routeApi(req, res);
    }

    let file = path.normalize(path.join(root, urlPath));
    if (!file.startsWith(root)) {
      res.writeHead(403);
      return res.end("Forbidden");
    }
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      if (path.extname(urlPath)) {
        res.writeHead(404);
        return res.end("Not Found");
      }
      file = path.join(root, "index.html");
    }
    res.writeHead(200, {
      "Content-Type": types[path.extname(file)] || "application/octet-stream",
      "Cache-Control": "no-store",
    });
    fs.createReadStream(file).pipe(res);
  })
  .listen(port, () => console.log("XTREME SQLite Backend & App running at http://localhost:" + port));
