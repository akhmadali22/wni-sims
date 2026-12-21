<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from "vue";
import type { InitStage } from "../composables/useAppInit";

const props = defineProps<{
  visible: boolean;
  stage: InitStage;
  statusMessage: string;
  progress: number | null;
  errorMessage: string | null;
  errorDetail: string | null;
  canRetry: boolean;
  isRetrying: boolean;
  versionLabel?: string;
}>();

const emit = defineEmits<{
  retry: [];
}>();

const showDetails = ref(false);
let focusTimer: ReturnType<typeof setTimeout> | null = null;

const isIndeterminate = computed(
  () => !props.errorMessage && props.progress === null,
);

const clampedProgress = computed(() => {
  if (props.progress === null || Number.isNaN(props.progress)) return 0;
  return Math.max(0, Math.min(100, Math.round(props.progress)));
});

const stageBadgeText = computed(() => {
  switch (props.stage) {
    case "startup":
      return "Startup";
    case "loading-data":
      return "Data";
    case "initializing-engine":
      return "Engine";
    case "finalizing":
      return "Finalisasi";
    case "ready":
      return "Siap";
    case "error":
      return "Gagal";
    default:
      return "Init";
  }
});

function handleRetryClick() {
  if (!props.canRetry || props.isRetrying) return;
  emit("retry");
}

function scheduleFocusCleanup() {
  if (focusTimer !== null) {
    clearTimeout(focusTimer);
    focusTimer = null;
  }
}

onBeforeUnmount(() => {
  scheduleFocusCleanup();
});
</script>

