import { describe, expect, it, vi } from "vitest";
import {
  createLanSocket,
  normalizeServerUrl,
  resolveDefaultServerUrl,
} from "../socketClient";

describe("socketClient endpoint resolution & normalization", () => {
  it("resolves HTTPS Funnel origin when no saved URL exists", () => {
    const page = {
      protocol: "https:",
      hostname: "ali.tail40bf1e.ts.net",
      origin: "https://ali.tail40bf1e.ts.net",
    };
    expect(resolveDefaultServerUrl(null, page)).toBe(
      "https://ali.tail40bf1e.ts.net",
    );
  });

  it("keeps HTTP localhost default with port 3001", () => {
    const page = {
      protocol: "http:",
      hostname: "localhost",
      origin: "http://localhost:5173",
    };
    expect(resolveDefaultServerUrl(null, page)).toBe("http://localhost:3001");
  });

  it("keeps HTTP LAN host default with port 3001", () => {
    const page = {
      protocol: "http:",
      hostname: "192.168.1.10",
      origin: "http://192.168.1.10:5173",
    };
    expect(resolveDefaultServerUrl(null, page)).toBe(
      "http://192.168.1.10:3001",
    );
  });

  it("preserves explicit custom LAN server URL under HTTPS Funnel", () => {
    const page = {
      protocol: "https:",
      hostname: "ali.tail40bf1e.ts.net",
      origin: "https://ali.tail40bf1e.ts.net",
    };
    expect(resolveDefaultServerUrl("http://192.168.1.10:3001", page)).toBe(
      "http://192.168.1.10:3001",
    );
  });

  it("ignores stale auto-generated http://<current-host>:3001 under HTTPS", () => {
    const page = {
      protocol: "https:",
      hostname: "ali.tail40bf1e.ts.net",
      origin: "https://ali.tail40bf1e.ts.net",
    };
    expect(
      resolveDefaultServerUrl("http://ali.tail40bf1e.ts.net:3001", page),
    ).toBe("https://ali.tail40bf1e.ts.net");
  });

  it("normalizes HTTPS funnel URLs without port 3001 and LAN URLs with port 3001", () => {
    const httpsPage = {
      protocol: "https:",
      hostname: "ali.tail40bf1e.ts.net",
      origin: "https://ali.tail40bf1e.ts.net",
    };
    expect(normalizeServerUrl("https://ali.tail40bf1e.ts.net", httpsPage)).toBe(
      "https://ali.tail40bf1e.ts.net",
    );
    expect(
      normalizeServerUrl("http://ali.tail40bf1e.ts.net:3001", httpsPage),
    ).toBe("https://ali.tail40bf1e.ts.net");
    expect(normalizeServerUrl("192.168.1.10", httpsPage)).toBe(
      "http://192.168.1.10:3001",
    );
    expect(normalizeServerUrl("http://192.168.1.10:3001", httpsPage)).toBe(
      "http://192.168.1.10:3001",
    );
  });

  it("preserves websocket+polling transports and reconnection config", () => {
    const socket = createLanSocket("https://ali.tail40bf1e.ts.net");
    const opts = socket.io.opts;
    expect(opts.transports).toEqual(["websocket", "polling"]);
    expect(opts.reconnection).toBe(true);
    expect(opts.autoConnect).toBe(false);
    expect(opts.reconnectionAttempts).toBe(10);
    expect(opts.reconnectionDelay).toBe(1000);
    expect(opts.timeout).toBe(8000);
    socket.close();
    vi.restoreAllMocks();
  });
});
