<script setup lang="ts">
import { computed, ref, watch } from "vue";
import {
  playCardFlipSound,
  playDiceRollSound,
  playDisasterOutcomeSound,
} from "../audio/soundEffects";
import type { DrawnCardSnapshot, DrawnCardVariant, GameState } from "../types/game";

const props = defineProps<{
  gameState: GameState;
  canActNow: boolean;
  presentationBusy: boolean;
}>();

const emit = defineEmits<{
  drawCard: [];
  rollDisasterDie: [];
  rollDestinyDie: [];
}>();

const revealedCard = ref<DrawnCardSnapshot | null>(null);
const isFlipping = ref(false);
const isRollingFateDie = ref(false);
const fateDiePreview = ref<number>(1);
const lastSeenCardId = ref<string | null>(props.gameState.lastDrawnCard?.id ?? null);
let flipTimer: ReturnType<typeof setTimeout> | undefined;
let fateRollInterval: ReturnType<typeof setInterval> | undefined;
let fateRollTimeout: ReturnType<typeof setTimeout> | undefined;

const PIP_LAYOUTS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

function hasFatePip(face: number, cellIndex: number): boolean {
  return PIP_LAYOUTS[face]?.includes(cellIndex) ?? false;
}

watch(
  () => [props.gameState.lastDrawnCard?.id, props.presentationBusy] as const,
  ([cardId, busy]) => {
    const card = props.gameState.lastDrawnCard;
    if (!card || !cardId || busy) return;
    if (cardId === lastSeenCardId.value) return;

    const isUpdateOnSameCard =
      revealedCard.value &&
      !card.awaitingDieRoll &&
      revealedCard.value.cardId === card.cardId &&
      revealedCard.value.awaitingDieRoll;

    lastSeenCardId.value = cardId;
    revealedCard.value = card;

    if (isUpdateOnSameCard) {
      if (card.deck === "disaster") {
        playDisasterOutcomeSound(card.variant);
      }
      return;
    }

    playCardFlipSound();
    isFlipping.value = true;
    clearTimeout(flipTimer);
    flipTimer = setTimeout(() => {
      isFlipping.value = false;
    }, 520);
  },
);

const pendingDeck = computed<"destiny" | "disaster" | null>(() => {
  if (props.presentationBusy) return null;
  const pd = props.gameState.pendingDecision;
  if (pd?.kind !== "draw_card") return null;
  return pd.cardDeck ?? "destiny";
});

const isAwaitingFateDie = computed(
  () =>
    !props.presentationBusy &&
    (props.gameState.pendingDecision?.kind === "roll_disaster_die" ||
      props.gameState.pendingDecision?.kind === "roll_destiny_die"),
);

const destinyCount = computed(() => props.gameState.decks.destiny.drawPile.length);
const disasterCount = computed(() => props.gameState.decks.disaster.drawPile.length);

function getCornerSymbol(variant: DrawnCardVariant): string {
  switch (variant) {
    case "good":
      return "✦";
    case "bad":
      return "▼";
    case "conditional":
      return "⚖";
    case "probability":
      return "⚄";
    case "item":
      return "🛡";
    case "instant":
      return "⚡";
    default:
      return "⚠";
  }
}

function getArtCategory(variant: DrawnCardVariant): string {
  if (variant.startsWith("disaster")) return "disaster";
  return variant;
}

function handleDeckClick(deck: "destiny" | "disaster") {
  if (pendingDeck.value !== deck || !props.canActNow) return;
  emit("drawCard");
}

