# WNI Simulator (`wni-sims`)

**WNI Simulator** adalah permainan papan simulasi survival ekonomi berbasis Vue 3 + TypeScript + Vite di sisi klien dengan arsitektur *server-authoritative* Node.js + Socket.IO untuk mode jaringan lokal (`LAN`). Papan permainan menggunakan tata letak melingkar pentagon **45 petak** (`index 0..44`) yang merepresentasikan lima pulau besar Indonesia (**Sumatra**, **Kalimantan**, **Sulawesi**, **Papua**, dan **Jawa**) beserta petak sudut, petak khusus, dan properti kota.

> **Status Dokumen:** Reconciled for `BASE-02` against repository baseline `8dcaf97ba303557bc67a9fb73fc1b6f962211c8d`. Beberapa aturan permainan (`PENDING_RULEBOOK`) dan dataset properti (`verified: false`) masih bersifat sementara/belum terverifikasi terhadap rulebook resmi.

---

## Ringkasan Proyek & Mode Permainan

* **Konsep Permainan:** Pemain memulai permainan dengan modal awal default (`Rp10.000.000` di `src/config/game.ts`), bergerak mengelilingi jalur 45 petak, berinteraksi dengan petak properti maupun petak non-properti, mencatat transaksi keuangan (`applyFinancialTransaction`), dan memantau riwayat kejadian (`GameLog.vue`).
* **Single-Player / Lokal:** Diorkestrasi oleh `src/composables/useGame.ts` dan `src/engine/GameEngine.ts` untuk permainan lokal (`2–5` pemain) langsung di browser tanpa server jaringan.
* **Multiplayer LAN:** Menggunakan backend terpisah di `server/` (`Node.js` + `Express` + `Socket.IO`) dengan otoritas state di server (`RoomService` & `GameService`). Klien terhubung ke jaringan Wi-Fi/LAN yang sama melalui `src/services/socketClient.ts` dan `src/composables/useMultiplayer.ts` serta antarmuka `src/components/MultiplayerLobby.vue`. Detail dan batasannya dicatat di [Arsitektur Multiplayer LAN](docs/multiplayer-architecture.md).
* **Status Implementasi Saat Ini:**
  * `IMPLEMENTED`: Fondasi `GameEngine.ts`, papan 45 petak (`src/data/board.ts`), alur Single-Player (`useGame.ts`), rendering 3D berbasis Three.js (`src/three/`, `useGameBoard3D.ts`, `GameBoard.vue`), animasi loncat pion (`src/animation/pawnMovement.ts`), serta backend & klien Multiplayer LAN (`server/src/`, `useMultiplayer.ts`, `MultiplayerLobby.vue`).
  * `PARTIALLY_IMPLEMENTED`: Resolusi penuh kartu Musibah/Takdir, mekanik keluar penjara, dan aturan deklarasi/likuidasi kebangkrutan.
  * `PROVISIONAL`: Dataset properti (`verified: false` di `src/data/properties.ts` dan `src/data/properties-data.json`) serta transkripsi tata letak papan (`verified: false` pada petak non-sudut di `src/data/board.ts`).
  * `PENDING_RULEBOOK`: Sejumlah detail aturan inti pada [Gameplay Foundation](docs/gameplay-foundation.md).
  * `NOT_VERIFIED`: Pengujian runtime server/LAN menyeluruh dan inspeksi visual browser pada sesi dokumentasi `BASE-02`.

---

## Teknologi & Dependensi

Berdasarkan `package.json` (root) dan `server/package.json`:

* **Frontend (`package.json`):**
  * `vue`: `^3.5.44`
  * `three`: `^0.187.0`
  * `socket.io-client`: `^4.8.4`
  * `typescript`: `~6.0.3`
  * `vite`: `^8.3.4`
  * `vitest`: `^5.0.5`
  * `vue-tsc`: `^3.3.13`
  * `@types/three`: `^0.187.0`, `@vitejs/plugin-vue`: `^6.0.10`, `@vue/tsconfig`: `^0.9.1`, `@types/node`: `^24.19.2`
* **Backend (`server/package.json`):**
  * `express`: `^5.1.0`
  * `socket.io`: `^4.8.1`
  * `cors`: `^2.8.5`
  * `typescript`: `~6.0.3`
  * `tsx`: `^4.19.4`
  * `vitest`: `^5.0.5`
  * `@types/node`: `^24.19.2`, `@types/express`: `^5.0.0`, `@types/cors`: `^2.8.17`, `socket.io-client`: `^4.8.1`

