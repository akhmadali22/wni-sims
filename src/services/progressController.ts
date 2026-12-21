export type ProgressStageStatus = "pending" | "running" | "completed" | "failed";

export interface ProgressStageDefinition {
  id: string;
  label: string;
  weight: number;
  critical?: boolean;
}

export interface ProgressStageState extends ProgressStageDefinition {
  status: ProgressStageStatus;
  fraction: number; // 0..1 within this stage
  message?: string;
  error?: string;
  startedAtMs?: number;
  completedAtMs?: number;
  durationMs?: number;
}

export type ResourceCategory =
  | "html-startup"
  | "js-boot"
  | "vue-mount"
  | "game-data"
  | "game-engine"
  | "board-prep"
  | "critical-deps"
  | "renderer-prep"
  | "dynamic-import"
  | "network-fetch"
  | "three-loader"
  | "ready";

export type ResourceLoadingStatus =
  | "registered"
  | "loading"
  | "completed"
  | "failed"
  | "cached";

export interface TrackedResourceEntry {
  id: string;
  name: string;
  category: ResourceCategory;
  critical: boolean;
  status: ResourceLoadingStatus;
  loadedBytes?: number;
  totalBytes?: number;
  fraction: number; // 0..1 when measurable, or 1 on completion
  error?: string;
  updatedAtMs: number;
}

export interface ResourceDiagnosticEvent {
  timestamp: string;
  resource: string;
  category: ResourceCategory;
  status: ResourceLoadingStatus;
  critical: boolean;
  progress: "available" | "unavailable";
  fraction?: number;
  loadedBytes?: number;
  totalBytes?: number;
  error?: string;
}

export interface ProgressControllerSnapshot {
  progress: number;
  stageId: string;
  stageLabel: string;
  status: "idle" | "loading" | "finalizing" | "ready" | "error";
  errorMessage: string | null;
  errorDetail: string | null;
  stages: ProgressStageState[];
  resources: TrackedResourceEntry[];
  updatedAtMs: number;
}

export type ProgressListener = (snapshot: ProgressControllerSnapshot) => void;

