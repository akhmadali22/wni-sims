# Gambaran Arsitektur (`docs/architecture-overview.md`)

Dokumen ini menjelaskan struktur tingkat tinggi, titik masuk (*entry point*), aliran data, dan tanggung jawab modul di `wni-sims` berdasarkan implementasi pada baseline `8dcaf97ba303557bc67a9fb73fc1b6f962211c8d`.

## Titik Masuk (*Entry Points*)

* **Frontend (`src/main.ts` -> `src/App.vue`):** `src/main.ts` me-mount aplikasi Vue 3 (`createApp(App).mount("#app")`) dan mengimpor `src/style.css`. `src/App.vue` mengelola mode tampilan (`select`, `single`, `multiplayer`) serta layar setup/lobby dan layar permainan aktif.
* **Backend LAN (`server/src/index.ts`):** Membuat server HTTP Express + Socket.IO (`createAppServer`), mendaftarkan *handler* room dan game, mendeteksi alamat IPv4 LAN (`getLanAddresses`), serta menyediakan rute `GET /health` dan `GET /api/rooms`.

## Aliran Data Tingkat Tinggi

```mermaid
flowchart LR
  subgraph Client["Frontend (Vue 3 + TS)"]
    App["App.vue"]
    Comp["UI Components<br/>(GameBoard, PlayerPanel, DiceRoller, dll.)"]
    UG["useGame.ts<br/>(Single-Player)"]
    UMP["useMultiplayer.ts + socketClient.ts<br/>(Multiplayer LAN)"]
    Engine["GameEngine.ts + src/data/"]
    Anim["pawnMovement.ts"]
    B3D["useGameBoard3D.ts -> src/three/"]
  end

  subgraph Server["Backend LAN (Node.js + Socket.IO)"]
    RS["RoomService + room.socket.ts"]
    GS["GameService + game.socket.ts"]
  end

  App --> Comp
  App --> UG
  App --> UMP
  UG --> Engine
  UG --> Anim
  UMP <--> Server
  GS --> Engine
  Comp --> B3D
  UG --> B3D
  UMP --> B3D
```

## Tanggung Jawab Lapisan Frontend

### Komponen (`src/components/`)

* `GameSetup.vue`: Form input nama pemain (`2–5` pemain) untuk memulai permainan Single-Player.
* `MultiplayerLobby.vue`: Koneksi ke alamat server LAN, pembuatan room (`room:create`), daftar/bergabung ke room (`room:list`, `room:join`), serta kontrol lobby (`room:ready`, `room:start`, `room:leave`).
* `GameBoard.vue`: Menampilkan papan 3D melalui `useGameBoard3D`, bilah kontrol kamera, *tooltip hover*, `TileInspector.vue`, legenda pulau/pemain, dan `<slot />` untuk `<aside class="sidebar">`.
* `PlayerPanel.vue`, `DiceRoller.vue`, `GameLog.vue`, `TileInspector.vue`, `CardDialog.vue`: Menampilkan informasi pemain, kontrol lempar dadu, log permainan, detail petak yang dipilih, dan dialog kartu (`IMPLEMENTED` / `CardDialog.vue` tersedia sebagai komponen UI).

### Composable & Layanan (`src/composables/`, `src/services/`, `src/types/`)

* `useGame.ts` (`IMPLEMENTED`): Menyimpan `state` (`GameState | null`) di sisi klien, memanggil fungsi `GameEngine.ts`, menjalankan animasi loncat pion (`pawnMovement.ts`), dan mengekspos aksi `startGame`, `throwDice`, `buyPendingProperty`, `skipPendingProperty`, `finishTurn`, dan `finishPrisonTurn`.
* `useMultiplayer.ts` & `src/services/socketClient.ts` (`IMPLEMENTED`, runtime tidak diuji ulang di `BASE-02`): Mengelola koneksi Socket.IO (`createLanSocket`, `emitWithAck`, normalisasi URL, penyimpanan URL di `localStorage` dan sesi di `sessionStorage`), state room/game dari server, status `isMyTurn`, `pendingPropertyOffer`, serta animasi loncat pion saat pergerakan dadu diterima.
* `useGameBoard3D.ts` (`IMPLEMENTED`): Menghubungkan elemen kontainer DOM ke `WniBoard3D` dan menyinkronkan `players`, `movementAnimation`, `propertyStates`, `activePlayerId`, serta `selectedTileIndex` tanpa menduplikasi state permainan.
* `src/types/game.ts` & `src/types/multiplayer.ts`: Kontrak tipe domain permainan dan event/payload multiplayer.

## Tanggung Jawab Engine, Data & Animasi

* `src/engine/GameEngine.ts`: *State reducer* ber-revisi dengan idempotensi `processedActionIds`, validasi fase, transaksi keuangan (`applyFinancialTransaction`), keputusan pembelian properti (`buy_property`), dan transisi giliran. Lihat [Gameplay Foundation](gameplay-foundation.md).
* `src/data/`: Definisi papan 45 petak (`board.ts`), properti (`properties.ts`, `properties-data.json`, berstatus `PROVISIONAL`), vektor landmark (`landmarks.ts`), rincian petak (`tileDetails.ts`), dan normalisasi kartu (`card-schema.ts`, `destiny-cards.*`, `disaster-cards.*`).
* `src/animation/pawnMovement.ts`: Membangun jalur *hop* antarpeta (`buildMovementPath`), membuat state animasi (`createPawnMovementAnimation`), dan menghitung posisi offset pion pada petak yang sama (`getPawnSlotOffset`).

## Integrasi Single-Player vs Multiplayer LAN

* Pada **Single-Player**, `App.vue` menggunakan `state`, `currentPlayer`, `movementAnimation`, dan handler dari `useGame()`.
* Pada **Multiplayer LAN**, ketika `mp.gameState` dan `mp.activeEnginePlayer` tersedia (`isMultiplayerPlaying`), `App.vue` mengalihkan sumber state papan, panel pemain, dadu, log, dan tawaran properti ke `mp` (`useMultiplayer()`), mengunci kontrol aksi saat bukan giliran pemain atau saat animasi/aksi berlangsung, serta memetakan aksi UI ke event `game:action` di server. Lihat [Arsitektur Multiplayer LAN](multiplayer-architecture.md).