function handleRollFateDie() {
  if (!props.canActNow || isRollingFateDie.value) return;
  const kind = props.gameState.pendingDecision?.kind;
  const emitRoll = () => {
    if (kind === "roll_destiny_die") {
      emit("rollDestinyDie");
    } else {
      emit("rollDisasterDie");
    }
  };

  playDiceRollSound();

  const reducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (reducedMotion) {
    emitRoll();
    return;
  }

  isRollingFateDie.value = true;
  clearInterval(fateRollInterval);
  clearTimeout(fateRollTimeout);
  fateRollInterval = setInterval(() => {
    fateDiePreview.value = Math.floor(Math.random() * 6) + 1;
  }, 75);
  fateRollTimeout = setTimeout(() => {
    clearInterval(fateRollInterval);
    isRollingFateDie.value = false;
    emitRoll();
  }, 480);
}

function closeReveal() {
  if (revealedCard.value?.awaitingDieRoll && isAwaitingFateDie.value) return;
  revealedCard.value = null;
}
</script>

<template>
  <!-- 2 Tumpukan Kartu Solitaire di Papan (Kiri Bawah) -->
  <div class="board-card-decks" aria-label="Tumpukan kartu Takdir dan Musibah">
    <button
      type="button"
      class="solitaire-deck solitaire-deck--destiny"
      :class="{
        'solitaire-deck--active': pendingDeck === 'destiny' && canActNow,
        'solitaire-deck--waiting': pendingDeck === 'destiny' && !canActNow,
      }"
      :disabled="pendingDeck !== 'destiny' || !canActNow"
      :aria-label="`Dek Kartu Takdir (${destinyCount} kartu)`"
      @click="handleDeckClick('destiny')"
    >
      <span class="solitaire-deck__stack" aria-hidden="true" />
      <span class="solitaire-deck__face">
        <span class="solitaire-deck__corner solitaire-deck__corner--tl">✦</span>
        <span class="solitaire-deck__emblem">TAKDIR</span>
        <span class="solitaire-deck__count">{{ destinyCount }}</span>
        <span class="solitaire-deck__corner solitaire-deck__corner--br">✦</span>
      </span>
      <span v-if="pendingDeck === 'destiny'" class="solitaire-deck__prompt">
        {{ canActNow ? "Klik Ambil!" : "Menunggu…" }}
      </span>
    </button>

    <button
      type="button"
      class="solitaire-deck solitaire-deck--disaster"
      :class="{
        'solitaire-deck--active': pendingDeck === 'disaster' && canActNow,
        'solitaire-deck--waiting': pendingDeck === 'disaster' && !canActNow,
      }"
      :disabled="pendingDeck !== 'disaster' || !canActNow"
      :aria-label="`Dek Kartu Musibah (${disasterCount} kartu)`"
      @click="handleDeckClick('disaster')"
    >
      <span class="solitaire-deck__stack" aria-hidden="true" />
      <span class="solitaire-deck__face">
        <span class="solitaire-deck__corner solitaire-deck__corner--tl">⚠</span>
        <span class="solitaire-deck__emblem">MUSIBAH</span>
        <span class="solitaire-deck__count">{{ disasterCount }}</span>
        <span class="solitaire-deck__corner solitaire-deck__corner--br">⚠</span>
      </span>
      <span v-if="pendingDeck === 'disaster'" class="solitaire-deck__prompt">
        {{ canActNow ? "Klik Ambil!" : "Menunggu…" }}
      </span>
    </button>
  </div>

  <!-- Animasi Kartu Solitaire Muncul & Flip di Layar -->
  <Teleport to="body">
    <Transition name="card-reveal-fade">
      <div
        v-if="revealedCard"
        class="card-reveal-backdrop"
        role="dialog"
        aria-modal="false"
        :aria-label="`${revealedCard.subtypeLabel}: ${revealedCard.title}`"
        @click.self="closeReveal"
      >
        <article
          class="solitaire-card"
          :class="[
            `solitaire-card--${revealedCard.variant}`,
            { 'solitaire-card--flipping': isFlipping },
          ]"
        >
          <div class="solitaire-card__inner-frame">
            <!-- Sudut Kiri Atas (Solitaire Index) -->
            <div class="solitaire-card__corner solitaire-card__corner--tl">
              <span>{{ getCornerSymbol(revealedCard.variant) }}</span>
              <small>{{ revealedCard.deck === "disaster" ? "M" : "T" }}</small>
            </div>

            <!-- Header Jenis Kartu -->
            <header class="solitaire-card__header">
              <span class="solitaire-card__pill">{{ revealedCard.subtypeLabel }}</span>
              <span class="solitaire-card__player">{{ revealedCard.playerName }}</span>
            </header>

            <!-- Ilustrasi SVG Sesuai Jenis Kartu -->
            <div class="solitaire-card__art" aria-hidden="true">
              <svg
                v-if="getArtCategory(revealedCard.variant) === 'good'"
                viewBox="0 0 80 64"
                class="card-svg"
              >
                <circle cx="40" cy="30" r="18" fill="#f7c948" opacity="0.28" />
                <path d="M40 10 L44 24 L58 24 L47 32 L51 46 L40 37 L29 46 L33 32 L22 24 L36 24 Z" fill="#e5a91a" stroke="#9e6d04" stroke-width="2" />
                <circle cx="22" cy="46" r="6" fill="#ffd966" stroke="#9e6d04" stroke-width="1.5" />
                <circle cx="58" cy="46" r="6" fill="#ffd966" stroke="#9e6d04" stroke-width="1.5" />
              </svg>
              <svg
                v-else-if="getArtCategory(revealedCard.variant) === 'bad'"
                viewBox="0 0 80 64"
                class="card-svg"
              >
                <path d="M22 34 C14 34 12 22 21 20 C24 11 38 10 44 17 C53 15 62 22 60 31 C65 34 62 42 54 42 L24 42 Z" fill="#64748b" stroke="#334155" stroke-width="2" />
                <path d="M32 45 L28 56 M42 45 L38 56 M51 45 L47 56" stroke="#475569" stroke-width="2.5" stroke-linecap="round" />
              </svg>
              <svg
                v-else-if="getArtCategory(revealedCard.variant) === 'conditional'"
                viewBox="0 0 80 64"
                class="card-svg"
              >
                <line x1="40" y1="12" x2="40" y2="52" stroke="#0f766e" stroke-width="3" stroke-linecap="round" />
                <line x1="20" y1="22" x2="60" y2="22" stroke="#0f766e" stroke-width="2.5" stroke-linecap="round" />
                <path d="M20 22 L13 38 L27 38 Z" fill="#5eead4" stroke="#0f766e" stroke-width="1.8" />
                <path d="M60 22 L53 38 L67 38 Z" fill="#5eead4" stroke="#0f766e" stroke-width="1.8" />
                <rect x="28" y="50" width="24" height="5" rx="2.5" fill="#0f766e" />
              </svg>
              <svg
                v-else-if="getArtCategory(revealedCard.variant) === 'probability'"
                viewBox="0 0 80 64"
                class="card-svg"
              >
                <rect x="16" y="16" width="24" height="24" rx="5" fill="#eef2ff" stroke="#4338ca" stroke-width="2" transform="rotate(-10 28 28)" />
                <circle cx="28" cy="28" r="2.6" fill="#4338ca" />
                <rect x="40" y="22" width="24" height="24" rx="5" fill="#eef2ff" stroke="#4338ca" stroke-width="2" transform="rotate(12 52 34)" />
                <circle cx="47" cy="29" r="2.3" fill="#4338ca" />
                <circle cx="57" cy="39" r="2.3" fill="#4338ca" />
              </svg>
              <svg
                v-else-if="getArtCategory(revealedCard.variant) === 'item'"
                viewBox="0 0 80 64"
                class="card-svg"
              >
                <path d="M40 10 L58 18 V33 C58 45 49 52 40 56 C31 52 22 45 22 33 V18 Z" fill="#fef08a" stroke="#a16207" stroke-width="2.5" />
                <path d="M33 32 L38 37 L48 26" fill="none" stroke="#a16207" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
              <svg
                v-else-if="getArtCategory(revealedCard.variant) === 'instant'"
                viewBox="0 0 80 64"
                class="card-svg"
              >
                <circle cx="40" cy="32" r="20" fill="#f3e8ff" stroke="#7e22ce" stroke-width="2" />
                <path d="M44 15 L30 34 H41 L36 50 L51 30 H40 Z" fill="#a855f7" stroke="#6b21a8" stroke-width="1.5" />
              </svg>
              <svg
                v-else
                viewBox="0 0 80 64"
                class="card-svg"
              >
                <path d="M40 11 L65 52 H15 Z" fill="#fecaca" stroke="#b91c1c" stroke-width="2.5" stroke-linejoin="round" />
                <line x1="40" y1="25" x2="40" y2="39" stroke="#991b1b" stroke-width="3.5" stroke-linecap="round" />
                <circle cx="40" cy="46" r="2.3" fill="#991b1b" />
              </svg>
            </div>

            <!-- Judul & Deskripsi Kartu dari Dataset -->
            <h3 class="solitaire-card__title">{{ revealedCard.title }}</h3>
            <p v-if="!revealedCard.disasterTiers" class="solitaire-card__desc">
              {{ revealedCard.description }}
            </p>

            <!-- Dadu Nasib & Tabel Efek Turunan (Musibah atau Takdir Peluang) -->
            <div
              v-if="revealedCard.disasterTiers || revealedCard.destinyTiers"
              class="disaster-fate-wrap"
            >
              <div
                v-if="isRollingFateDie || revealedCard.dieRoll !== undefined"
                class="fate-die-stage"
              >
                <div
                  class="fate-die"
                  :class="{ 'fate-die--rolling': isRollingFateDie }"
                  :aria-label="`Dadu nasib ${isRollingFateDie ? 'sedang berputar' : revealedCard.dieRoll}`"
                >
                  <span
                    v-for="cell in 9"
                    :key="cell"
                    class="fate-pip-cell"
                  >
                    <span
                      v-if="hasFatePip(isRollingFateDie ? fateDiePreview : (revealedCard.dieRoll ?? 1), cell - 1)"
                      class="fate-pip"
                    />
                  </span>
                </div>
                <span class="fate-die-caption">
                  {{
                    isRollingFateDie
                      ? "Mengocok dadu nasib…"
                      : `Hasil Dadu Nasib: ${revealedCard.dieRoll}`
                  }}
                </span>
              </div>

              <ul v-if="revealedCard.disasterTiers" class="disaster-tier-list">
                <li
                  :class="{
                    'is-hit': revealedCard.variant === 'disaster-light',
                  }"
                >
                  <span class="tier-badge tier-badge--light">5–6 Ringan</span>
                  <p>{{ revealedCard.disasterTiers.light }}</p>
                </li>
                <li
                  :class="{
                    'is-hit': revealedCard.variant === 'disaster-medium',
                  }"
                >
                  <span class="tier-badge tier-badge--medium">3–4 Sedang</span>
                  <p>{{ revealedCard.disasterTiers.medium }}</p>
                </li>
                <li
                  :class="{
                    'is-hit': revealedCard.variant === 'disaster-brutal',
                  }"
                >
                  <span class="tier-badge tier-badge--brutal">1–2 Brutal</span>
                  <p>{{ revealedCard.disasterTiers.brutal }}</p>
                </li>
              </ul>

              <ul v-else-if="revealedCard.destinyTiers" class="disaster-tier-list">
                <li
                  :class="{
                    'is-hit': revealedCard.dieRoll !== undefined && revealedCard.dieRoll % 2 === 0,
                  }"
                >
                  <span class="tier-badge tier-badge--light">Genap (2, 4, 6)</span>
                  <p>{{ revealedCard.destinyTiers.even }}</p>
                </li>
                <li
                  :class="{
                    'is-hit': revealedCard.dieRoll !== undefined && revealedCard.dieRoll % 2 === 1,
                  }"
                >
                  <span class="tier-badge tier-badge--medium">Ganjil (1, 3, 5)</span>
                  <p>{{ revealedCard.destinyTiers.odd }}</p>
                </li>
              </ul>
            </div>

            <p
              v-if="revealedCard.awaitingDieRoll && isAwaitingFateDie"
              class="fate-roll-hint"
            >
              Lempar satu dadu untuk menentukan nasib
            </p>
            <button
              v-if="revealedCard.awaitingDieRoll && isAwaitingFateDie"
              type="button"
              class="solitaire-card__btn solitaire-card__btn--dice"
              :disabled="!canActNow || isRollingFateDie"
              @click="handleRollFateDie"
            >
              {{
                isRollingFateDie
                  ? "🎲 Mengocok Dadu…"
                  : canActNow
                    ? "🎲 Lempar Satu Dadu"
                    : "Menunggu lemparan dadu…"
              }}
            </button>
            <button
              v-else
              type="button"
              class="solitaire-card__btn"
              @click="closeReveal"
            >
              Lanjutkan
            </button>

            <!-- Sudut Kanan Bawah (Solitaire Mirror Index) -->
            <div class="solitaire-card__corner solitaire-card__corner--br">
              <span>{{ getCornerSymbol(revealedCard.variant) }}</span>
              <small>{{ revealedCard.deck === "disaster" ? "M" : "T" }}</small>
            </div>
          </div>
        </article>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.board-card-decks {
  position: fixed;
  left: 16px;
  bottom: 58px;
  z-index: 28;
  display: flex;
  gap: 12px;
  pointer-events: none;
}

