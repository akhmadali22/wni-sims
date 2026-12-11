import * as THREE from "three";
import {
  CAMERA_PRESETS,
  createIslandFocusPose,
  DEFAULT_CAMERA_POSE,
  type CameraPose,
  type CameraPresetKey,
} from "./boardConfig";

export interface CameraStateSnapshot {
  viewLabel: string;
  isAutoRotate: boolean;
  hasSavedView: boolean;
}

export type CameraStateListener = (snapshot: CameraStateSnapshot) => void;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export class BoardCameraController {
  readonly camera: THREE.PerspectiveCamera;

  private current: CameraPose = { ...DEFAULT_CAMERA_POSE };
  private goal: CameraPose = { ...DEFAULT_CAMERA_POSE };
  private savedPose: CameraPose | null = null;
  private autoRotate = false;
  private viewLabel = CAMERA_PRESETS.iso.label;

  private readonly domElement: HTMLElement;
  private readonly pointers = new Map<number, PointerEvent>();
  private lastPinchDistance = 0;
  private onStateChange?: CameraStateListener;
  private onPointerHover?: (event: PointerEvent) => void;
  private onPointerPressStart?: () => void;

  constructor(
    domElement: HTMLElement,
    options: {
      onStateChange?: CameraStateListener;
      onPointerHover?: (event: PointerEvent) => void;
      onPointerPressStart?: () => void;
    } = {},
  ) {
    this.domElement = domElement;
    this.onStateChange = options.onStateChange;
    this.onPointerHover = options.onPointerHover;
    this.onPointerPressStart = options.onPointerPressStart;

    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 300);
    this.syncCameraTransform();
    this.bindEvents();
  }

  getSnapshot(): CameraStateSnapshot {
    return {
      viewLabel: this.viewLabel,
      isAutoRotate: this.autoRotate,
      hasSavedView: this.savedPose !== null,
    };
  }

  private emitState(): void {
    this.onStateChange?.(this.getSnapshot());
  }

  setAspect(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  transitionTo(pose: CameraPose, label: string): void {
    const twoPi = Math.PI * 2;
    const deltaTheta =
      ((((pose.th - this.current.th + Math.PI) % twoPi) + twoPi) % twoPi) -
      Math.PI;

    this.goal = {
      th: this.current.th + deltaTheta,
      ph: clamp(pose.ph, 0.001, 1.55),
      r: clamp(pose.r, 6, 60),
      x: clamp(pose.x, -14, 14),
      z: clamp(pose.z, -14, 14),
    };

    this.viewLabel = label;
    this.autoRotate = false;
    this.emitState();
  }

  applyPreset(key: CameraPresetKey): void {
    const preset = CAMERA_PRESETS[key];
    this.transitionTo(preset, preset.label);
  }

  focusIsland(side: number): void {
    const { pose, label } = createIslandFocusPose(side);
    this.transitionTo(pose, label);
  }

  toggleAutoRotate(): void {
    this.autoRotate = !this.autoRotate;
    this.viewLabel = this.autoRotate ? "Putar otomatis" : "Bebas";
    this.emitState();
  }

  saveView(): void {
    this.savedPose = { ...this.goal };
    this.viewLabel = "View kustom tersimpan";
    this.emitState();
  }

  loadView(): boolean {
    if (!this.savedPose) {
      this.viewLabel = "Belum ada view tersimpan";
      this.emitState();
      return false;
    }
    this.transitionTo(this.savedPose, "View kustom");
    return true;
  }

  resetView(): void {
    this.transitionTo(DEFAULT_CAMERA_POSE, CAMERA_PRESETS.iso.label);
  }

  zoomBy(factor: number): void {
    this.goal.r = clamp(this.goal.r * factor, 6, 60);
    if (this.viewLabel !== "Bebas") {
      this.viewLabel = "Bebas";
      this.emitState();
    }
  }

  private panByPixels(dx: number, dy: number): void {
    const scale = this.goal.r * 0.0016;
    const rightX = Math.sin(this.goal.th);
    const rightZ = -Math.cos(this.goal.th);
    const forwardX = -Math.cos(this.goal.th);
    const forwardZ = -Math.sin(this.goal.th);

    this.goal.x = clamp(
      this.goal.x - rightX * dx * scale + forwardX * dy * scale,
      -14,
      14,
    );
    this.goal.z = clamp(
      this.goal.z - rightZ * dx * scale + forwardZ * dy * scale,
      -14,
      14,
    );
  }

  private getPinchDistance(): number {
    const active = [...this.pointers.values()];
    if (active.length < 2) return 0;
    return Math.hypot(
      active[0].clientX - active[1].clientX,
      active[0].clientY - active[1].clientY,
    );
  }

  private handleContextMenu = (event: MouseEvent): void => {
    event.preventDefault();
  };

  private handlePointerDown = (event: PointerEvent): void => {
    this.domElement.setPointerCapture(event.pointerId);
    this.pointers.set(event.pointerId, event);
    if (this.pointers.size === 2) {
      this.lastPinchDistance = this.getPinchDistance();
    }
    this.domElement.style.cursor = "grabbing";
    this.onPointerPressStart?.();
  };

  private handlePointerUpOrCancel = (event: PointerEvent): void => {
    this.pointers.delete(event.pointerId);
    if (this.domElement.hasPointerCapture(event.pointerId)) {
      this.domElement.releasePointerCapture(event.pointerId);
    }
    if (this.pointers.size === 0) {
      this.domElement.style.cursor = "grab";
    }
  };

  private handlePointerMove = (event: PointerEvent): void => {
    const prev = this.pointers.get(event.pointerId);
    if (!prev) {
      this.onPointerHover?.(event);
      return;
    }

    const dx = event.clientX - prev.clientX;
    const dy = event.clientY - prev.clientY;
    this.pointers.set(event.pointerId, event);

    if (this.pointers.size === 1) {
      if (event.shiftKey || (event.buttons & 2) !== 0) {
        this.panByPixels(dx, dy);
      } else {
        this.goal.th += dx * 0.006;
        this.goal.ph = clamp(this.goal.ph - dy * 0.006, 0.001, 1.55);
      }
    } else if (this.pointers.size >= 2) {
      const distance = this.getPinchDistance();
      if (distance > 0 && this.lastPinchDistance > 0) {
        this.goal.r = clamp(
          (this.goal.r * this.lastPinchDistance) / distance,
          6,
          60,
        );
      }
      this.lastPinchDistance = distance;
      this.panByPixels(dx / 2, dy / 2);
    }

    if (this.autoRotate || this.viewLabel !== "Bebas") {
      this.autoRotate = false;
      this.viewLabel = "Bebas";
      this.emitState();
    }
  };

  private handleWheel = (event: WheelEvent): void => {
    event.preventDefault();
    this.goal.r = clamp(this.goal.r * (1 + event.deltaY * 0.001), 6, 60);
    if (this.autoRotate || this.viewLabel !== "Bebas") {
      this.autoRotate = false;
      this.viewLabel = "Bebas";
      this.emitState();
    }
  };

  private bindEvents(): void {
    this.domElement.addEventListener("contextmenu", this.handleContextMenu);
    this.domElement.addEventListener("pointerdown", this.handlePointerDown);
    this.domElement.addEventListener(
      "pointerup",
      this.handlePointerUpOrCancel,
    );
    this.domElement.addEventListener(
      "pointercancel",
      this.handlePointerUpOrCancel,
    );
    this.domElement.addEventListener("pointermove", this.handlePointerMove);
    this.domElement.addEventListener("wheel", this.handleWheel, {
      passive: false,
    });
  }

  private syncCameraTransform(): void {
    const sinPhi = Math.sin(this.current.ph);
    this.camera.position.set(
      this.current.x + this.current.r * sinPhi * Math.cos(this.current.th),
      this.current.r * Math.cos(this.current.ph),
      this.current.z + this.current.r * sinPhi * Math.sin(this.current.th),
    );
    this.camera.lookAt(this.current.x, 0, this.current.z);
  }

  update(deltaSeconds: number): boolean {
    const frameScale = Math.min(deltaSeconds * 60, 3);
    if (this.autoRotate) {
      this.goal.th += 0.004 * frameScale;
    }

    const damping = 1 - Math.pow(1 - 0.12, frameScale);
    this.current.th += (this.goal.th - this.current.th) * damping;
    this.current.ph += (this.goal.ph - this.current.ph) * damping;
    this.current.r += (this.goal.r - this.current.r) * damping;
    this.current.x += (this.goal.x - this.current.x) * damping;
    this.current.z += (this.goal.z - this.current.z) * damping;

    const deltaSum =
      Math.abs(this.goal.th - this.current.th) +
      Math.abs(this.goal.ph - this.current.ph) +
      Math.abs(this.goal.r - this.current.r) +
      Math.abs(this.goal.x - this.current.x) +
      Math.abs(this.goal.z - this.current.z);

    if (deltaSum <= 1e-4) {
      this.current.th = this.goal.th;
      this.current.ph = this.goal.ph;
      this.current.r = this.goal.r;
      this.current.x = this.goal.x;
      this.current.z = this.goal.z;
    }

    this.syncCameraTransform();
    return this.autoRotate || deltaSum > 1e-4;
  }

  dispose(): void {
    this.pointers.clear();
    this.domElement.removeEventListener("contextmenu", this.handleContextMenu);
    this.domElement.removeEventListener("pointerdown", this.handlePointerDown);
    this.domElement.removeEventListener(
      "pointerup",
      this.handlePointerUpOrCancel,
    );
    this.domElement.removeEventListener(
      "pointercancel",
      this.handlePointerUpOrCancel,
    );
    this.domElement.removeEventListener("pointermove", this.handlePointerMove);
    this.domElement.removeEventListener("wheel", this.handleWheel);
  }
}
