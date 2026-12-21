import { describe, expect, it } from "vitest";
import { ProgressController } from "../progressController";

describe("ProgressController", () => {
  it("advances monotonically across weighted stages and caps at 99% until all critical stages complete", () => {
    const ctrl = new ProgressController();
    ctrl.reset(5);
    expect(ctrl.getSnapshot().progress).toBe(5);

    ctrl.completeStage("html-startup");
    ctrl.completeStage("js-boot");
    ctrl.completeStage("vue-mount");
    expect(ctrl.getSnapshot().progress).toBe(23);

    ctrl.startStage("game-data");
    ctrl.reportProgress("game-data", 0.5);
    expect(ctrl.getSnapshot().progress).toBeGreaterThan(25);
    expect(ctrl.getSnapshot().progress).toBeLessThan(100);

    ctrl.completeStage("game-data");
    ctrl.completeStage("game-engine");
    ctrl.completeStage("board-prep");
    ctrl.completeStage("critical-deps");
    ctrl.completeStage("renderer-prep");
    // Before 'ready' stage is completed, markReady() must reject premature 100%
    expect(ctrl.markReady()).toBe(false);
    expect(ctrl.getSnapshot().progress).toBeLessThan(100);

    ctrl.completeStage("ready");
    expect(ctrl.getSnapshot().status).toBe("finalizing");
    expect(ctrl.getSnapshot().progress).toBeLessThan(100);
    expect(ctrl.markReady()).toBe(true);
    expect(ctrl.getSnapshot().progress).toBe(100);
    expect(ctrl.getSnapshot().status).toBe("ready");
  });

  it("stops advancement and does not report 100% when a critical stage fails", () => {
    const ctrl = new ProgressController();
    ctrl.reset(5);
    ctrl.completeStage("html-startup");
    const beforeFail = ctrl.getSnapshot().progress;

    ctrl.failStage("game-data", "Dataset corrupt");
    const snap = ctrl.getSnapshot();
    expect(snap.status).toBe("error");
    expect(snap.errorMessage).toBe("Dataset corrupt");
    expect(snap.progress).toBe(beforeFail);
    expect(ctrl.markReady()).toBe(false);
  });
});
