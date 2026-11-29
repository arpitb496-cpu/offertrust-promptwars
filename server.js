import http from "node:http";
import { readFile } from "node:fs/promises";
import room from "./api/room.js";
import googleReturn from "./api/google-return.js";
const files = {
  "/privacy.html": ["privacy.html", "text/html"],
  "/google-return.html": ["google-return.html", "text/html"],
  "/google-return.js": ["google-return.js", "text/javascript"],
  "/access.js": ["access.js", "text/javascript"],
  "/market.js": ["market.js", "text/javascript"],
  "/": ["index.html", "text/html"],
  "/app.js": ["app.js", "text/javascript"],
  "/style.css": ["style.css", "text/css"],
};
http
  .createServer(async (req, res) => {
    const path = new URL(req.url, "http://localhost").pathname;
    if (path === "/api/room") return room(req, res);
    if (path === "/api/google-return") return googleReturn(req, res);
    if (path === "/healthz") return res.end("ok");
    if (!files[path]) {
      res.writeHead(404);
      return res.end();
    }
    const [file, type] = files[path];
    res.setHeader("Content-Type", type + "; charset=utf-8");
    res.end(await readFile(new URL("./public/" + file, import.meta.url)));
  })
  .listen(Number(process.env.PORT || 8080), "0.0.0.0");
