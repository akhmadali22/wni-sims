<script setup lang="ts">
import { onMounted, ref } from "vue";
import { MAX_PLAYERS, MIN_PLAYERS } from "../config/game";
import type { ConnectionStatus } from "../composables/useMultiplayer";
import type { GameRoom, RoomSummary } from "../types/multiplayer";
import PawnPicker from "./PawnPicker.vue";

const props = defineProps<{
  serverUrl: string;
  connectionStatus: ConnectionStatus;
  connectionError: string;
  actionError: string;
  isSubmitting: boolean;
  availableRooms: RoomSummary[];
  currentRoom: GameRoom | null;
  currentPlayerId: string | null;
  isHost: boolean;
  canStartGame: boolean;
  startDisabledReason: string;
}>();

const emit = defineEmits<{
  back: [];
  connect: [url: string];
  refreshRooms: [];
  createRoom: [
    payload: { playerName: string; roomName: string; maxPlayers: number; avatarId?: string },
  ];
  joinRoom: [payload: { code: string; playerName: string; avatarId?: string }];
  leaveRoom: [];
  toggleReady: [ready: boolean];
  startRoom: [];
}>();

const serverInput = ref(props.serverUrl);
const activeTab = ref<"create" | "join">("create");

const createPlayerName = ref("");
const createRoomName = ref("");
const createMaxPlayers = ref(MAX_PLAYERS);
const createAvatarId = ref("0");

const joinPlayerName = ref("");
const joinCode = ref("");
const joinAvatarId = ref("1");

onMounted(() => {
  emit("connect", serverInput.value);
});

function handleConnect() {
  emit("connect", serverInput.value);
}

function handleCreateSubmit() {
  emit("createRoom", {
    playerName: createPlayerName.value,
    roomName: createRoomName.value,
    maxPlayers: createMaxPlayers.value,
    avatarId: createAvatarId.value,
  });
}

function handleJoinSubmit() {
  emit("joinRoom", {
    code: joinCode.value.trim().toUpperCase(),
    playerName: joinPlayerName.value,
    avatarId: joinAvatarId.value,
  });
}

function selectAvailableRoom(room: RoomSummary) {
  joinCode.value = room.code;
  activeTab.value = "join";
}

function isSelfReady(): boolean {
  if (!props.currentRoom || !props.currentPlayerId) return false;
  return (
    props.currentRoom.players.find((p) => p.id === props.currentPlayerId)
      ?.ready ?? false
  );
}
</script>