.solitaire-deck {
  pointer-events: auto;
  position: relative;
  width: 66px;
  height: 92px;
  padding: 0;
  border: none;
  background: transparent;
  cursor: default;
  transition: transform 0.2s ease, filter 0.2s ease;
}

.solitaire-deck__stack {
  position: absolute;
  inset: 0;
  border-radius: 10px;
  background: #d8dfd9;
  border: 1px solid rgba(20, 42, 31, 0.25);
  transform: translate(3px, 3px);
  box-shadow: 2px 3px 0 rgba(16, 36, 26, 0.18);
}

.solitaire-deck__face {
  position: relative;
  width: 100%;
  height: 100%;
  border-radius: 10px;
  border: 2px solid #f7f4e9;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  color: #fdfaf0;
  box-shadow: 0 8px 18px rgba(10, 28, 20, 0.28);
}

.solitaire-deck--destiny .solitaire-deck__face {
  background: linear-gradient(145deg, #13704f, #0b4933);
  outline: 1.5px solid #d4af37;
}

.solitaire-deck--disaster .solitaire-deck__face {
  background: linear-gradient(145deg, #9d2822, #5f1411);
  outline: 1.5px solid #f0a875;
}

.solitaire-deck__corner {
  position: absolute;
  font-size: 10px;
  line-height: 1;
  opacity: 0.9;
}

.solitaire-deck__corner--tl {
  top: 5px;
  left: 6px;
}

.solitaire-deck__corner--br {
  bottom: 5px;
  right: 6px;
  transform: rotate(180deg);
}

.solitaire-deck__emblem {
  font-size: 9px;
  font-weight: 800;
  letter-spacing: 0.08em;
}

.solitaire-deck__count {
  font-size: 15px;
  font-weight: 900;
}

.solitaire-deck--active {
  cursor: pointer;
  transform: translateY(-6px) scale(1.06);
  animation: deck-pulse 1.2s ease-in-out infinite;
}

.solitaire-deck--active:hover {
  transform: translateY(-9px) scale(1.09);
}

.solitaire-deck__prompt {
  position: absolute;
  left: 50%;
  top: -22px;
  transform: translateX(-50%);
  white-space: nowrap;
  padding: 3px 8px;
  border-radius: 999px;
  background: #f59e0b;
  color: #1f1600;
  font-size: 10.5px;
  font-weight: 800;
  box-shadow: 0 4px 10px rgba(0, 0, 0, 0.25);
}

@keyframes deck-pulse {
  0%, 100% { filter: drop-shadow(0 0 6px rgba(245, 158, 11, 0.65)); }
  50% { filter: drop-shadow(0 0 14px rgba(245, 158, 11, 0.95)); }
}

.card-reveal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: grid;
  place-items: center;
  background: rgba(11, 24, 18, 0.42);
  backdrop-filter: blur(3px);
  perspective: 1100px;
}

.solitaire-card {
  width: min(328px, calc(100vw - 32px));
  padding: 10px;
  border-radius: 18px;
  background: #fcf9f0;
  box-shadow: 0 24px 56px rgba(8, 22, 16, 0.45);
  color: #182b22;
  transform-style: preserve-3d;
}

.solitaire-card--flipping {
  animation: solitaire-flip 0.5s cubic-bezier(0.22, 1, 0.36, 1);
}

@keyframes solitaire-flip {
  0% {
    opacity: 0;
    transform: translateY(36px) rotateY(165deg) scale(0.72);
  }
  100% {
    opacity: 1;
    transform: translateY(0) rotateY(0deg) scale(1);
  }
}

.solitaire-card__inner-frame {
  position: relative;
  border-radius: 12px;
  border: 2px solid #2b7a5b;
  padding: 20px 16px 18px;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 7px;
  background: linear-gradient(180deg, #ffffff 0%, #f8f5ea 100%);
}

.solitaire-card--bad .solitaire-card__inner-frame { border-color: #64748b; }
.solitaire-card--conditional .solitaire-card__inner-frame { border-color: #0f766e; }
.solitaire-card--probability .solitaire-card__inner-frame { border-color: #4338ca; }
.solitaire-card--item .solitaire-card__inner-frame { border-color: #b45309; }
.solitaire-card--instant .solitaire-card__inner-frame { border-color: #7e22ce; }
.solitaire-card--disaster-pending .solitaire-card__inner-frame,
.solitaire-card--disaster-light .solitaire-card__inner-frame,
.solitaire-card--disaster-medium .solitaire-card__inner-frame,
.solitaire-card--disaster-brutal .solitaire-card__inner-frame {
  border-color: #b91c1c;
  background: linear-gradient(180deg, #fffafa 0%, #fef2f2 100%);
}

.solitaire-card__corner {
  position: absolute;
  display: flex;
  flex-direction: column;
  align-items: center;
  line-height: 1;
  font-weight: 900;
  font-size: 14px;
}

.solitaire-card__corner small {
  font-size: 9px;
}

.solitaire-card__corner--tl {
  top: 8px;
  left: 10px;
}

.solitaire-card__corner--br {
  bottom: 8px;
  right: 10px;
  transform: rotate(180deg);
}

.solitaire-card__header {
  display: flex;
  flex-direction: column;
  gap: 2px;
  align-items: center;
}

.solitaire-card__pill {
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  padding: 2px 9px;
  border-radius: 999px;
  background: #e6f4ee;
  color: #145e41;
}

.solitaire-card--disaster-pending .solitaire-card__pill,
.solitaire-card--disaster-light .solitaire-card__pill,
.solitaire-card--disaster-medium .solitaire-card__pill,
.solitaire-card--disaster-brutal .solitaire-card__pill {
  background: #fee2e2;
  color: #991b1b;
}

.solitaire-card__player {
  font-size: 11px;
  font-weight: 600;
  color: #556b60;
}

.solitaire-card__art {
  width: 84px;
  height: 66px;
  display: grid;
  place-items: center;
  margin: 2px 0;
  border-radius: 10px;
  background: rgba(20, 48, 36, 0.04);
}

.card-svg {
  width: 70px;
  height: 56px;
}

.solitaire-card__title {
  margin: 0;
  font-size: 15.5px;
  font-weight: 800;
  line-height: 1.25;
}

.solitaire-card__desc {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.45;
  color: #364d42;
}

.disaster-fate-wrap {
  width: 100%;
  display: grid;
  gap: 7px;
}

.fate-die-stage {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 6px 10px;
  border-radius: 10px;
  background: rgba(153, 27, 27, 0.06);
}

.fate-die {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  grid-template-rows: repeat(3, 1fr);
  width: 40px;
  height: 40px;
  padding: 5px;
  border-radius: 10px;
  border: 1.5px solid #b91c1c;
  background: linear-gradient(180deg, #ffffff 0%, #fff2f0 100%);
  box-shadow: 0 4px 10px rgba(153, 27, 27, 0.18);
  flex-shrink: 0;
}

.fate-die--rolling {
  animation: fate-dice-wiggle 0.14s ease-in-out infinite alternate;
}

@keyframes fate-dice-wiggle {
  from { transform: rotate(-7deg) translateY(0) scale(1.04); }
  to { transform: rotate(7deg) translateY(-3px) scale(1.08); }
}

.fate-pip-cell {
  display: grid;
  place-items: center;
}

.fate-pip {
  width: 6.5px;
  height: 6.5px;
  border-radius: 50%;
  background: #991b1b;
}

.fate-die-caption {
  font-size: 11.5px;
  font-weight: 800;
  color: #7f1d1d;
}

.disaster-tier-list {
  list-style: none;
  margin: 2px 0 0;
  padding: 0;
  width: 100%;
  display: grid;
  gap: 5px;
  text-align: left;
}

.disaster-tier-list li {
  padding: 6px 8px;
  border-radius: 8px;
  border: 1px solid rgba(153, 27, 27, 0.16);
  background: rgba(255, 255, 255, 0.8);
  font-size: 11px;
  line-height: 1.35;
}

.disaster-tier-list li p {
  margin: 2px 0 0;
  color: #334155;
}

.disaster-tier-list li.is-hit {
  border-color: #b91c1c;
  background: #fee2e2;
  box-shadow: 0 0 0 1px #b91c1c;
}

.tier-badge {
  display: inline-block;
  font-size: 9.5px;
  font-weight: 800;
  padding: 1px 6px;
  border-radius: 6px;
}

.tier-badge--light { background: #fef3c7; color: #92400e; }
.tier-badge--medium { background: #fed7aa; color: #9a3412; }
.tier-badge--brutal { background: #fecaca; color: #991b1b; }

.fate-roll-hint {
  margin: 2px 0 0;
  font-size: 11.5px;
  font-weight: 700;
  color: #991b1b;
}

.solitaire-card__btn {
  margin-top: 4px;
  padding: 8px 18px;
  border-radius: 999px;
  border: none;
  background: #167956;
  color: #ffffff;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
}

.solitaire-card__btn--dice {
  background: linear-gradient(135deg, #c2410c, #991b1b);
  box-shadow: 0 6px 16px rgba(153, 27, 27, 0.35);
}

.solitaire-card__btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.card-reveal-fade-enter-active,
.card-reveal-fade-leave-active {
  transition: opacity 0.18s ease;
}

.card-reveal-fade-enter-from,
.card-reveal-fade-leave-to {
  opacity: 0;
}

@media (max-height: 540px) and (orientation: landscape) {
  .board-card-decks {
    bottom: 44px;
    left: 10px;
    gap: 8px;
  }
  .solitaire-deck {
    width: 52px;
    height: 72px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .solitaire-deck--active,
  .solitaire-card--flipping,
  .fate-die--rolling {
    animation: none;
  }
}
</style>
