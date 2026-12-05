/* Local preview server: serves the site and runs the real Netlify Functions
   against an in-memory database. For developers only:
     ADMIN_KEY=some-test-passcode node tests/dev-server.mjs   (port 8888)
   Nothing here is deployed. */
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createMemoryBlobs } from "./mock-blobs.mjs";
import { _setStoreFactory } from "../netlify/functions/lib/common.mjs";
import content from "../netlify/functions/content.mjs";
import signups from "../netlify/functions/signups.mjs";
import images from "../netlify/functions/images.mjs";
import calendar from "../netlify/functions/calendar.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const mem = createMemoryBlobs();
_setStoreFactory(mem.factory);
const routes = { "/api/content": content, "/api/signups": signups, "/api/images": images, "/api/calendar.ics": calendar };
// Send the same Content-Security-Policy as netlify.toml so preview catches violations.
const CSP = ((await fs.readFile(path.join(ROOT, "netlify.toml"), "utf8")).match(/Content-Security-Policy = "([^"]+)"/) || [])[1] || "";
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".png": "image/png", ".json": "application/json" };

export function start(port) {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost:" + port);
    const fn = routes[url.pathname];
    if (fn) {
      const chunks = []; for await (const c of req) chunks.push(c);
      const body = chunks.length ? Buffer.concat(chunks) : undefined;
      const r = await fn(new Request(url, { method: req.method, headers: req.headers, body: ["GET", "HEAD"].includes(req.method) ? undefined : body }));
      res.writeHead(r.status, Object.fromEntries(r.headers));
      res.end(Buffer.from(await r.arrayBuffer()));
      return;
    }
    let p = decodeURIComponent(url.pathname); if (p === "/") p = "/index.html";
    const file = path.join(ROOT, p);
    if (!file.startsWith(ROOT) || p.includes("..")) { res.writeHead(403); return res.end(); }
    try { const data = await fs.readFile(file); res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream", "content-security-policy": CSP }); res.end(data); }
    catch { res.writeHead(404); res.end("not found"); }
  });
  return new Promise((r) => server.listen(port, () => r(server)));
}
if (process.argv[1] && process.argv[1].endsWith("dev-server.mjs")) {
  if (!process.env.ADMIN_KEY) { console.log("Set ADMIN_KEY first."); process.exit(1); }
  const port = +(process.env.PORT || 8888);
  start(port).then(() => console.log("Preview on http://localhost:" + port));
}