<template>
  <section class="mp-container panel" aria-labelledby="mp-title">
    <div class="mp-topbar">
      <div>
        <span class="mp-kicker">Jaringan Lokal (Wi-Fi / LAN)</span>
        <h2 id="mp-title">
          {{ currentRoom ? currentRoom.name : "Multiplayer LAN" }}
        </h2>
      </div>
      <button
        v-if="!currentRoom"
        type="button"
        class="secondary-button"
        @click="emit('back')"
      >
        Kembali ke Pilihan Mode
      </button>
    </div>

    <!-- Bar Status Koneksi Server LAN -->
    <div class="server-bar">
      <div class="server-status">
        <span
          class="status-dot"
          :class="`status-dot--${connectionStatus}`"
          aria-hidden="true"
        />
        <span>
          {{
            connectionStatus === "connected"
              ? "Terhubung ke Server LAN"
              : connectionStatus === "connecting"
                ? "Menghubungkan..."
                : "Terputus dari Server"
          }}
        </span>
      </div>

      <form class="server-form" @submit.prevent="handleConnect">
        <label class="sr-only" for="lan-server-url">Alamat Server LAN</label>
        <input
          id="lan-server-url"
          v-model="serverInput"
          type="text"
          placeholder="Contoh: http://IP-HOST:3001"
          autocomplete="off"
        />
        <button
          type="submit"
          class="secondary-button"
          :disabled="connectionStatus === 'connecting'"
        >
          Hubungkan
        </button>
      </form>
    </div>

    <p v-if="connectionError" class="mp-error" role="alert">
      {{ connectionError }}
    </p>
    <p v-if="actionError" class="mp-error" role="alert">
      {{ actionError }}
    </p>

    <!-- TAMPILAN LOBBY (Jika sudah masuk Room) -->
    <div v-if="currentRoom" class="lobby-view">
      <div class="room-banner">
        <div>
          <span class="room-banner-label">Kode Room</span>
          <strong class="room-code-display">{{ currentRoom.code }}</strong>
        </div>
        <div class="room-banner-meta">
          <span>
            Pemain: {{ currentRoom.players.length }} /
            {{ currentRoom.maxPlayers }}
          </span>
          <span class="room-status-pill">
            {{
              currentRoom.status === "waiting"
                ? "Menunggu Pemain"
                : currentRoom.status === "playing"
                  ? "Sedang Bermain"
                  : "Selesai"
            }}
          </span>
        </div>
      </div>

      <div class="lobby-players">
        <div class="lobby-players-header">
          <h3>Daftar Pemain</h3>
        </div>

        <ul class="lobby-player-list">
          <li
            v-for="player in currentRoom.players"
            :key="player.id"
            class="lobby-player-item"
            :class="{ 'lobby-player-item--self': player.id === currentPlayerId }"
          >
            <div class="lobby-player-identity">
              <span
                class="conn-indicator"
                :class="
                  player.connected
                    ? 'conn-indicator--online'
                    : 'conn-indicator--offline'
                "
                :title="player.connected ? 'Terhubung' : 'Terputus'"
              />
              <strong>{{ player.name }}</strong>
              <span v-if="player.id === currentPlayerId" class="badge badge--self">
                Anda
              </span>
              <span v-if="player.isHost" class="badge badge--host">Host</span>
            </div>

            <div class="lobby-player-status">
              <span class="conn-text">
                {{ player.connected ? "Online" : "Terputus" }}
              </span>
              <span
                v-if="!player.isHost"
                class="badge"
                :class="player.ready ? 'badge--ready' : 'badge--waiting'"
              >
                {{ player.ready ? "Ready" : "Belum Ready" }}
              </span>
              <span v-else class="badge badge--ready">Siap Memulai</span>
            </div>
          </li>
        </ul>
      </div>

      <p
        v-if="isHost && !canStartGame && startDisabledReason"
        class="lobby-hint"
      >
        {{ startDisabledReason }}
      </p>

      <div class="lobby-actions">
        <button
          type="button"
          class="secondary-button"
          :disabled="isSubmitting"
          @click="emit('leaveRoom')"
        >
          Leave Room
        </button>

        <button
          v-if="!isHost"
          type="button"
          :class="isSelfReady() ? 'secondary-button' : ''"
          :disabled="isSubmitting"
          @click="emit('toggleReady', !isSelfReady())"
        >
          {{ isSelfReady() ? "Batalkan Ready" : "Ready" }}
        </button>

        <button
          v-if="isHost"
          type="button"
          :disabled="!canStartGame || isSubmitting"
          @click="emit('startRoom')"
        >
          Start Game
        </button>
      </div>
    </div>

    <!-- TAMPILAN CREATE ROOM & JOIN ROOM (Jika belum masuk Room) -->
    <div v-else class="room-entry">
      <div class="entry-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          :aria-selected="activeTab === 'create'"
          class="tab-btn"
          :class="{ 'tab-btn--active': activeTab === 'create' }"
          @click="activeTab = 'create'"
        >
          Create Room
        </button>
        <button
          type="button"
          role="tab"
          :aria-selected="activeTab === 'join'"
          class="tab-btn"
          :class="{ 'tab-btn--active': activeTab === 'join' }"
          @click="activeTab = 'join'"
        >
          Join Room
        </button>
      </div>

      <!-- Form Create Room -->
      <form
        v-if="activeTab === 'create'"
        class="entry-form"
        @submit.prevent="handleCreateSubmit"
      >
        <div class="field-group">
          <label for="create-player-name">Nama Pemain (Host)</label>
          <input
            id="create-player-name"
            v-model="createPlayerName"
            type="text"
            required
            maxlength="32"
            placeholder="Masukkan nama Anda"
            autocomplete="off"
          />
        </div>

        <div class="field-group">
          <label for="create-room-name">Nama Room</label>
          <input
            id="create-room-name"
            v-model="createRoomName"
            type="text"
            required
            maxlength="48"
            placeholder="Contoh: Meja Nusantara"
            autocomplete="off"
          />
        </div>

        <div class="field-group">
          <label for="create-max-players">Jumlah Maksimal Pemain</label>
          <select id="create-max-players" v-model.number="createMaxPlayers">
            <option
              v-for="count in MAX_PLAYERS - MIN_PLAYERS + 1"
              :key="count"
              :value="MIN_PLAYERS + count - 1"
            >
              {{ MIN_PLAYERS + count - 1 }} Pemain
            </option>
          </select>
        </div>

        <div class="field-group">
          <label>Pilih Figur Pion 3D</label>
          <PawnPicker
            v-model="createAvatarId"
            base-color="#e74c3c"
            player-label="Host"
          />
        </div>

        <button type="submit" :disabled="isSubmitting">
          {{ isSubmitting ? "Membuat Room..." : "Buat Room & Masuk Lobby" }}
        </button>
      </form>

      <!-- Form Join Room + Daftar Room Tersedia -->
      <div v-else class="join-section">
        <form class="entry-form" @submit.prevent="handleJoinSubmit">
          <div class="field-group">
            <label for="join-player-name">Nama Pemain</label>
            <input
              id="join-player-name"
              v-model="joinPlayerName"
              type="text"
              required
              maxlength="32"
              placeholder="Masukkan nama Anda"
              autocomplete="off"
            />
          </div>

          <div class="field-group">
            <label for="join-room-code">Kode Room</label>
            <input
              id="join-room-code"
              v-model="joinCode"
              type="text"
              required
              maxlength="8"
              placeholder="Contoh: A7K9P2"
              class="code-input"
              autocomplete="off"
            />
          </div>

          <div class="field-group">
            <label>Pilih Figur Pion 3D</label>
            <PawnPicker
              v-model="joinAvatarId"
              base-color="#3498db"
              player-label="Pemain"
            />
          </div>

          <button type="submit" :disabled="isSubmitting">
            {{ isSubmitting ? "Bergabung..." : "Gabung Room" }}
          </button>
        </form>

        <div class="available-rooms">
          <div class="available-rooms-header">
            <h3>Daftar Room Tersedia di LAN</h3>
            <button
              type="button"
              class="secondary-button small-btn"
              @click="emit('refreshRooms')"
            >
              Segarkan
            </button>
          </div>

          <p v-if="availableRooms.length === 0" class="empty-rooms">
            Belum ada room yang menunggu pemain. Buat room baru atau masukkan
            kode room secara manual.
          </p>

          <ul v-else class="room-list">
            <li
              v-for="room in availableRooms"
              :key="room.id"
              class="room-list-item"
            >
              <div>
                <strong>{{ room.name }}</strong>
                <p>
                  Host: {{ room.hostName }} · Kode:
                  <code>{{ room.code }}</code> · Pemain:
                  {{ room.playerCount }}/{{ room.maxPlayers }}
                </p>
              </div>
              <button
                type="button"
                class="secondary-button small-btn"
                :disabled="room.playerCount >= room.maxPlayers"
                @click="selectAvailableRoom(room)"
              >
                {{
                  room.playerCount >= room.maxPlayers ? "Penuh" : "Pilih Kode"
                }}
              </button>
            </li>
          </ul>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.mp-container {
  max-width: 780px;
  margin: 36px auto;
  padding: 30px;
}