---

## Struktur Direktori

* `src/`: Kode sumber frontend Vue 3 + TypeScript.
  * `src/main.ts` & `src/App.vue`: *Entry point* aplikasi dan pemilihan mode (`select`, `single`, `multiplayer`) serta layar permainan aktif.
  * `src/components/`: Komponen UI (`GameSetup.vue`, `MultiplayerLobby.vue`, `GameBoard.vue`, `PlayerPanel.vue`, `DiceRoller.vue`, `GameLog.vue`, `TileInspector.vue`, `CardDialog.vue`, serta file cadangan `.backup-*`/`.before-restore-*`).
  * `src/composables/`: *Composable* reaktif (`useGame.ts`, `useMultiplayer.ts`, `useGameBoard3D.ts`) dan pengujian di `src/composables/__tests__/`.
  * `src/engine/`: Mesin state permainan (`GameEngine.ts`) dan pengujian unit di `src/engine/__tests__/`.
  * `src/data/`: Konfigurasi/data papan (`board.ts`), properti (`properties.ts`, `properties-data.json`), landmark (`landmarks.ts`), inspeksi petak (`tileDetails.ts`), kartu Takdir/Musibah (`destiny-cards.*`, `disaster-cards.*`, `card-schema.ts`), dan pengujian di `src/data/__tests__/`.
  * `src/animation/`: Jalur pergerakan pion dan *slot* offset (`pawnMovement.ts`) serta pengujian di `src/animation/__tests__/`.
  * `src/three/`: Modul Three.js (`WniBoard3D.ts`, `BoardGeometry.ts`, `BoardMaterials.ts`, `BoardObjects.ts`, `BoardCamera.ts`, `BoardInteraction.ts`, `boardConfig.ts`).
  * `src/services/` & `src/types/`: Klien Socket.IO (`socketClient.ts`) dan definisi tipe (`game.ts`, `multiplayer.ts`).
  * `src/assets/`: Aset gambar dan vektor landmark.
* `server/`: Backend Multiplayer LAN (`Node.js` + `Express` + `Socket.IO`).
  * `server/src/index.ts`: *Entry point* HTTP + Socket.IO server (`0.0.0.0:3001` secara default), `/health`, dan `/api/rooms`.
  * `server/src/services/`: `room.service.ts` dan `game.service.ts`.
  * `server/src/socket/`: `room.socket.ts` dan `game.socket.ts`.
  * `server/src/types/room.ts`: Tipe data room, pemain, dan respons *acknowledgment*.
  * `server/src/__tests__/`: Pengujian integrasi Socket.IO (`room.socket.test.ts`, `game.socket.test.ts`).
* `docs/`: Dokumentasi proyek dan arsitektur (`gameplay-foundation.md`, `architecture-overview.md`, `threejs-architecture.md`, `multiplayer-architecture.md`, `backup-inventory.md`).
* `design_asset/`: Referensi desain prototipe 3D (`wni-simulator-3d_v1_0_0.html`).
* `public/`: Aset statis publik (`favicon.svg`, `icons.svg`).

*(Catatan: Direktori `.backup/` dan `backups/` juga terdapat di root repository; lihat [Inventaris Backup & Arsip](docs/backup-inventory.md).)*

---

## Prasyarat Pengembangan

