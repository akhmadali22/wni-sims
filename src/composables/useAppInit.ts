import { nextTick, onBeforeUnmount, ref } from "vue";
import { board } from "../data/board";
import { properties } from "../data/properties";
import { destinyCards } from "../data/destiny-cards";
import { disasterCards } from "../data/disaster-cards";
import { validateBoardAndEconomyCompatibility } from "../engine/GameEngine";
import {
  appProgressController,
  type ProgressControllerSnapshot,
} from "../services/progressController";

export type InitStage =
  | "startup"
  | "loading-data"
  | "initializing-engine"
  | "finalizing"
  | "ready"
  | "error";

export interface AppInitSnapshot {
  stage: InitStage;
  statusMessage: string;
  progress: number | null;
  errorMessage: string | null;
  errorDetail: string | null;
  isReady: boolean;
  canRetry: boolean;
  isRetrying: boolean;
}

function mapStageIdToLegacy(stageId: string, status: ProgressControllerSnapshot["status"]): InitStage {
  if (status === "error") return "error";
  if (status === "ready" || stageId === "ready") return "ready";
  if (stageId === "game-data") return "loading-data";
  if (stageId === "game-engine") return "initializing-engine";
  if (stageId === "board-prep" || stageId === "critical-deps") return "finalizing";
  if (status === "finalizing" || stageId === "renderer-prep") return "finalizing";
  return "startup";
}

function formatError(err: unknown): { message: string; detail: string } {
  if (err instanceof Error) {
    return {
      message: err.message || "Terjadi kesalahan saat menyiapkan aplikasi.",
      detail: err.stack || err.name,
    };
  }
  return {
    message: "Terjadi kesalahan saat menyiapkan aplikasi.",
    detail: String(err),
  };
}

