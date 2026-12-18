# Laporan Validasi BATCH-03 — Ekonomi Survival Terintegrasi, Papan Terurut Harga, UX Properti & Aturan Resmi

## 1. Ringkasan Eksekutif & Putusan
- **Status Implementasi Lokal (`dev-afif`)**: **PASS** (dengan catatan `PENDING_RULEBOOK` pada 2 kartu destinasi tidak terpetakan & metadata stopwatch, serta sinkronisasi aturan `PUNGLI_FEE`).
- **Status Integrasi Cabang (`BATCH-03-INT-01`: `dev-afif → dev → main`)**: **BLOCKED pada Phase D (Gerbang Hak Distribusi Audio)**.
- **Ringkasan**: Seluruh fondasi papan kanonik baru (45 petak, progresi **Papua → Sulawesi → Kalimantan → Sumatra → Jawa → Start**, indeks 0–44), profil ekonomi **Balanced Hard V4** (`src/config/economy.ts`, total valuasi tanah aktif Rp22.996.000), mekanisme `GameEngine`, UI `TileInspector` + `AssetDrawer` + aksi kontekstual, perbaikan independen pemilik (UI pembangunan START, resolusi dadu 2-tahap Musibah/Takdir, pratinjau Tol, kontrol Audio BGM/SFX, 25 landmark kota + Surabaya Suro & Boyo, 24 figur pion 3D, serta dataset kartu 29 Musibah / 42 Takdir), dan validasi otomatis + browser telah diverifikasi pada `dev-afif` (`cefc50e`). Promosi ke `dev` dan `main` ditahan karena `public/audio/bgm-okegas.mp3` belum memiliki izin redistribusi terverifikasi.

## 2. Baseline Terverifikasi
- **Branch**: `dev-afif`
- **Commit baseline**: `c29406a` (tag `batch-02-visual-preview.1`)
- **Rekonsiliasi upstream**: Pemetaan `IKN` (Kalimantan) dan `Solo` (Jawa) dari `origin/main` (`edef389`) telah direkonsiliasi tanpa menimpa lingkungan pulau hidup BATCH-02.
- **Runtime**: Windows, Node.js `v26.12.1`, npm `12.2.3`.

## 3. Pemetaan Papan Lama vs Papan Baru (Digital Kanonik)
> Catatan: Pemetaan digital kanonik ini menggantikan urutan pulau papan fisik referensi sebelumnya sesuai persetujuan pemilik proyek.

- **Urutan Pulau Baru**: Papua (sisi 2) → Sulawesi (sisi 3) → Kalimantan (sisi 4) → Sumatra (sisi 0) → Jawa (sisi 1) → Start (0).
- **Sudut Kanonik**: Start (`0`), Penjara (`9`), Pajak Tahunan (`18`), Pengadilan (`27`), Parkiran Pungli (`36`).
- **Pengurutan Kota per Pulau**: Menaik berdasarkan harga beli tanah aktif V4; nilai seri pada Sulawesi mempertahankan `Palu` (indeks 13) sebelum `Kendari` (indeks 14).
- **Versi Kompatibilitas**: `BOARD_LAYOUT_VERSION = "batch03-v4-price-ordered"`, `ECONOMY_PROFILE_VERSION = "balanced-hard-v4"` (divalidasi oleh `validateBoardAndEconomyCompatibility`).

## 4. Profil Ekonomi Balanced Hard V4
- Modal awal: `Rp10.000.000` | Gaji START: `Rp1.000.000`
- Harga beli tanah aktif ($P$): 20% dari valuasi referensi pemilik (total 25 kota = `Rp22.996.000`)
- Tarif sewa (pembulatan half-up ke Rp1.000 terdekat, 1 kali pembulatan):
  - Tanah kosong: $P \times 9,68\%$ | Subsidi 1: $P \times 21,78\%$ | Subsidi 2: $P \times 38,72\%$ | OKB: $P \times 58,08\%$
- Biaya bangun Subsidi: $P \times 22\%$ | Upgrade OKB (putaran berikutnya): $P \times 33\%$
- Likuidasi sah aset: `50%` dari modal asli aset (`LIQUIDATION_RATE = 0.5`)
- Petak khusus: Pajak Tahunan `Rp500.000`/tanah, Parkiran Pungli `Rp500.000` (`PUNGLI_FEE = 500_000` di `src/config/economy.ts`, bebas jika memiliki properti `bandung` atau item `Bebas Parkir`; catatan: spesifikasi awal BATCH-03 mencantumkan `Rp1.000.000`), Tol `Rp500.000` (tanpa gaji START), Tilang `Rp500.000`, Jaminan Penjara `Rp1.500.000`.

