import { describe, expect, it } from "vitest";
import { ProgressController } from "../progressController";

describe("ProgressController resource tracking (UX-INIT-05)", () => {
  it("tracks critical vs optional resources and prevents false completion on critical failure", () => {
    const ctrl = new ProgressController();
    ctrl.reset(5);
    ctrl.completeStage("html-startup");
    ctrl.completeStage("js-boot");
    ctrl.completeStage("vue-mount");
    ctrl.completeStage("game-data");
    ctrl.completeStage("game-engine");
    ctrl.completeStage("board-prep");

    ctrl.registerResource({
      id: "optional:lobby",
      name: "MultiplayerLobby.vue",
      category: "dynamic-import",
      critical: false,
    });
    ctrl.failResource("optional:lobby", "Chunk optional gagal");
    expect(ctrl.getSnapshot().status).toBe("loading");

    ctrl.registerResource({
      id: "critical:board",
      name: "board-data",
      category: "critical-deps",
      critical: true,
    });
    ctrl.failResource("critical:board", "Dataset kritis gagal");
    expect(ctrl.getSnapshot().status).toBe("error");
    expect(ctrl.getSnapshot().progress).toBeLessThan(100);
    expect(ctrl.markReady()).toBe(false);
  });

  it("deduplicates repeated resource registrations and records diagnostics", () => {
    const ctrl = new ProgressController();
    ctrl.registerResource({
      id: "fetch:manifest",
      name: "manifest.json",
      category: "network-fetch",
      critical: false,
      totalBytes: 1000,
    });
    ctrl.registerResource({
      id: "fetch:manifest",
      name: "manifest.json",
      category: "network-fetch",
      critical: false,
      totalBytes: 2000,
    });
    ctrl.reportResourceTransfer("fetch:manifest", 500, 2000);
    ctrl.completeResource("fetch:manifest", { cached: true });

    const snap = ctrl.getSnapshot();
    expect(snap.resources).toHaveLength(1);
    expect(snap.resources[0].status).toBe("cached");
    expect(ctrl.getDiagnostics().length).toBeGreaterThanOrEqual(2);
  });
});