* **Node.js dan npm teruji:** Node.js `26.12.1` dan npm `12.2.3` digunakan untuk menjalankan workflow pengembangan di Windows.
* **Syarat Vite:** Vite `8.3.4` (frontend) dan `8.4.2` (backend, transitif) pada lockfile mensyaratkan Node.js `^20.19.0 || >=22.12.0`.
* **Syarat workflow lengkap:** Untuk instalasi, pengembangan, build, dan pengujian kedua paket, gunakan Node.js dalam rentang `^22.12.0 || ^24.0.0 || >=26.0.0`, sesuai persyaratan Vitest `5.0.5` dan `5.1.2` di lockfile. Node.js 20 memenuhi syarat Vite mulai dari 20.19, tetapi berada di luar rentang Vitest. Manifest proyek belum mendeklarasikan `engines`. Versi lain dan runtime Linux belum diuji.
* **Browser:** Gunakan browser dengan WebGL untuk papan Three.js.
* **Instalasi:** Dari root checkout, jalankan `npm ci`, lalu `npm --prefix server ci` jika memakai backend. Perintah sama untuk PowerShell dan shell Linux. Gunakan lockfile masing-masing dan instal ulang dependensi pada setiap OS.
* **Pembaruan checkout:** Periksa `git status --short --branch`, jalankan `git fetch origin --prune`, lalu tinjau perubahan pada branch tujuan. Simpan pekerjaan lokal sebelum integrasi. Untuk branch yang divergen, buat branch cadangan dan tinjau merge lokal sebelum menyelesaikannya. Jalankan kembali `npm ci` di direktori yang lockfile-nya berubah.

### Startup dan konfigurasi

Jalankan `npm run dev` dari root dan buka URL yang dicetak Vite (umumnya `http://localhost:5173`). Mode lokal dapat langsung dimainkan. Untuk multiplayer, jalankan `npm --prefix server run dev` di terminal kedua.

Backend membaca `HOST` (default `0.0.0.0`) dan `PORT` (default `3001`) dari lingkungan proses. Untuk membatasi backend ke perangkat sendiri:

* PowerShell: `$env:HOST = '127.0.0.1'; $env:PORT = '3001'; npm --prefix server run dev`
* Linux: `HOST=127.0.0.1 PORT=3001 npm --prefix server run dev`

Buka `http://127.0.0.1:3001/health` untuk memeriksa status dan `http://127.0.0.1:3001/api/rooms` untuk daftar room. URL backend default klien memakai hostname halaman dengan port 3001. Masukkan URL backend lengkap di lobby bila host atau port berbeda. URL pilihan disimpan di browser.

Untuk perangkat kedua di LAN tepercaya, jalankan backend dengan host default, dan jalankan Vite dengan `npm run dev -- --host 0.0.0.0` di Linux atau `npm.cmd run dev -- --host 0.0.0.0` di PowerShell. Buka alamat LAN frontend dari perangkat kedua dan periksa URL backend di lobby. File `.env` lokal diabaikan Git. Skrip backend membaca variabel proses secara langsung dan tidak memuat file `.env` otomatis.

Jika halaman kosong, periksa port yang dicetak Vite dan error console browser, lalu mulai ulang dev server setelah perubahan dependensi. Jika lobby gagal terhubung, periksa URL backend dan endpoint `/health` terlebih dahulu.

Di mode dev, buka `?autoStart=5&tile=0` untuk pratinjau papan. Tambahkan `&testHop=3` untuk membekukan pose animasi pion. Selama pose dibekukan, tombol lempar dadu terkunci. Untuk kembali bermain normal, muat ulang halaman tanpa parameter `testHop`. Pemuatan ulang menginisialisasi sesi lokal baru.

---

## Perintah Pengembangan

### Frontend (root repositori)

| Perintah | Deskripsi (`package.json`) |
| :--- | :--- |
| `npm run dev` | Menjalankan server pengembangan Vite (`vite`). |
| `npm run build` | Menjalankan type-check Vue/TS lalu build produksi (`vue-tsc -b && vite build`). |
| `npm run test` | Menjalankan pengujian Vitest sekali jalan (`vitest run`). |
| `npm run preview` | Menjalankan pratinjau hasil build Vite (`vite preview`). |

### Backend (`server/`)

| Perintah | Deskripsi (`server/package.json`) |
| :--- | :--- |
| `npm run dev` | Menjalankan server backend dalam mode watch (`tsx watch src/index.ts`). |
| `npm run typecheck` | Memeriksa tipe TypeScript backend (`tsc -p tsconfig.json --noEmit`). |
| `npm run build` | Mengompilasi TypeScript backend ke `server/dist/` (`tsc -p tsconfig.json`). |
| `npm run start` | Menjalankan hasil kompilasi server (`node dist/server/src/index.js`). |
| `npm run test` | Menjalankan pengujian Vitest backend (`vitest run src/__tests__`). |

---

## Pengujian & Build

