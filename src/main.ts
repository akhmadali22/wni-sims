import { createApp } from "vue";
import "./style.css";
import App from "./App.vue";
import { appProgressController } from "./services/progressController";

declare global {
  interface Window {
    __wniDismissPrebootLoader?: (opts?: { immediate?: boolean }) => void;
    __wniSyncPrebootProgress?: (progress: number, statusMessage?: string) => void;
    __wniSetPrebootError?: (message: string | null) => void;
  }
}

interface ByteResourceTracker {
  basePct: number;
  seen: Set<string>;
  bytesByKey: Map<string, number>;
}

const PREBOOT_BASE_PCT = 5;
const PREBOOT_MAX_STAGE_FRACTION = 1;

function getResourceKey(entry: PerformanceResourceTiming): string {
  try {
    const u = new URL(entry.name);
    const tail = u.pathname === "/" ? "/" : u.pathname.split("/").pop() || u.pathname;
    return `${tail}${u.search}`;
  } catch {
    return entry.name;
  }
}

function getResourceBytes(entry: PerformanceResourceTiming): number {
  const raw =
    entry.encodedBodySize > 0
      ? entry.encodedBodySize
      : entry.decodedBodySize > 0
        ? entry.decodedBodySize
        : entry.transferSize > 0
          ? entry.transferSize
          : 1;
  return Math.max(1, raw);
}

function bridgeControllerToPreboot(): void {
  if (typeof window === "undefined") return;

  appProgressController.subscribe((snapshot) => {
    if (snapshot.status === "error") {
      window.__wniSetPrebootError?.(snapshot.errorMessage || "Gagal memuat aplikasi.");
      return;
    }
    window.__wniSetPrebootError?.(null);
    window.__wniSyncPrebootProgress?.(snapshot.progress, snapshot.stageLabel);
  });
}

function initByteWeightedPrebootTracker(): void {
  if (typeof window === "undefined" || typeof performance === "undefined") return;

  const tracker: ByteResourceTracker = {
    basePct: PREBOOT_BASE_PCT,
    seen: new Set<string>(),
    bytesByKey: new Map<string, number>(),
  };

  appProgressController.reset(tracker.basePct);
  appProgressController.completeStage("html-startup", "Tampilan awal dimuat.");
  appProgressController.startStage("js-boot", "Menginisialisasi modul aplikasi...");

  const computeAndSync = (currentLabel?: string) => {
    const entries = (performance.getEntriesByType?.("resource") ?? []) as
      | PerformanceResourceTiming[];

    let totalBytes = 0;
    let loadedBytes = 0;
    let latestFilename = currentLabel || "";

    for (const entry of entries) {
      if (!entry.name || entry.name.startsWith("data:")) continue;
      const key = `${entry.name}#${entry.startTime}`;
      const bytes = getResourceBytes(entry);
      tracker.bytesByKey.set(key, bytes);
      totalBytes += bytes;

      if (entry.responseEnd > 0) {
        loadedBytes += bytes;
      }
      if (!tracker.seen.has(key)) {
        tracker.seen.add(key);
        latestFilename = getResourceKey(entry);
      }
    }

    const ratio = totalBytes > 0 ? loadedBytes / totalBytes : 0;
    const fraction = Math.min(PREBOOT_MAX_STAGE_FRACTION, Math.max(0, ratio));
    const msg = latestFilename ? `Memuat ${latestFilename}...` : "Menginisialisasi modul aplikasi...";
    appProgressController.reportProgress("js-boot", fraction, msg);
  };

  computeAndSync();

  if (typeof PerformanceObserver !== "undefined") {
    try {
      const observer = new PerformanceObserver((list) => {
        let lastName = "";
        for (const entry of list.getEntries()) {
          const res = entry as PerformanceResourceTiming;
          if (res.name && !res.name.startsWith("data:")) {
            lastName = getResourceKey(res);
          }
        }
        computeAndSync(lastName || undefined);
      });
      observer.observe({ type: "resource", buffered: true });

      window.addEventListener(
        "load",
        () => {
          computeAndSync("Modul siap");
          appProgressController.completeStage("js-boot", "Modul aplikasi siap.");
          observer.disconnect();
        },
        { once: true },
      );
    } catch {
      appProgressController.completeStage("js-boot", "Modul aplikasi siap.");
    }
  } else {
    appProgressController.completeStage("js-boot", "Modul aplikasi siap.");
  }
}

bridgeControllerToPreboot();
initByteWeightedPrebootTracker();

const app = createApp(App);
appProgressController.startStage("vue-mount", "Memasang antarmuka Vue...");
app.mount("#app");
appProgressController.completeStage("vue-mount", "Antarmuka Vue terpasang.");