## 5. Cakupan Gameplay & Kartu
- **Properti & Sewa**: Akuisisi atomik, sewa aktif, pengalihan sewa pemilik dipenjara ke negara, sewa negara, dan konversi properti ke Tol (`isConvertedTol`).
- **Pembangunan**: Kesempatan bangun hanya di `resolving_housing` setelah melewati START; maksimal 2 Subsidi; upgrade OKB hanya di putaran berikutnya (`builtSecondSubsidyAtLap < completedLaps`).
- **Kesulitan Finansial & Kebangkrutan**: Penagihan `pendingPayment`, likuidasi 50% bertahap (`house` / `property`), `DECLARE_BANKRUPTCY`, `eliminatedOrder`, `runnerUpId`, dan kemenangan negara bila semua pemain bangkrut.
- **Kartu**: **29 kartu Musibah** (23 baseline + 6 kartu tambahan #24–#29, resolusi 2-tahap lempar dadu 1d6 untuk 3 tingkat keparahan) + **42 kartu Takdir** (40 baseline + 2 kartu item tambahan #41 `Bebas Parkir` & #42 `Tiket Jalan Pintas`, resolusi probabilitas paritas 1d6, serta inventaris item perlindungan).
- **Perbaikan Independen Pemilik (`cefc50e`)**: Perbaikan UI fase pembangunan START (`resolving_housing`), pratinjau tujuan Gerbang Tol sebelum konfirmasi, overlay kartu bergaya solitaire dengan animasi flip/hasil, pengaturan volume & mute terpisah BGM/SFX, 25 landmark kota prosedural (termasuk Suro dan Boyo Surabaya), serta 24 figur pion 3D yang dapat dipilih di lobby.

## 6. Perubahan UI/UX & Visual 3D
- `src/components/TileInspector.vue` & `src/data/tileDetails.ts`: Menampilkan nomor petak (1-based & 0-based), badge `Konversi Tol`, harga V4, tarif sewa aktif, 4 level tarif sewa, biaya bangun Subsidi/OKB, serta data sekunder Valuasi Referensi (status verifikasi) & Harga Lama (Legacy).
- `src/components/AssetDrawer.vue`: Tombol persisten `Aset` di kanan bawah, drawer overlay responsif (default tertutup), pemilih pemain (mode read-only untuk pemain lain), saldo kas/tanah/bangunan, inventaris kartu, portofolio dikelompokkan per pulau sesuai papan baru, modal & estimasi likuidasi 50%, serta tombol `Fokus` kamera ke petak.
- `src/App.vue` & `src/style.css`: Panel aksi kontekstual ringkas untuk pembangunan START, Gerbang Tol, item perlindungan Musibah, penyelesaian utang/likuidasi/bangkrut, jaminan/lempar dadu Penjara, dan ringkasan akhir permainan.
- `src/components/GameBoard.vue`, `src/three/BoardObjects.ts`, `src/three/WniBoard3D.ts`: Penyelarasan `ISLAND_FOCUS_ORDER = [2, 3, 4, 0, 1]`, indikator 3D properti milik negara (`#1e3a5f`) dan konversi Tol (`#2e6ca4`), serta fokus kamera dari `AssetDrawer`.

## 7. Berkas Terdampak Utama
- `src/config/economy.ts`, `src/config/game.ts`
- `src/data/board.ts`, `src/data/properties.ts`, `src/data/properties-data.json`, `src/data/tileDetails.ts`, `src/data/destiny-cards.ts`, `src/data/disaster-cards.ts`
- `src/types/game.ts`, `src/types/multiplayer.ts`, `src/engine/GameEngine.ts`
- `src/composables/useGame.ts`, `src/composables/useMultiplayer.ts`, `server/src/services/game.service.ts`
- `src/components/TileInspector.vue`, `src/components/AssetDrawer.vue`, `src/components/GameBoard.vue`, `src/App.vue`, `src/style.css`
- `src/three/BoardObjects.ts`, `src/three/WniBoard3D.ts`
- `src/engine/__tests__/Batch03EconomyAndRules.test.ts`, `server/src/__tests__/game.socket.test.ts`, `scripts/econ-sim.ts`

## 8. Matriks Penerimaan (Expected vs Actual)
| Kriteria | Target | Aktual | Status |
|---|---|---|---|
| Pemetaan 45 petak & V4 dataset | Tepat B1–B5 | Terverifikasi unit test (`board.test.ts`, `Batch03EconomyAndRules.test.ts`) | **PASS** |
| Mekanisme Rulebook & Engine | Sewa, bangun, likuidasi, bangkrut, special tiles, 29 Musibah / 42 Takdir | Terverifikasi unit test (9 file, 67 test frontend + 4 test backend) | **PASS** |
| Property Inspector, Asset Drawer & Fitur Lanjutan | Informasi V4, portofolio, 25 landmark, 24 pion, kartu 2-tahap, pratinjau Tol, audio | Terverifikasi di browser (`1440×900`, `0` error konsol) | **PASS** |
| Multiplayer LAN (2 Sesi Browser) | Create/Join/Ready/Start/Roll/Sync | Terverifikasi via 2 tab Playwright (`Host Smoke` & `Guest Smoke`, room `8CZULZ`, `0` error konsol) | **PASS** |
| Gerbang Hak Distribusi Audio (`bgm-okegas.mp3`) | Izin redistribusi terverifikasi sebelum promosi ke `dev`/`main` | Berkas `public/audio/bgm-okegas.mp3` (`1.545.551` byte) berasal dari lagu komersial tanpa lisensi redistribusi | **BLOCKED** |
| Simulasi Ekonomi Headless (`scripts/econ-sim.ts`) | Validasi balans ekonomi | Hasil historis 4.000 seed (baseline 23/40 kartu) terdokumentasi; memiliki keterbatasan metodologis (cutoff 5.000 langkah, flag survival default optimistis, `shouldBuy()` tidak mengurangi harga beli) | **DEFERRED** |
| Kartu `bekasi`, `rumah`, metadata `stopwatch` | Menunggu klarifikasi rulebook | Ditandai aman tanpa mengarang tujuan/aturan | **PENDING_RULEBOOK** |
| Uji HP fisik, LAN fisik, Linux | Perangkat terpisah | Tidak tersedia di lingkungan uji Windows lokal | **NOT TESTED** |

## 9. Bukti Pengujian Otomatis & Browser
- **Validasi Terbaru (`dev-afif` @ `cefc50e`, BATCH-03-INT-01)**:
  - **Frontend**: `npm run test` → **9 file, 67 test PASS**; `npm run build` (`vue-tsc -b && vite build`) → **PASS**.
  - **Backend**: `npm --prefix server run typecheck` → **PASS**; `npm --prefix server run test` → **2 file, 4 test PASS**; `npm --prefix server run build` → **PASS**.
  - **Kebersihan Diff**: `git diff --check` → **PASS**.
  - **Browser Playwright**:
    - Single-player 5 pemain (`1440×900`, `/?autoStart=5`): papan 45 petak, HUD, dek Takdir (`42`) & Musibah (`29`), kontrol `Audio` (`BGM` 40% / `SFX` 75%), `TileInspector`, `AssetDrawer`, pembelian `Manokwari`, dan penarikan kartu Takdir (`Uang Ditemukan`) berjalan dengan `0` error konsol.
    - Multiplayer 2 tab (`Host Smoke` & `Guest Smoke`, room `8CZULZ`): pemilih 24 figur pion 3D, `Create Room`, `Join Room`, `Ready`, `Start Game`, `Lempar Dadu`, pembelian `Timika`, dan sinkronisasi state real-time ke Guest berjalan dengan `0` error konsol.
- **Catatan Historis Sebelumnya**: Validasi awal BATCH-03 mencatat 62 test frontend PASS sebelum penambahan kartu #24–#29 / #41–#42, 24 pion, 25 landmark, dan kontrol audio.

## 10. Simulasi Ekonomi Headless (`scripts/econ-sim.ts`) — Catatan Historis & Keterbatasan
> **Catatan Penting**: Angka di bawah merupakan hasil historis pada baseline 23 Musibah / 40 Takdir (sebelum penambahan kartu #24–#29 & #41–#42). Simulasi saat ini **memiliki keterbatasan metodologis** sehingga belum dapat dijadikan bukti final keseimbangan ekonomi: (1) batas `safetySteps < 5000` dapat menghentikan simulasi sebelum target ronde tercapai, (2) milestone survival `ongoingAt5Rounds` & `ongoingAt5Laps` memakai nilai default optimistis `true` jika belum teramati, dan (3) `shouldBuy()` tidak mengurangi harga beli sebenarnya (`actor.cash - 0`).

Data historis 1.000 seed deterministik per jumlah pemain (maks 150 ronde/permainan):
- **2 Pemain**: 5-Round Ongoing `100.0%` | 5-Lap Ongoing `100.0%` | Median Aktif@5Lap `2/2` | Rata-rata Ronde `142.8` | Selesai (Negara Menang) `115/1000` | Deadlock `0`
- **3 Pemain**: 5-Round Ongoing `100.0%` | 5-Lap Ongoing `100.0%` | Median Aktif@5Lap `3/3` | Rata-rata Ronde `147.5` | Selesai (Negara Menang) `60/1000` | Deadlock `0`
- **4 Pemain**: 5-Round Ongoing `100.0%` | 5-Lap Ongoing `100.0%` | Median Aktif@5Lap `4/4` | Rata-rata Ronde `147.6` | Selesai (Negara Menang) `53/1000` | Deadlock `0`
- **5 Pemain**: 5-Round Ongoing `100.0%` | 5-Lap Ongoing `100.0%` | Median Aktif@5Lap `5/5` | Rata-rata Ronde `128.5` | Selesai (Negara Menang) `45/1000` | Deadlock `0`

## 11. Performa & Lingkungan
- Disiplin *on-demand rendering* BATCH-02 tetap dipertahankan (`WniBoard3D.ts`), animasi efek tetap kosmetik tanpa memutasi `GameState`.

## 12. Cara Review / Uji Ulang
1. Jalankan `npm run test` dan `npm run build`
2. Jalankan `npm --prefix server run typecheck && npm --prefix server run test && npm --prefix server run build`
3. Jalankan `npx tsx scripts/econ-sim.ts`
4. Untuk uji manual browser: jalankan `npm --prefix server run start` dan `npm run dev`, lalu buka `http://localhost:5173/?autoStart=5` atau mode `Multiplayer LAN`.

## 13. Item `PENDING_RULEBOOK`, Provenance Audio & Keterbatasan
- **Provenance Audio & Blocker Integrasi**: `public/audio/bgm-okegas.mp3` (`1.545.551` byte, di-transcode dari berkas unggahan pengguna `DJ_TABRAK-TABRAK_MASUK_(Oke_Gas_2)_-_Richard_Jersey_(Official_Music_Video).mp3.mpeg`) adalah rekaman komersial tanpa bukti lisensi/izin redistribusi. Sesuai gerbang distribusi Phase D, riwayat commit `cefc50e` **tidak dipromosikan** ke `dev` maupun `main`.
- **Perbedaan Tarif Parkiran Pungli**: Implementasi aktif memakai `PUNGLI_FEE = 500_000` (konsisten dengan kartu Takdir #41 `Bebas Parkir`), berbeda dari dokumen spesifikasi awal BATCH-03 (`Rp1.000.000`) dan contoh tutorial di `docs/rulebook.md`.
- **Kartu Takdir #33 (`rumah`) & Kartu Musibah #22 (`bekasi`)**: Belum ada pemetaan petak resmi; ditangani aman sebagai efek tidak dipindahkan (`PENDING_RULEBOOK`).
- **Klasifikasi kartu `stopwatch` & kartu `Pembebasan Lahan` / `Tanah Longsor`**: Belum tersedia pada dataset JSON sumber saat ini (`PENDING_RULEBOOK`).
- **HP fisik, LAN fisik lintas perangkat, dan Linux**: `NOT TESTED`.

## 14. Status Git, Titik Rollback & Rekomendasi Langkah Berikutnya
- **Status Integrasi**: `BLOCKED` pada Phase D; `origin/dev`, `origin/main`, dan `origin/dev-ali` **tidak diubah**.
- **Referensi SHA Pra-Integrasi (Titik Rollback Aman)**:
  - `dev-afif` / `origin/dev-afif`: `cefc50e59fc6602fa48a6f6bb9a21573c8c7171e`
  - `dev` / `origin/dev`: `c320fc7d8507212a80aa112bbd18668fa92edcfd`
  - `origin/main`: `1d45104950fdafca80c31e5f64e9f231b794d0d9`
  - `dev-ali` / `origin/dev-ali`: `b2664e5c562dc4ab60ae32699292fb8446412ac9`
  - `merge-base (dev-afif, main)`: `c29406a9fb53b0ad1ce926729481570b4156fdc0`
- **Rekomendasi**:
  1. Ganti `public/audio/bgm-okegas.mp3` dengan musik berlisensi terbuka (CC0/CC-BY terverifikasi) atau komposisi orisinal/Web Audio API, atau buat cabang/PR integrasi bersih dari `c29406a` yang mengecualikan berkas audio tak berlisensi dari riwayat yang akan masuk ke `dev`/`main`.
  2. Konfirmasi nominal resmi `PUNGLI_FEE` (`Rp500.000` vs `Rp1.000.000`) dan putuskan status `PENDING_RULEBOOK` (`bekasi`, `rumah`, `stopwatch`).
