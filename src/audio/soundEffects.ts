import { ref } from "vue";

const SFX_MUTE_KEY = "wni_sims_sfx_muted";
const BGM_MUTE_KEY = "wni_sims_bgm_muted";
const SFX_VOL_KEY = "wni_sims_sfx_vol";
const BGM_VOL_KEY = "wni_sims_bgm_vol";

function readBool(key: string, fallback: boolean): boolean {
  if (typeof window === "undefined") return fallback;
  try {
    const val = window.localStorage.getItem(key);
    return val === null ? fallback : val === "1";
  } catch {
    return fallback;
  }
}

function readVolume(key: string, fallback: number): number {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    const parsed = Number.parseFloat(raw);
    return Number.isFinite(parsed) ? Math.min(1, Math.max(0, parsed)) : fallback;
  } catch {
    return fallback;
  }
}

function writeStorage(key: string, value: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Abaikan kegagalan storage
  }
}

export const isSfxMuted = ref<boolean>(readBool(SFX_MUTE_KEY, false));
export const isBgmMuted = ref<boolean>(readBool(BGM_MUTE_KEY, false));
export const sfxVolume = ref<number>(readVolume(SFX_VOL_KEY, 0.75));
export const bgmVolume = ref<number>(readVolume(BGM_VOL_KEY, 0.4));

let audioCtx: AudioContext | null = null;
let sfxGainNode: GainNode | null = null;
let bgmGainNode: GainNode | null = null;

function ensureAudioNodes(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) {
    audioCtx = new Ctor();
    sfxGainNode = audioCtx.createGain();
    bgmGainNode = audioCtx.createGain();
    sfxGainNode.connect(audioCtx.destination);
    bgmGainNode.connect(audioCtx.destination);
    syncGainValues();
  }
  if (audioCtx.state === "suspended") {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function syncGainValues(): void {
  if (!audioCtx) return;
  const now = audioCtx.currentTime;
  if (sfxGainNode) {
    sfxGainNode.gain.setTargetAtTime(
      isSfxMuted.value ? 0 : sfxVolume.value,
      now,
      0.02,
    );
  }
  if (bgmGainNode) {
    bgmGainNode.gain.setTargetAtTime(
      isBgmMuted.value ? 0 : bgmVolume.value,
      now,
      0.03,
    );
  }
}

export function setSfxVolume(vol: number): void {
  const clamped = Math.min(1, Math.max(0, vol));
  sfxVolume.value = clamped;
  if (clamped > 0 && isSfxMuted.value) {
    isSfxMuted.value = false;
    writeStorage(SFX_MUTE_KEY, "0");
  }
  writeStorage(SFX_VOL_KEY, String(clamped));
  syncGainValues();
}

export function setBgmVolume(vol: number): void {
  const clamped = Math.min(1, Math.max(0, vol));
  bgmVolume.value = clamped;
  if (clamped > 0 && isBgmMuted.value) {
    isBgmMuted.value = false;
    writeStorage(BGM_MUTE_KEY, "0");
    startBgmLoop();
  }
  writeStorage(BGM_VOL_KEY, String(clamped));
  syncGainValues();
}

export function toggleSfxMute(): boolean {
  isSfxMuted.value = !isSfxMuted.value;
  writeStorage(SFX_MUTE_KEY, isSfxMuted.value ? "1" : "0");
  syncGainValues();
  return isSfxMuted.value;
}

export function toggleBgmMute(): boolean {
  isBgmMuted.value = !isBgmMuted.value;
  writeStorage(BGM_MUTE_KEY, isBgmMuted.value ? "1" : "0");
  syncGainValues();
  if (isBgmMuted.value) {
    stopBgmLoop();
  } else {
    startBgmLoop();
  }
  return isBgmMuted.value;
}

function playSfxTone(
  freq: number,
  duration: number,
  type: OscillatorType = "sine",
  gainPeak = 0.12,
  delaySec = 0,
  endFreq?: number,
): void {
  if (isSfxMuted.value || sfxVolume.value <= 0) return;
  const ctx = ensureAudioNodes();
  if (!ctx || !sfxGainNode) return;

  const now = ctx.currentTime + delaySec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
  }

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(sfxGainNode);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playDiceRollSound(): void {
  const offsets = [0, 0.055, 0.115, 0.18, 0.25];
  offsets.forEach((delay, idx) => {
    playSfxTone(260 + idx * 48, 0.045, "triangle", 0.09, delay, 150);
  });
}

export function playPawnHopSound(isFinal = false): void {
  if (isFinal) {
    playSfxTone(390, 0.11, "triangle", 0.11, 0, 520);
  } else {
    playSfxTone(520, 0.065, "sine", 0.075, 0, 640);
  }
}

export function playCardFlipSound(): void {
  playSfxTone(320, 0.09, "sine", 0.085, 0, 680);
  playSfxTone(760, 0.08, "triangle", 0.065, 0.07, 540);
}

export function playBuySuccessSound(): void {
  playSfxTone(523.25, 0.12, "triangle", 0.1, 0);
  playSfxTone(659.25, 0.12, "triangle", 0.1, 0.08);
  playSfxTone(783.99, 0.18, "triangle", 0.11, 0.16);
}

export function playGainMoneySound(): void {
  playSfxTone(660, 0.1, "sine", 0.09, 0);
  playSfxTone(880, 0.16, "sine", 0.1, 0.075);
}

export function playLossMoneySound(): void {
  playSfxTone(330, 0.14, "sawtooth", 0.06, 0, 220);
  playSfxTone(220, 0.2, "triangle", 0.075, 0.1, 145);
}

export function playDisasterOutcomeSound(variant: string): void {
  if (variant === "disaster-light") {
    playSfxTone(440, 0.14, "triangle", 0.085, 0, 350);
  } else if (variant === "disaster-medium") {
    playSfxTone(340, 0.18, "sawtooth", 0.07, 0, 190);
    playSfxTone(210, 0.22, "triangle", 0.085, 0.12, 130);
  } else {
    playSfxTone(280, 0.22, "sawtooth", 0.09, 0, 110);
    playSfxTone(150, 0.3, "square", 0.065, 0.12, 75);
  }
}

export function playTollTeleportSound(): void {
  playSfxTone(320, 0.16, "sine", 0.085, 0, 880);
  playSfxTone(640, 0.14, "triangle", 0.075, 0.1, 1040);
}

// --- Gapless AudioBuffer Backsound (BGM) ---
const BGM_URL = "/audio/bgm-okegas.mp3";
let bgmBuffer: AudioBuffer | null = null;
let bgmLoopBounds: { start: number; end: number } | null = null;
let bgmSource: AudioBufferSourceNode | null = null;
let bgmLoading: Promise<void> | null = null;
let bgmShouldPlay = false;

function computeGaplessBounds(buffer: AudioBuffer): { start: number; end: number } {
  const ch0 = buffer.getChannelData(0);
  const ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : ch0;
  const threshold = 0.002;
  let startSample = 0;
  while (
    startSample < ch0.length - 1 &&
    Math.abs(ch0[startSample]) < threshold &&
    Math.abs(ch1[startSample]) < threshold
  ) {
    startSample += 1;
  }
  let endSample = ch0.length - 1;
  while (
    endSample > startSample + buffer.sampleRate &&
    Math.abs(ch0[endSample]) < threshold &&
    Math.abs(ch1[endSample]) < threshold
  ) {
    endSample -= 1;
  }
  return {
    start: startSample / buffer.sampleRate,
    end: endSample / buffer.sampleRate,
  };
}

async function loadBgmBuffer(ctx: AudioContext): Promise<void> {
  if (bgmBuffer) return;
  if (bgmLoading) return bgmLoading;
  bgmLoading = (async () => {
    try {
      const res = await fetch(BGM_URL);
      if (!res.ok) return;
      const arr = await res.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arr);
      bgmBuffer = decoded;
      bgmLoopBounds = computeGaplessBounds(decoded);
    } catch {
      // Abaikan jika gagal memuat audio di lingkungan non-browser
    } finally {
      bgmLoading = null;
    }
  })();
  return bgmLoading;
}

