import http from 'node:http';
import { readFile } from 'node:fs/promises';

const rawPort = process.env.PORT;
const port = rawPort !== undefined && rawPort !== '' ? Number(rawPort) : 3000;
if (!Number.isInteger(port) || port < 0 || port > 65535) {
  console.error('PORT must be an integer between 0 and 65535.');
  process.exit(1);
}
const publicFiles = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/index.html", ["index.html", "text/html; charset=utf-8"]],
  ["/equations.html", ["equations.html", "text/html; charset=utf-8"]],
  ["/definitions.html", ["definitions.html", "text/html; charset=utf-8"]],
  ["/profile.html", ["profile.html", "text/html; charset=utf-8"]],
  ["/dashboard.html", ["dashboard.html", "text/html; charset=utf-8"]],
  ["/favicon.ico", ["favicon.ico", "image/x-icon"]],
  ["/styles.css", ["styles.css", "text/css; charset=utf-8"]],
  ["/booklet.css", ["booklet.css", "text/css; charset=utf-8"]],
  ...["booklet.js", "firebase-config.js", "firebase-app.js", "profile-store.js", "auth.js", "auth-menu.js", "profile.js",
    "dashboard.js", "syllabus.js", "study-stats.js", "study-store.js", "deck-ratings.js"]
    .map(file => [`/${file}`, [file, "application/javascript; charset=utf-8"]]),
  ["/equations.json", ["equations.json", "application/json; charset=utf-8"]],
  ["/definitions.json", ["definitions.json", "application/json; charset=utf-8"]],
  ["/booklet-reference.json", ["booklet-reference.json", "application/json; charset=utf-8"]],
]);

const server = http.createServer(async (req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { Allow: "GET, HEAD" });
    res.end("Method Not Allowed\n");
    return;
  }

  let pathname;
  try {
    pathname = new URL(req.url, "http://localhost").pathname;
  } catch {
    res.writeHead(400);
    res.end("Bad Request\n");
    return;
  }

  const file = publicFiles.get(pathname);
  if (!file) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not Found\n");
    return;
  }

  try {
    const body = await readFile(new URL(`./${file[0]}`, import.meta.url));
    res.writeHead(200, {
      "Content-Type": file[1],
      "X-Content-Type-Options": "nosniff",
    });
    res.end(req.method === "HEAD" ? undefined : body);
  } catch (error) {
    console.error(`Unable to serve ${file[0]}:`, error);
    res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Internal Server Error\n");
  }
});

server.listen(port, "127.0.0.1", () => {
  const address = server.address();
  console.log(`Server running at http://localhost:${address.port}/`);
});

server.on("error", (error) => {
  console.error("Unable to start server:", error);
  process.exitCode = 1;
});
