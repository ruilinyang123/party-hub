import * as fs from "fs";
import { createServer } from "http";
import * as path from "path";
import * as Koa from "koa";
import * as KoaBody from "koa-body";
import * as logger from "koa-logger";
import { Server } from "socket.io";

import * as cors from "@koa/cors";

import { WS_PATH_CLIPED } from "../../werewolf-frontend/shared/constants";
import useHandleError from "./middleware/handleError";
import router from "./routes";
import { setup } from "./ws";

const app = new Koa<
  { isKnownError: Boolean },
  { error: (status: number, msg: string) => void }
>();

const httpServer = createServer(app.callback());

const io = new Server(httpServer, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"],
  },
  path: WS_PATH_CLIPED,
  pingInterval: 25000,
  pingTimeout: 60000,
});

// listen to some events
setup(io);

const FRONTEND_DIST =
  process.env.FRONTEND_DIST ||
  path.resolve(__dirname, "../../werewolf-frontend/dist");

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".mp3": "audio/mpeg",
};

app
  .use(logger())
  .use(cors({ credentials: true }))

  .use(useHandleError())

  .use(KoaBody())

  .use(router.routes())
  .use(router.allowedMethods())
  .use(async (ctx) => {
    if (ctx.method !== "GET" && ctx.method !== "HEAD") return;
    if (!fs.existsSync(FRONTEND_DIST)) return;

    const reqPath = decodeURIComponent(ctx.path).replace(/^\/werewolf/, "") || "/";
    let filePath = path.join(FRONTEND_DIST, reqPath === "/" ? "index.html" : reqPath);
    if (!filePath.startsWith(FRONTEND_DIST)) return;

    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(FRONTEND_DIST, "index.html");
    }
    if (fs.existsSync(filePath)) {
      const ext = path.extname(filePath).toLowerCase();
      ctx.type = MIME_TYPES[ext] || "application/octet-stream";
      ctx.body = fs.createReadStream(filePath);
    }
  });

const PORT = Number(process.env.PORT || 3011);
httpServer.listen(PORT, "0.0.0.0", () => {
  console.log(`Werewolf server listening on 0.0.0.0:${PORT}`);
});

export default io;
