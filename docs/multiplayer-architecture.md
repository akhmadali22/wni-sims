# Arsitektur Multiplayer LAN (`docs/multiplayer-architecture.md`)

Dokumen ini mendokumentasikan arsitektur Multiplayer LAN pada `wni-sims` berdasarkan implementasi di `server/src/`, `src/services/socketClient.ts`, `src/composables/useMultiplayer.ts`, `src/types/multiplayer.ts`, dan `src/components/MultiplayerLobby.vue`.

> **Cakupan Verifikasi (`BASE-02`):** Struktur modul, *event* Socket.IO, dan alur validasi di bawah ini berstatus `IMPLEMENTED` di kode sumber. Pengujian *runtime* multi-klien, ketahanan *disconnect/reconnect* di jaringan aktual, dan peninjauan keamanan jaringan berstatus `NOT_VERIFIED` pada sesi `BASE-02`.

## Gambaran Arsitektur (*Server-Authoritative*)

Multiplayer LAN menggunakan **Express + Socket.IO** pada backend Node.js terpisah (`server/src/`) sebagai otoritas utama state room dan state permainan, tanpa topologi *peer-to-peer* untuk sinkronisasi state.

```mermaid
sequenceDiagram
  participant C1 as Klien Vue (Host)
  participant C2 as Klien Vue (Pemain 2)
  participant S as Server (Express + Socket.IO)
  participant RS as RoomService
  participant GS as GameService + GameEngine

  C1->>S: room:create (ack)
  S->>RS: createRoom()
  S-->>C1: ack + room:list

  C2->>S: room:join (ack)
  S->>RS: joinRoom()
  S-->>C1: room:player-joined, room:updated
  S-->>C2: ack + room:updated

  C1->>S: room:ready / room:start (ack)
  S->>RS: setPlayerReady() / startRoom()
  S->>GS: createGameForRoom()
  S-->>C1: room:updated, game:state, game:turn-changed
  S-->>C2: room:updated, game:state, game:turn-changed

  C1->>S: game:action (ROLL_DICE / BUY_PROPERTY / END_TURN)
  S->>GS: processPlayerAction()
  S-->>C1: game:state (+ game:turn-changed / game:finished)
  S-->>C2: game:state (+ game:turn-changed / game:finished)
```

## Komponen Backend (`server/src/`)

* **`server/src/index.ts`:** Menginisialisasi aplikasi Express (`cors`, `express.json`), server HTTP, dan `SocketIOServer`. Menyediakan endpoint `GET /health` dan `GET /api/rooms`, mendengarkan pada `host` (`process.env.HOST ?? "0.0.0.0"`) dan `port` (`Number(process.env.PORT ?? 3001)`), serta mencetak alamat IPv4 non-internal melalui `getLanAddresses()`.
* **`server/src/types/room.ts`:** Mendefinisikan `GameRoom`, `RoomPlayer`, `PublicGameRoom`, `RoomSummary`, `RoomSessionData`, serta respons terstruktur `AckResponse<T>` (`{ ok: true, data }` atau `{ ok: false, error: { code, message } }`).
* **`server/src/services/room.service.ts` (`RoomService`):**
  * Mengelola pembuatan room, kode unik 6 karakter (`ABCDEFGHJKLMNPQRSTUVWXYZ23456789`), batas pemain (`MIN_ROOM_PLAYERS = 2`, `MAX_ROOM_PLAYERS = 5`), daftar room berstatus `"waiting"`, status *ready*, dan syarat mulai (`canStartRoom`: minimal 2 pemain, semua pemain `connected`, dan semua pemain non-host `ready`).
  * Mengelola `leaveBySocket` (menghapus room kosong, mengalihkan host jika host keluar, dan menghapus sesi game terkait saat room dihapus) serta `handleDisconnect` (mempertahankan slot saat `room.status === "playing"` dengan `connected = false` dan `socketId = null`, atau mengeluarkan pemain bila `room.status === "waiting"`).
* **`server/src/services/game.service.ts` (`GameService`):**
  * Membuat sesi `GameState` melalui `createInitialState(playerNames)` saat permainan dimulai.
  * Memetakan `RoomPlayer.id` ke `Player.id` pada `GameEngine` (`enginePlayerIdByRoomPlayerId` dan `roomPlayerIdByEnginePlayerId`).
  * Memproses `ClientGameIntent` (`ROLL_DICE`, `BUY_PROPERTY`, `SKIP_PROPERTY`, `END_TURN`, `END_PRISON_TURN`). Untuk `ROLL_DICE`, nilai dadu dihasilkan di server via `rollDice()` sebelum `dispatchGameAction`.
* **`server/src/socket/room.socket.ts` & `server/src/socket/game.socket.ts`:**
  * *Room events:* `room:create`, `room:join`, `room:list`, `room:leave`, `room:ready`, `room:start`, `disconnect` (dengan *broadcast* `room:list`, `room:updated`, `room:player-joined`, `room:player-left`).
  * *Game events:* `game:state` (permintaan/sinkronisasi state ke peminta) dan `game:action` (validasi & eksekusi aksi dengan *broadcast* `game:state`, `game:turn-changed`, dan `game:finished`).

## Integrasi Klien & Pemetaan Sesi (`src/services/` & `src/composables/`)

* **`src/services/socketClient.ts`:** Menormalisasi URL server LAN (`normalizeServerUrl`), menyimpan URL terakhir di `localStorage`, membuat koneksi Socket.IO (`autoConnect: false`), dan menyediakan `emitWithAck` dengan *timeout*.
* **`src/composables/useMultiplayer.ts`:** Menghubungkan `MultiplayerLobby.vue` dan `App.vue` ke event Socket.IO, menyimpan `sessionToken` beserta `serverUrl`, `roomCode`, dan `playerName` di `sessionStorage`, mencoba memulihkan sesi via `room:join` saat *connect*, serta menjalankan animasi loncat pion (`runMultiplayerPawnHop`) ketika terdeteksi transisi pergerakan dadu.

## Batasan Implementasi & Keamanan Saat Ini

* **Validasi Aksi & Giliran:** `GameService.processPlayerAction` memverifikasi sesi room, status `"playing"`, giliran aktif (`activePlayer.id === enginePlayerId`), dan aktor `pendingDecision` (`NOT_YOUR_TURN`, `NOT_DECISION_ACTOR`, `ILLEGAL_GAME_ACTION`, `GAME_ALREADY_FINISHED`). Client tidak mengirimkan hasil dadu atau mutasi state langsung.
* **Penyimpanan di Memori & Konfigurasi Terbuka:** `RoomService` dan `GameService` menyimpan state di memori proses Node.js (tidak persisten lintas *restart* server), dan `createAppServer` mengonfigurasi `corsOrigin` default `true` serta mendengarkan di `0.0.0.0`.
* **Disconnect / Reconnect & LAN Discovery:** Logika *reconnect* berbasis `sessionToken` dan fallback input alamat server LAN + kode room sudah tersedia di kode, namun penemuan otomatis LAN (seperti mDNS/Bonjour) belum diimplementasikan di `server/src/` dan stabilitas jaringan/keamanan aktual berstatus `NOT_VERIFIED` pada sesi `BASE-02`.