.mp-topbar {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 18px;
}

.mp-kicker {
  display: block;
  color: var(--color-green);
  font-size: 11px;
  font-weight: 900;
  letter-spacing: 0.15em;
  text-transform: uppercase;
}

.mp-topbar h2 {
  margin: 6px 0 0;
  font-size: clamp(24px, 3.5vw, 34px);
}

.server-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 18px;
  padding: 12px 14px;
  border: 1px solid var(--color-border);
  border-radius: 14px;
  background: var(--color-surface-soft);
}

.server-status {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 800;
}

.status-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: #9aa8a0;
}

.status-dot--connected {
  background: #1fa36b;
  box-shadow: 0 0 0 3px rgb(31 163 107 / 20%);
}

.status-dot--connecting {
  background: #e5a922;
}

.status-dot--disconnected {
  background: #d9584f;
}

.server-form {
  display: flex;
  gap: 8px;
  flex: 1 1 280px;
  justify-content: flex-end;
}

.server-form input {
  min-width: 0;
  flex: 1 1 200px;
  max-width: 260px;
  padding: 8px 11px;
  border: 1px solid var(--color-border-strong);
  border-radius: 10px;
  background: white;
  font: inherit;
  font-size: 13px;
}

.mp-error {
  margin-bottom: 14px;
  padding: 10px 14px;
  border: 1px solid #f0b9b6;
  border-radius: 12px;
  background: #fdf2f2;
  color: #a72f38;
  font-size: 13px;
  font-weight: 700;
}