export function useAppInit() {
  const initialSnap = appProgressController.getSnapshot();

  const stage = ref<InitStage>(
    mapStageIdToLegacy(initialSnap.stageId, initialSnap.status),
  );
  const statusMessage = ref<string>(initialSnap.stageLabel);
  const progress = ref<number | null>(initialSnap.progress);
  const errorMessage = ref<string | null>(initialSnap.errorMessage);
  const errorDetail = ref<string | null>(initialSnap.errorDetail);
  const isReady = ref<boolean>(initialSnap.status === "ready");
  const isRetrying = ref<boolean>(false);

  let activeRunToken = 0;
  let disposed = false;
  let watchdogTimer: ReturnType<typeof setTimeout> | null = null;
  let inFlightPromise: Promise<void> | null = null;

  const unsubscribe = appProgressController.subscribe((snap) => {
    stage.value = mapStageIdToLegacy(snap.stageId, snap.status);
    statusMessage.value = snap.stageLabel;
    errorMessage.value = snap.errorMessage;
    errorDetail.value = snap.errorDetail;
    isReady.value = snap.status === "ready";
    progress.value = snap.status === "error" ? null : snap.progress;
  });

  function clearWatchdog() {
    if (watchdogTimer !== null) {
      clearTimeout(watchdogTimer);
      watchdogTimer = null;
    }
  }

  function waitForStageCompletion(stageId: string): Promise<void> {
    const snapshot = appProgressController.getSnapshot();
    const stage = snapshot.stages.find((item) => item.id === stageId);
    if (stage?.status === "completed") return Promise.resolve();

    return new Promise<void>((resolve, reject) => {
      let unsubscribeStage: (() => void) | null = null;
      const finish = () => {
        unsubscribeStage?.();
        resolve();
      };
      unsubscribeStage = appProgressController.subscribe((snap) => {
        if (snap.status === "error") {
          unsubscribeStage?.();
          reject(new Error(snap.errorMessage || `Tahap ${stageId} gagal.`));
          return;
        }
        const target = snap.stages.find((item) => item.id === stageId);
        if (target?.status === "completed") finish();
      });
    });
  }

  async function runInitialization(isRetry = false): Promise<void> {
    if (disposed) return;

    if (inFlightPromise) {
      return inFlightPromise;
    }

    const token = ++activeRunToken;
    clearWatchdog();
    isRetrying.value = isRetry;
    isReady.value = false;

    if (isRetry) {
      appProgressController.reset(5);
      appProgressController.completeStage("html-startup", "Tampilan awal dimuat.");
      appProgressController.completeStage("js-boot", "Modul aplikasi siap.");
      appProgressController.completeStage("vue-mount", "Antarmuka Vue terpasang.");
    }

    watchdogTimer = setTimeout(() => {
      if (disposed || token !== activeRunToken || isReady.value) return;
      const snapshot = appProgressController.getSnapshot();
      const incomplete = snapshot.stages.find(
        (item) => item.critical !== false && item.status !== "completed",
      );
      const waitingFor = incomplete?.id ?? snapshot.stageId;
      const detail = `Stalled at stage "${waitingFor}" after initialization made no further progress.`;
      console.error("[UX-INIT-04] Initialization stalled:", detail);
      appProgressController.failStage(
        waitingFor,
        "Persiapan aplikasi berhenti sebelum selesai.",
        detail,
      );
    }, 60000);

    const task = (async () => {
      try {
        // Yield to browser paint so initial milestones are observable
        await new Promise<void>((resolve) => {
          if (typeof requestAnimationFrame === "function") {
            requestAnimationFrame(() => resolve());
          } else {
            resolve();
          }
        });

        // Stage: Game Data loaded & validated (tracked across parallel dataset checks)
        if (token !== activeRunToken || disposed) return;
        appProgressController.startStage("game-data", "Memuat data papan dan kartu...");

        const datasets = [
          { name: "board", ok: Array.isArray(board) && board.length > 0 },
          { name: "properties", ok: Array.isArray(properties) && properties.length > 0 },
          { name: "destinyCards", ok: Array.isArray(destinyCards) && destinyCards.length > 0 },
          { name: "disasterCards", ok: Array.isArray(disasterCards) && disasterCards.length > 0 },
        ];

        let completedDatasets = 0;
        await Promise.all(
          datasets.map(async (ds) => {
            if (!ds.ok) {
              throw new Error(`Dataset ${ds.name} tidak lengkap atau tidak valid.`);
            }
            completedDatasets += 1;
            appProgressController.reportProgress(
              "game-data",
              completedDatasets / datasets.length,
              `Memvalidasi dataset (${completedDatasets}/${datasets.length})...`,
            );
          }),
        );

        if (token !== activeRunToken || disposed) return;
        appProgressController.completeStage("game-data", "Data permainan tervalidasi.");

        // Stage: GameEngine initialized & validated
        if (token !== activeRunToken || disposed) return;
        appProgressController.startStage("game-engine", "Menyiapkan mesin permainan...");
        validateBoardAndEconomyCompatibility();
        appProgressController.completeStage("game-engine", "Mesin permainan siap.");

        // Stage: Board & critical dependencies prepared
        if (token !== activeRunToken || disposed) return;
        appProgressController.startStage("board-prep", "Menyiapkan konfigurasi papan...");
        const tileCount = board.length;
        if (tileCount < 40) {
          throw new Error(`Jumlah petak papan tidak sesuai (${tileCount}).`);
        }
        appProgressController.completeStage("board-prep", "Papan permainan siap.");

        if (token !== activeRunToken || disposed) return;
        appProgressController.startStage("critical-deps", "Memverifikasi dependensi inti...");
        appProgressController.completeStage("critical-deps", "Dependensi inti siap.");

        // Verify WebGL capability independently from asset loading.
        if (token !== activeRunToken || disposed) return;
        appProgressController.startStage("renderer-prep", "Memeriksa kemampuan renderer 3D...");
        if (typeof document !== "undefined") {
          const capabilityCanvas = document.createElement("canvas");
          const context =
            capabilityCanvas.getContext("webgl2") ??
            capabilityCanvas.getContext("webgl");
          if (!context) {
            throw new Error(
              "Browser atau perangkat ini tidak menyediakan konteks WebGL yang diperlukan untuk papan 3D.",
            );
          }
          const loseExtension = context.getExtension("WEBGL_lose_context");
          loseExtension?.loseContext();
          appProgressController.completeStage("renderer-prep", "Renderer 3D tersedia.");
        } else {
          throw new Error("Lingkungan startup tidak menyediakan DOM untuk menyiapkan antarmuka.");
        }

        if (token !== activeRunToken || disposed) return;
          await waitForStageCompletion("js-boot");
          await waitForStageCompletion("vue-mount");
        appProgressController.startStage("ready", "Menyelesaikan inisialisasi...");
        await nextTick();

        const appRoot = document.querySelector("#app");
        const mountedInterface = appRoot?.querySelector("main.app");
        if (!appRoot || appRoot.childElementCount === 0 || !mountedInterface) {
          throw new Error("Antarmuka Vue selesai dimuat tetapi elemen permainan tidak terpasang.");
        }

        appProgressController.completeStage("ready", "Permainan siap!");
        if (!appProgressController.markReady()) {
          const incomplete = appProgressController
            .getSnapshot()
            .stages.filter((item) => item.critical !== false && item.status !== "completed")
            .map((item) => item.id);
          throw new Error(
            `Validasi kesiapan akhir belum dapat diselesaikan. Tahap belum selesai: ${incomplete.join(", ") || "tidak diketahui"}.`,
          );
        }
      } catch (err) {
        if (token !== activeRunToken || disposed) return;
        const formatted = formatError(err);
        console.error("[UX-INIT-04] Critical initialization failed:", err);
        const currentStageId = appProgressController.getSnapshot().stageId || "critical-deps";
        appProgressController.failStage(
          currentStageId,
          formatted.message,
          formatted.detail,
        );
      } finally {
        clearWatchdog();
        isRetrying.value = false;
        inFlightPromise = null;
      }
    })();

    inFlightPromise = task;
    return task;
  }

  function retryInitialization(): Promise<void> {
    return runInitialization(true);
  }

  function failCriticalStage(stageId: string, message: string, detail?: string): void {
    clearWatchdog();
    appProgressController.failStage(stageId, message, detail);
  }

  function dispose() {
    disposed = true;
    activeRunToken += 1;
    clearWatchdog();
    inFlightPromise = null;
    unsubscribe();
  }

  onBeforeUnmount(() => {
    dispose();
  });

  return {
    stage,
    statusMessage,
    progress,
    errorMessage,
    errorDetail,
    isReady,
    isRetrying,
    runInitialization,
    retryInitialization,
    failCriticalStage,
    dispose,
  };
}