* **Frontend Unit Tests (`npm run test` / `npx vitest run`):** Terkonfigurasi di `vite.config.ts` (`environment: "node"`, `include: ["src/**/*.test.ts"]`). Pada verifikasi baseline `8dcaf97`, `npx vitest run` lulus `7` file test (`51` test).
* **Backend Socket Tests (`cd server && npm test`):** Terkonfigurasi di `server/package.json` (`vitest run src/__tests__`) mencakup `server/src/__tests__/room.socket.test.ts` dan `server/src/__tests__/game.socket.test.ts`.
* **Frontend Production Build (`npm run build`):** Menjalankan `vue-tsc -b && vite build`. Pada verifikasi baseline `8dcaf97`, perintah ini lulus (`exit_code: 0`) dan menghasilkan artefak di `dist/`.
* **Backend Typecheck & Build (`cd server && npm run typecheck && npm run build`):** Perintah tersedia di `server/package.json`; belum dijalankan ulang dalam sesi dokumentasi `BASE-02`.

> Integrasi lokal diuji di Windows dengan instalasi dari kedua lockfile, test dan build frontend, typecheck/test/build backend, endpoint lokal, serta pembukaan papan 3D dan lempar dadu di browser. Linux dan LAN lintas perangkat belum diuji.

---

## Ringkasan Arsitektur

Aplikasi memisahkan logika aturan domain, data statis, rendering 3D/UI, dan komunikasi jaringan real-time. Untuk rincian lengkap setiap lapisan, lihat dokumen terkait:

* [Arsitektur Gambaran Umum](docs/architecture-overview.md) — *Entry point*, *composable*, aliran data *Single-Player* dan *Multiplayer LAN*, serta tanggung jawab komponen UI.
* [Gameplay Foundation](docs/gameplay-foundation.md) — Kontrak `GameEngine.ts`, fase permainan, transaksi, data papan/properti/kartu, serta batas `PENDING_RULEBOOK`.
* [Arsitektur Three.js](docs/threejs-architecture.md) — Orkestrasi `WniBoard3D`, geometri pentagon 45 petak, landmark, kamera, *raycasting*, dan pembersihan *resource*.
* [Arsitektur Multiplayer LAN](docs/multiplayer-architecture.md) — Server Express + Socket.IO, `RoomService`, `GameService`, pemetaan sesi, dan batasan *disconnect/reconnect*.
* [Rulebook resmi v1.0](docs/rulebook.md) — Aturan yang telah disetujui. Status penerapannya di aplikasi dijelaskan pada Gameplay Foundation.

---

## Keterbatasan & Catatan Diketahui

* **Remediasi dependensi tertunda:** `ws@8.21.3` melalui `socket.io-client → engine.io-client` tercatat pada [GHSA-37g9-w4hg-h9qr](https://github.com/advisories/GHSA-37g9-w4hg-h9qr) dengan severity High. Rantai ini tercatat di lockfile frontend dan sebagai dependensi pengujian backend. Transport server memakai `ws@8.23.2`, di luar rentang terdampak. Tangani pembaruan dependensi dan verifikasi ulang secara terpisah dari integrasi ini.
* **Penyempurnaan visual:** Penyesuaian visual papan dan pion ditunda ke BATCH-02.

* **Data Properti & Papan Sementara (`PROVISIONAL`):** `properties.ts` menandai seluruh entri properti dengan `verified: false`, dan `board.ts` menandai petak sisi/non-sudut dengan `verified: false` sampai verifikasi aturan/sumber resmi dilakukan.
* **Aturan Belum Lengkap (`PENDING_RULEBOOK`):** Efek penuh kartu Takdir/Musibah, mekanik keluar dari penjara, dan aturan kebangkrutan penuh belum sepenuhnya aktif di `GameEngine.ts` (lihat [Gameplay Foundation](docs/gameplay-foundation.md)).
* **Peringatan Ukuran Chunk Build:** `vite build` pada baseline `8dcaf97` menampilkan peringatan bahwa bundle JS (`dist/assets/index-*.js`, ~886,24 kB sebelum gzip) melebihi ambang 500 kB.
* **Batas Verifikasi Runtime & Browser (`NOT_VERIFIED`):** `BASE-02` berfokus pada dokumentasi dan validasi statis/referensi; pengujian runtime LAN lintas perangkat, inspeksi visual WebGL di browser, dan *benchmark* performa tidak dijalankan sebagai bukti kelulusan pada tugas ini.