.entry-tabs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin-bottom: 20px;
  padding: 5px;
  border-radius: 14px;
  background: var(--color-surface-soft);
}

.tab-btn {
  background: transparent;
  color: var(--color-text-soft);
  box-shadow: none;
}

.tab-btn--active {
  background: white;
  color: var(--color-green-dark);
  box-shadow: 0 4px 12px rgb(13 79 58 / 10%);
}

.entry-form {
  display: grid;
  gap: 14px;
}

.field-group {
  display: grid;
  gap: 6px;
}

.field-group label {
  font-size: 13px;
  font-weight: 800;
}

.field-group input,
.field-group select {
  padding: 11px 13px;
  border: 1px solid var(--color-border-strong);
  border-radius: 11px;
  background: white;
  color: var(--color-text);
  font: inherit;
}

.code-input {
  font-weight: 900;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

.available-rooms {
  margin-top: 24px;
  padding-top: 20px;
  border-top: 1px solid var(--color-border);
}

.available-rooms-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
}

.available-rooms-header h3,
.lobby-players-header h3 {
  margin: 0;
  font-size: 15px;
}

.small-btn {
  padding: 8px 12px;
  font-size: 12px;
}

.empty-rooms {
  padding: 16px;
  border: 1px dashed var(--color-border-strong);
  border-radius: 13px;
  color: var(--color-text-soft);
  font-size: 13px;
  text-align: center;
}

.room-list {
  display: grid;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.room-list-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 14px;
  border: 1px solid var(--color-border);
  border-radius: 14px;
  background: var(--color-surface-soft);
}

.room-list-item p {
  margin: 4px 0 0;
  color: var(--color-text-soft);
  font-size: 12px;
}

.room-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 20px;
  padding: 16px 20px;
  border-radius: 16px;
  background: linear-gradient(130deg, var(--color-green-deep), #146348);
  color: white;
}

.room-banner-label {
  display: block;
  color: rgb(255 255 255 / 72%);
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.room-code-display {
  font-size: 28px;
  letter-spacing: 0.16em;
}

.room-banner-meta {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 13px;
  font-weight: 800;
}

.room-status-pill {
  padding: 5px 10px;
  border-radius: 999px;
  background: rgb(255 255 255 / 16%);
}

.lobby-player-list {
  display: grid;
  gap: 10px;
  margin: 12px 0 18px;
  padding: 0;
  list-style: none;
}

.lobby-player-item {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 12px 14px;
  border: 1px solid var(--color-border);
  border-radius: 14px;
  background: var(--color-surface-soft);
}

.lobby-player-item--self {
  border-color: var(--color-green);
  background: #eef8f2;
}

.lobby-player-identity,
.lobby-player-status {
  display: flex;
  align-items: center;
  gap: 8px;
}

.conn-indicator {
  width: 9px;
  height: 9px;
  border-radius: 50%;
}

.conn-indicator--online {
  background: #1fa36b;
}

.conn-indicator--offline {
  background: #d9584f;
}

.conn-text {
  color: var(--color-text-soft);
  font-size: 12px;
  font-weight: 700;
}

.badge {
  padding: 3px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 800;
}

.badge--host {
  background: #fef3c7;
  color: #92400e;
}

.badge--self {
  background: #dbeafe;
  color: #1e40af;
}

.badge--ready {
  background: #dcfce7;
  color: #166534;
}

.badge--waiting {
  background: #f3f4f6;
  color: #4b5563;
}

.lobby-hint {
  margin-bottom: 14px;
  color: var(--color-text-soft);
  font-size: 13px;
  font-weight: 700;
}

.lobby-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 12px;
}

.secondary-button {
  background: var(--color-surface-soft);
  color: var(--color-green-dark);
  border: 1px solid var(--color-border-strong);
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
}
</style>