export const DEFAULT_INIT_STAGES: readonly ProgressStageDefinition[] = [
  { id: "html-startup", label: "Mempersiapkan tampilan awal...", weight: 5, critical: true },
  { id: "js-boot", label: "Menginisialisasi modul aplikasi...", weight: 10, critical: true },
  { id: "vue-mount", label: "Memasang antarmuka Vue...", weight: 10, critical: true },
  { id: "game-data", label: "Memuat dan memvalidasi data permainan...", weight: 20, critical: true },
  { id: "game-engine", label: "Menyiapkan mesin permainan...", weight: 20, critical: true },
  { id: "board-prep", label: "Menyiapkan papan dan aset...", weight: 15, critical: true },
  { id: "critical-deps", label: "Memverifikasi dependensi inti...", weight: 15, critical: true },
  { id: "renderer-prep", label: "Memeriksa kemampuan renderer 3D...", weight: 10, critical: true },
  { id: "ready", label: "Permainan siap!", weight: 5, critical: true },
];

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export class ProgressController {
  private readonly stages = new Map<string, ProgressStageState>();
  private readonly listeners = new Set<ProgressListener>();
  private readonly resources = new Map<string, TrackedResourceEntry>();
  private readonly diagnostics: ResourceDiagnosticEvent[] = [];

  private currentProgress = 0;
  private status: ProgressControllerSnapshot["status"] = "idle";
  private activeStageId = "html-startup";
  private errorMessage: string | null = null;
  private errorDetail: string | null = null;
  private updatedAtMs = Date.now();

  constructor(definitions: readonly ProgressStageDefinition[] = DEFAULT_INIT_STAGES) {
    this.registerStages(definitions);
  }

  registerStages(definitions: readonly ProgressStageDefinition[]): void {
    this.stages.clear();
    for (const def of definitions) {
      this.stages.set(def.id, {
        ...def,
        critical: def.critical ?? true,
        status: "pending",
        fraction: 0,
      });
    }
    if (definitions.length > 0) {
      this.activeStageId = definitions[0].id;
    }
    this.recalculate(false);
  }

  reset(initialProgress = 5): void {
    for (const stage of this.stages.values()) {
      stage.status = "pending";
      stage.fraction = 0;
      stage.message = undefined;
      stage.error = undefined;
      stage.startedAtMs = undefined;
      stage.completedAtMs = undefined;
      stage.durationMs = undefined;
    }
    this.errorMessage = null;
    this.errorDetail = null;
    this.status = "loading";
    this.currentProgress = clamp(Math.round(initialProgress), 0, 99);
    const first = this.stages.values().next().value;
    if (first) {
      first.status = "running";
      first.fraction = 1;
      this.activeStageId = first.id;
    }
    this.updatedAtMs = Date.now();
    this.emit();
  }

  startStage(stageId: string, message?: string): void {
    if (this.status === "error") return;
    const stage = this.stages.get(stageId);
    if (!stage) return;
    stage.status = "running";
    stage.startedAtMs ??= Date.now();
    stage.completedAtMs = undefined;
    stage.durationMs = undefined;
    if (message) stage.message = message;
    this.activeStageId = stageId;
    this.status = stageId === "ready" ? "finalizing" : "loading";
    this.recalculate(true);
  }

  reportProgress(stageId: string, fraction: number, message?: string): void {
    if (this.status === "error") return;
    const stage = this.stages.get(stageId);
    if (!stage) return;
    const nextFraction = clamp(fraction, 0, 1);
    stage.fraction = Math.max(stage.fraction, nextFraction);
    if (stage.status === "pending") {
      stage.status = "running";
    }
    if (message) stage.message = message;
    this.activeStageId = stageId;
    this.recalculate(true);
  }

  completeStage(stageId: string, message?: string): void {
    if (this.status === "error") return;
    const stage = this.stages.get(stageId);
    if (!stage) return;
    stage.status = "completed";
    stage.fraction = 1;
    const completedAtMs = Date.now();
    stage.completedAtMs = completedAtMs;
    if (stage.startedAtMs !== undefined) {
      stage.durationMs = completedAtMs - stage.startedAtMs;
    }
    if (message) stage.message = message;
    this.activeStageId = stageId;
    if (stageId === "ready") {
      this.status = "finalizing";
    }
    this.recalculate(true);
  }

  failStage(stageId: string, errorMessage: string, errorDetail?: string): void {
    const stage = this.stages.get(stageId);
    if (stage) {
      stage.status = "failed";
      stage.error = errorMessage;
      stage.completedAtMs = Date.now();
      if (stage.startedAtMs !== undefined) {
        stage.durationMs = stage.completedAtMs - stage.startedAtMs;
      }
    }
    this.activeStageId = stageId;
    this.status = "error";
    this.errorMessage = errorMessage;
    this.errorDetail = errorDetail ?? errorMessage;
    this.updatedAtMs = Date.now();
    this.emit();
  }

  areAllCriticalStagesCompleted(): boolean {
    for (const stage of this.stages.values()) {
      if (stage.critical !== false && stage.status !== "completed") {
        return false;
      }
    }
    return true;
  }

  markReady(): boolean {
    if (this.status === "error") return false;
    if (!this.areAllCriticalStagesCompleted()) {
      return false;
    }
    this.currentProgress = 100;
    this.status = "ready";
    this.activeStageId = "ready";
    this.updatedAtMs = Date.now();
    this.emit();
    return true;
  }

  private recalculate(shouldEmit: boolean): void {
    const allStages = [...this.stages.values()];
    const totalWeight = allStages.reduce((sum, s) => sum + Math.max(0, s.weight), 0);
    if (totalWeight <= 0) return;

    const weightedDone = allStages.reduce((sum, s) => {
      const w = Math.max(0, s.weight);
      if (s.status === "completed") return sum + w;
      if (s.status === "running") return sum + w * clamp(s.fraction, 0, 1);
      return sum;
    }, 0);

    const rawPct = Math.round((weightedDone / totalWeight) * 100);
    const allDone = this.areAllCriticalStagesCompleted();
    const cappedPct = allDone && this.status === "ready" ? 100 : Math.min(99, rawPct);

    // Monotonicity guard during active initialization
    if (cappedPct > this.currentProgress) {
      this.currentProgress = cappedPct;
    }
    this.updatedAtMs = Date.now();
    if (shouldEmit) {
      this.emit();
    }
  }

  getSnapshot(): ProgressControllerSnapshot {
    const stages = [...this.stages.values()].map((s) => ({ ...s }));
    const resources = [...this.resources.values()].map((r) => ({ ...r }));
    const active = this.stages.get(this.activeStageId);
    return {
      progress: this.currentProgress,
      stageId: this.activeStageId,
      stageLabel: active?.message || active?.label || "Mempersiapkan...",
      status: this.status,
      errorMessage: this.errorMessage,
      errorDetail: this.errorDetail,
      stages,
      resources,
      updatedAtMs: this.updatedAtMs,
    };
  }

  registerResource(params: {
    id: string;
    name: string;
    category: ResourceCategory;
    critical: boolean;
    totalBytes?: number;
  }): TrackedResourceEntry {
    const existing = this.resources.get(params.id);
    if (existing) {
      if (params.totalBytes !== undefined && params.totalBytes > 0) {
        existing.totalBytes = params.totalBytes;
      }
      return { ...existing };
    }
    const entry: TrackedResourceEntry = {
      id: params.id,
      name: params.name,
      category: params.category,
      critical: params.critical,
      status: "registered",
      totalBytes: params.totalBytes && params.totalBytes > 0 ? params.totalBytes : undefined,
      fraction: 0,
      updatedAtMs: Date.now(),
    };
    this.resources.set(params.id, entry);
    this.recordDiagnostic(entry, "unavailable");
    return { ...entry };
  }

  markResourceLoading(
    id: string,
    opts?: { loadedBytes?: number; totalBytes?: number; name?: string; category?: ResourceCategory; critical?: boolean },
  ): void {
    if (this.status === "error") return;
    const entry =
      this.resources.get(id) ??
      this.registerResource({
        id,
        name: opts?.name ?? id,
        category: opts?.category ?? "critical-deps",
        critical: opts?.critical ?? true,
        totalBytes: opts?.totalBytes,
      });

    const current = this.resources.get(id) ?? entry;
    current.status = "loading";
    if (opts?.totalBytes && opts.totalBytes > 0) {
      current.totalBytes = opts.totalBytes;
    }
    if (opts?.loadedBytes !== undefined && opts.loadedBytes >= 0) {
      current.loadedBytes = Math.max(current.loadedBytes ?? 0, opts.loadedBytes);
      if (current.totalBytes && current.totalBytes > 0) {
        current.fraction = Math.max(current.fraction, clamp(current.loadedBytes / current.totalBytes, 0, 0.99));
      }
    }
    current.updatedAtMs = Date.now();
    this.resources.set(id, current);
    this.recordDiagnostic(
      current,
      current.totalBytes && current.totalBytes > 0 ? "available" : "unavailable",
    );
    this.emit();
  }

  reportResourceTransfer(id: string, loadedBytes: number, totalBytes?: number): void {
    if (this.status === "error") return;
    const current = this.resources.get(id);
    if (!current) return;
    const resolvedTotal =
      totalBytes && totalBytes > 0 ? totalBytes : current.totalBytes;
    current.status = "loading";
    current.loadedBytes = Math.max(0, loadedBytes);
    if (resolvedTotal && resolvedTotal > 0) {
      current.totalBytes = resolvedTotal;
      current.fraction = Math.max(current.fraction, clamp(current.loadedBytes / resolvedTotal, 0, 1));
    }
    current.updatedAtMs = Date.now();
    this.recordDiagnostic(
      current,
      resolvedTotal && resolvedTotal > 0 ? "available" : "unavailable",
    );
    this.emit();
  }

  completeResource(id: string, opts?: { cached?: boolean; totalBytes?: number }): void {
    if (this.status === "error") return;
    const current = this.resources.get(id);
    if (!current) return;
    if (current.status === "failed") return;
    current.status = opts?.cached ? "cached" : "completed";
    if (opts?.totalBytes && opts.totalBytes > 0) {
      current.totalBytes = opts.totalBytes;
      current.loadedBytes = opts.totalBytes;
    }
    current.fraction = 1;
    current.updatedAtMs = Date.now();
    this.recordDiagnostic(
      current,
      current.totalBytes && current.totalBytes > 0 ? "available" : "unavailable",
    );
    this.emit();
  }

  failResource(id: string, error: string): void {
    const current = this.resources.get(id);
    if (!current) return;
    current.status = "failed";
    current.error = error;
    current.updatedAtMs = Date.now();
    this.recordDiagnostic(
      current,
      current.totalBytes && current.totalBytes > 0 ? "available" : "unavailable",
    );
    if (current.critical) {
      this.failStage(current.category, `Gagal memuat resource kritis: ${current.name}`, error);
    } else {
      this.emit();
    }
  }

  getDiagnostics(): ResourceDiagnosticEvent[] {
    return [...this.diagnostics];
  }

  private recordDiagnostic(entry: TrackedResourceEntry, progress: "available" | "unavailable"): void {
    const event: ResourceDiagnosticEvent = {
      timestamp: new Date().toISOString(),
      resource: entry.name,
      category: entry.category,
      status: entry.status,
      critical: entry.critical,
      progress,
      fraction: entry.fraction,
      loadedBytes: entry.loadedBytes,
      totalBytes: entry.totalBytes,
      error: entry.error,
    };
    this.diagnostics.push(event);
    if (this.diagnostics.length > 200) {
      this.diagnostics.shift();
    }
    if (typeof import.meta !== "undefined" && import.meta.env?.DEV) {
      console.debug(
        `[INIT-PROGRESS] resource=${event.resource} category=${event.category} status=${event.status} critical=${event.critical} progress=${event.progress}`,
      );
    }
  }

  subscribe(listener: ProgressListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snapshot = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}

export const appProgressController = new ProgressController();
