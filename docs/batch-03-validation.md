# Laporan Validasi BATCH-03 — Ekonomi Survival Terintegrasi, Papan Terurut Harga, UX Properti & Aturan Resmi

## 1. Ringkasan Eksekutif & Putusan
- **Status Akhir**: **PASS (dengan catatan `PENDING_RULEBOOK` pada 2 kartu destinasi tidak terpetakan & metadata stopwatch)**
- **Ringkasan**: Seluruh fondasi papan kanonik baru (45 petak, progresi **Papua → Sulawesi → Kalimantan → Sumatra → Jawa → Start**, indeks 0–44), profil ekonomi **Balanced Hard V4** (`src/config/economy.ts`, total valuasi tanah aktif Rp22.996.000), mekanisme `GameEngine` (pembelian, sewa & pengalihan penjara/negara, pembangunan bertahap Subsidi/OKB, likuidasi 50%, kebangkrutan, petak khusus, kartu Musibah/Takdir), UI `TileInspector` + `AssetDrawer` + aksi kontekstual, sinkronisasi multiplayer LAN, serta simulasi headless 4.000 permainan (0 deadlock) telah diimplementasikan dan diverifikasi.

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
- Petak khusus: Pajak Tahunan `Rp500.000`/tanah, Parkiran Pungli `Rp1.000.000` (bebas jika memiliki properti `bandung` berdasarkan `propertyId`), Tol `Rp500.000` (tanpa gaji START), Tilang `Rp500.000`, Jaminan Penjara `Rp1.500.000`.

## 5. Cakupan Gameplay & Kartu
- **Properti & Sewa**: Akuisisi atomik, sewa aktif, pengalihan sewa pemilik dipenjara ke negara, sewa negara, dan konversi properti ke Tol (`isConvertedTol`).
- **Pembangunan**: Kesempatan bangun hanya di `resolving_housing` setelah melewati START; maksimal 2 Subsidi; upgrade OKB hanya di putaran berikutnya (`builtSecondSubsidyAtLap < completedLaps`).
- **Kesulitan Finansial & Kebangkrutan**: Penagihan `pendingPayment`, likuidasi 50% bertahap (`house` / `property`), `DECLARE_BANKRUPTCY`, `eliminatedOrder`, `runnerUpId`, dan kemenangan negara bila semua pemain bangkrut.
- **Kartu**: 23 kartu Musibah (3 tingkat keparahan 1d6) + 40 kartu Takdir (paritas & inventaris item perlindungan).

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
| Mekanisme Rulebook & Engine | Sewa, bangun, likuidasi, bangkrut, special tiles | Terverifikasi unit test (9 file, 62 test) | **PASS** |
| Property Inspector & Asset Drawer | Informasi V4, referensi, portofolio kanan bawah | Terverifikasi di browser (`1440×900`, `844×390`) | **PASS** |
| Multiplayer LAN (2 Sesi Browser) | Create/Join/Start/Roll/Sync/Reconnect | Terverifikasi via 2 tab Playwright + server lokal (`0` error konsol) | **PASS** |
| Simulasi Ekonomi Headless | >=95% aktif di 5 ronde, 0 deadlock | 100% aktif di 5 ronde & 5 lap (2–5 pemain, 1.000 seed/grup), 0 deadlock | **PASS** |
| Kartu `bekasi`, `rumah`, metadata `stopwatch` | Menunggu klarifikasi rulebook | Ditandai aman tanpa mengarang tujuan/aturan | **PENDING_RULEBOOK** |
| Uji HP fisik, LAN fisik, Linux | Perangkat terpisah | Tidak tersedia di lingkungan uji Windows lokal | **NOT TESTED** |

## 9. Bukti Pengujian Otomatis & Browser
- **Frontend**: `npm run test` → 9 file, 62 test **PASS**; `npm run build` → **PASS**.
- **Backend**: `npm --prefix server run typecheck` → **PASS**; `npm --prefix server run test` → 2 file, 4 test **PASS**; `npm --prefix server run build` → **PASS**.
- **Browser Playwright**:
  - Single-player 5 pemain (`1440×900` & `844×390` mobile landscape): papan, HUD, `TileInspector`, `AssetDrawer`, pembelian `Jayapura`, dan notifikasi event berjalan dengan `0` error konsol.
  - Multiplayer 2 tab (`HostAndi` & `GuestBudi` pada room `V5KCMS`): `Create Room`, `Join Room`, `Ready`, `Start Game`, `Lempar Dadu`, sinkronisasi posisi (`Petak 7`), dan `reload` reconnect berjalan dengan `0` error konsol.

## 10. Simulasi Ekonomi Headless (`scripts/econ-sim.ts`)
Dijalankan 1.000 seed deterministik per jumlah pemain (maks 150 ronde/permainan):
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

## 13. Item `PENDING_RULEBOOK` & Keterbatasan
- **Kartu Takdir #33 (`rumah`) & Kartu Musibah #22 (`bekasi`)**: Belum ada pemetaan petak resmi; ditangani aman sebagai efek tidak dipindahkan (`PENDING_RULEBOOK`).
- **Klasifikasi kartu `stopwatch` & kartu `Pembebasan Lahan` / `Tanah Longsor`**: Belum tersedia pada dataset JSON sumber saat ini (`PENDING_RULEBOOK`).
- **HP fisik, LAN fisik lintas perangkat, dan Linux**: `NOT TESTED`.

## 14. Status Git & Rekomendasi Langkah Berikutnya
- Perubahan tetap lokal pada branch `dev-afif` (belum di-commit atau push).
- Rekomendasi: Tinjau diff lokal (`git status` / `git diff`) dan putuskan klarifikasi `PENDING_RULEBOOK` sebelum commit/push.