<template>
  <Transition name="init-fade">
    <div
      v-if="visible"
      class="init-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="init-title"
      :aria-busy="!errorMessage"
    >
      <div class="init-card" :class="{ 'init-card--error': Boolean(errorMessage) }">
        <div class="init-brand">
          <div class="init-logo" aria-hidden="true">
            <span class="init-logo__ring" />
            <span class="init-logo__core">WNI</span>
          </div>
          <div class="init-brand__text">
            <span class="init-kicker">Simulasi Kehidupan</span>
            <h1 id="init-title">WNI Simulator</h1>
          </div>
          <span class="init-stage-chip">{{ stageBadgeText }}</span>
        </div>

        <template v-if="!errorMessage">
          <p class="init-status" aria-live="polite">
            {{ statusMessage }}
          </p>

          <div
            class="init-progress"
            :class="{ 'init-progress--indeterminate': isIndeterminate }"
            role="progressbar"
            :aria-valuemin="0"
            :aria-valuemax="100"
            :aria-valuenow="isIndeterminate ? undefined : clampedProgress"
            aria-label="Progres inisialisasi aplikasi"
          >
            <div
              class="init-progress__bar"
              :style="isIndeterminate ? undefined : { width: `${clampedProgress}%` }"
            />
          </div>

          <div class="init-meta">
            <span class="init-hint">
              {{
                isIndeterminate
                  ? "Menyiapkan dependensi inti…"
                  : `${clampedProgress}% selesai`
              }}
            </span>
            <span v-if="versionLabel" class="init-version">{{ versionLabel }}</span>
          </div>
        </template>

        <template v-else>
          <div class="init-error" role="alert">
            <div class="init-error__title">Gagal menyelesaikan persiapan aplikasi</div>
            <p class="init-error__message">{{ errorMessage }}</p>

            <div class="init-error__actions">
              <button
                v-if="canRetry"
                type="button"
                class="init-retry-btn"
                :disabled="isRetrying"
                @click="handleRetryClick"
              >
                {{ isRetrying ? "Mencoba ulang…" : "Coba Lagi" }}
              </button>
              <button
                v-if="errorDetail"
                type="button"
                class="init-detail-btn"
                @click="showDetails = !showDetails"
              >
                {{ showDetails ? "Sembunyikan Detail" : "Detail Teknis" }}
              </button>
            </div>

            <pre v-if="showDetails && errorDetail" class="init-error__detail">{{ errorDetail }}</pre>
          </div>
        </template>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.init-overlay {
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: grid;
  place-items: center;
  padding: 20px;
  background:
    radial-gradient(circle at 20% 15%, rgb(246 200 81 / 14%), transparent 34%),
    radial-gradient(circle at 82% 85%, rgb(25 122 86 / 18%), transparent 42%),
    linear-gradient(150deg, #f3f8f4 0%, #e4efe8 55%, #d6e6dc 100%);
  color: var(--color-text, #1e3028);
}

.init-card {
  width: min(440px, 100%);
  padding: 28px 26px 24px;
  border: 1px solid var(--color-border-strong, #b9cec0);
  border-radius: 24px;
  background: rgb(255 255 255 / 94%);
  box-shadow: 0 22px 54px rgb(8 60 45 / 16%);
  display: grid;
  gap: 16px;
}

.init-card--error {
  border-color: rgb(217 88 79 / 55%);
}

.init-brand {
  display: flex;
  align-items: center;
  gap: 14px;
}

.init-logo {
  position: relative;
  width: 52px;
  height: 52px;
  flex: 0 0 auto;
  display: grid;
  place-items: center;
  border-radius: 16px;
  background: linear-gradient(145deg, var(--color-green-deep, #083c2d), var(--color-green, #197a56));
  color: #ffffff;
  font-weight: 900;
  font-size: 15px;
  letter-spacing: 0.04em;
  box-shadow: 0 10px 22px rgb(8 60 45 / 22%);
}

.init-logo__ring {
  position: absolute;
  inset: -4px;
  border-radius: 19px;
  border: 2px solid transparent;
  border-top-color: var(--color-yellow, #f6c851);
  border-right-color: rgb(25 122 86 / 45%);
  animation: init-spin 1.15s linear infinite;
}

.init-card--error .init-logo__ring {
  animation: none;
  border-color: rgb(217 88 79 / 55%);
}

.init-brand__text {
  flex: 1;
  min-width: 0;
}

.init-kicker {
  display: block;
  font-size: 10px;
  font-weight: 900;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--color-green, #197a56);
}

.init-brand h1 {
  margin: 2px 0 0;
  font-size: 22px;
  line-height: 1.15;
  letter-spacing: -0.025em;
  color: var(--color-green-deep, #083c2d);
}

.init-stage-chip {
  padding: 4px 10px;
  border-radius: 999px;
  background: #e9f5ef;
  color: var(--color-green-dark, #0d4f3a);
  font-size: 11px;
  font-weight: 800;
  white-space: nowrap;
}

.init-card--error .init-stage-chip {
  background: #fdeceb;
  color: #a62b22;
}

.init-status {
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  color: #243b30;
}

.init-progress {
  position: relative;
  height: 9px;
  width: 100%;
  overflow: hidden;
  border-radius: 999px;
  background: #e2ede6;
}

.init-progress__bar {
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, var(--color-green, #197a56), #269c70);
  transition: width 260ms ease-out;
}

.init-progress--indeterminate .init-progress__bar {
  width: 42%;
  animation: init-indeterminate 1.35s ease-in-out infinite;
}

.init-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: 12px;
  color: var(--color-text-soft, #66776f);
}

.init-version {
  font-variant-numeric: tabular-nums;
  opacity: 0.85;
}

.init-error {
  display: grid;
  gap: 10px;
}

.init-error__title {
  font-size: 15px;
  font-weight: 800;
  color: #9f271e;
}

.init-error__message {
  margin: 0;
  font-size: 13px;
  line-height: 1.5;
  color: #394840;
}

.init-error__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 2px;
}

.init-retry-btn {
  padding: 10px 16px;
  border-radius: 12px;
  background: linear-gradient(145deg, var(--color-green, #197a56), #126545);
  color: #ffffff;
  font-size: 13px;
  font-weight: 800;
}

.init-detail-btn {
  padding: 10px 14px;
  border-radius: 12px;
  border: 1px solid var(--color-border-strong, #b9cec0);
  background: var(--color-surface-soft, #f2f7f3);
  color: var(--color-text, #1e3028);
  box-shadow: none;
  font-size: 12.5px;
  font-weight: 700;
}

.init-error__detail {
  margin: 0;
  padding: 10px 12px;
  border-radius: 12px;
  background: #f5f7f6;
  border: 1px solid #d7e2db;
  font-size: 11px;
  line-height: 1.45;
  color: #37473f;
  white-space: pre-wrap;
  word-break: break-word;
  max-height: 140px;
  overflow: auto;
}

.init-fade-leave-active {
  transition: opacity 240ms ease-out;
}

.init-fade-leave-to {
  opacity: 0;
}

@keyframes init-spin {
  to {
    transform: rotate(360deg);
  }
}

@keyframes init-indeterminate {
  0% {
    transform: translateX(-110%);
  }
  50% {
    transform: translateX(135%);
  }
  100% {
    transform: translateX(260%);
  }
}

@media (prefers-reduced-motion: reduce) {
  .init-logo__ring,
  .init-progress--indeterminate .init-progress__bar {
    animation: none;
  }

  .init-progress__bar,
  .init-fade-leave-active {
    transition: none;
  }
}

@media (max-width: 520px) {
  .init-card {
    padding: 22px 18px 20px;
    border-radius: 20px;
  }

  .init-brand h1 {
    font-size: 19px;
  }
}
</style>
