import os from "node:os";
import http from "node:http";
import { pathToFileURL } from "node:url";
import express from "express";
import cors from "cors";
import { Server as SocketIOServer } from "socket.io";
import { RoomService } from "./services/room.service.js";
import { GameService } from "./services/game.service.js";
import { registerRoomHandlers } from "./socket/room.socket.js";
import { registerGameHandlers } from "./socket/game.socket.js";

export interface AppServerOptions {
  port?: number;
  host?: string;
  corsOrigin?: string | string[] | boolean;
}

export interface CreatedAppServer {
  app: express.Express;
  httpServer: http.Server;
  io: SocketIOServer;
  roomService: RoomService;
  gameService: GameService;
  listen: () => Promise<{ port: number; host: string; lanUrls: string[] }>;
  close: () => Promise<void>;
}

export function getLanAddresses(port: number): string[] {
  const interfaces = os.networkInterfaces();
  const urls: string[] = [];

  for (const entries of Object.values(interfaces)) {
    if (!entries) continue;
    for (const info of entries) {
      if (info.family === "IPv4" && !info.internal) {
        urls.push(`http://${info.address}:${port}`);
      }
    }
  }

  return urls;
}

export function createAppServer(
  options: AppServerOptions = {},
): CreatedAppServer {
  const port = options.port ?? Number(process.env.PORT ?? 3001);
  const host = options.host ?? process.env.HOST ?? "0.0.0.0";
  const corsOrigin = options.corsOrigin ?? true;
  if (
    (options.port === undefined && process.env.PORT?.trim() === "") ||
    !Number.isInteger(port) || port < 0 || port > 65535
  ) {
    throw new Error("PORT harus berupa bilangan bulat antara 0 dan 65535.");
  }
  if (!host.trim()) {
    throw new Error("HOST tidak boleh kosong.");
  }

  const app = express();
  app.use(cors({ origin: corsOrigin }));
  app.use(express.json());

  const roomService = new RoomService();
  const gameService = new GameService();

  app.get("/health", (_req, res) => {
    res.json({
      status: "ok",
      service: "wni-sims-lan-server",
      rooms: roomService.getRoomCount(),
      timestamp: Date.now(),
    });
  });

  app.get("/api/rooms", (_req, res) => {
    res.json({
      ok: true,
      data: roomService.listAvailableRooms(),
    });
  });

  const httpServer = http.createServer(app);
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: corsOrigin,
      methods: ["GET", "POST"],
    },
  });

  io.on("connection", (socket) => {
    registerRoomHandlers(io, socket, roomService, gameService);
    registerGameHandlers(io, socket, roomService, gameService);
  });

  function listen(): Promise<{ port: number; host: string; lanUrls: string[] }> {
    return new Promise((resolve, reject) => {
      httpServer.once("error", reject);
      httpServer.listen(port, host, () => {
        httpServer.off("error", reject);
        const address = httpServer.address();
        const boundPort =
          typeof address === "object" && address !== null ? address.port : port;
        resolve({
          port: boundPort,
          host,
          lanUrls: getLanAddresses(boundPort),
        });
      });
    });
  }

  function close(): Promise<void> {
    return new Promise((resolve, reject) => {
      io.close(() => {
        httpServer.close((err) => {
          if (err && (err as NodeJS.ErrnoException).code !== "ERR_SERVER_NOT_RUNNING") {
            reject(err);
            return;
          }
          resolve();
        });
      });
    });
  }

  return {
    app,
    httpServer,
    io,
    roomService,
    gameService,
    listen,
    close,
  };
}

const isDirectRun =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  Promise.resolve()
    .then(() => createAppServer().listen())
    .then(({ port, host, lanUrls }) => {
      console.log(`[WNI-Sims LAN Server] Mendengarkan pada http://${host}:${port}`);
      if (lanUrls.length > 0) {
        console.log("[WNI-Sims LAN Server] Alamat LAN yang tersedia:");
        for (const url of lanUrls) {
          console.log(`  - ${url}`);
        }
      }
    })
    .catch((err: unknown) => {
      console.error("[WNI-Sims LAN Server] Gagal menjalankan server:", err);
      process.exitCode = 1;
    });
}