function attachVisibilityHandler(): void {
  if (typeof document === "undefined") return;
  if ((attachVisibilityHandler as { attached?: boolean }).attached) return;
  (attachVisibilityHandler as { attached?: boolean }).attached = true;
  document.addEventListener("visibilitychange", () => {
    if (!audioCtx) return;
    if (document.hidden) {
      void audioCtx.suspend().catch(() => {});
    } else if (bgmShouldPlay && !isBgmMuted.value && bgmVolume.value > 0) {
      void audioCtx.resume().catch(() => {});
    }
  });
}

export function startBgmLoop(): void {
  if (typeof window === "undefined" || isBgmMuted.value || bgmVolume.value <= 0) {
    return;
  }
  bgmShouldPlay = true;
  attachVisibilityHandler();
  const ctx = ensureAudioNodes();
  if (!ctx || !bgmGainNode) return;

  if (bgmSource) return;

  void loadBgmBuffer(ctx).then(() => {
    if (!bgmShouldPlay || isBgmMuted.value || bgmVolume.value <= 0) return;
    if (!bgmBuffer || !audioCtx || !bgmGainNode || bgmSource) return;

    const src = audioCtx.createBufferSource();
    src.buffer = bgmBuffer;
    src.loop = true;
    if (bgmLoopBounds) {
      src.loopStart = bgmLoopBounds.start;
      src.loopEnd = bgmLoopBounds.end;
    }
    src.connect(bgmGainNode);
    const now = audioCtx.currentTime;
    bgmGainNode.gain.setValueAtTime(0.0001, now);
    bgmGainNode.gain.linearRampToValueAtTime(bgmVolume.value, now + 0.35);
    src.start(0, bgmLoopBounds?.start ?? 0);
    bgmSource = src;
    src.onended = () => {
      if (bgmSource === src) {
        bgmSource = null;
      }
    };
  });
}

export function stopBgmLoop(): void {
  bgmShouldPlay = false;
  if (bgmSource) {
    try {
      bgmSource.stop();
      bgmSource.disconnect();
    } catch {
      // Abaikan jika sudah berhenti
    }
    bgmSource = null;
  }
}
