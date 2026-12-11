# Register Sumber Rulebook & Referensi Gameplay (`docs/rulebook-source-register.md`)

**Task ID:** `RULE-01`  
**Repository:** `/opt/KERJAAN/GPT/wni-sims` (`https://github.com/akhmadali22/wni-sims.git`)  
**Baseline Git:** `main...origin/main` (direkonsiliasi pada `2026-12-11` berdasarkan status repository saat `RULE-01` dijalankan)  
**Prinsip Inti:** *No verified source, no invented rule.*

---

## Ringkasan Ketersediaan Sumber & Identifikasi Edisi

1. **Tidak ada rulebook cetak resmi, dokumen PDF/pindaian aturan resmi, atau buku panduan resmi yang ditemukan di repository.** Pencarian di `/opt/KERJAAN/GPT/wni-sims` (termasuk `docs/`, `design_asset/`, dan `src/data/`) hanya menemukan dokumentasi internal proyek, prototipe 3D HTML (`design_asset/wni-simulator-3d_v1_0_0.html`), dataset harga/properti (`src/data/properties-data.json`), dataset kartu Takdir/Musibah (`src/data/destiny-cards.json`, `src/data/disaster-cards.json`), serta komentar transkripsi visual foto papan fisik pada `src/data/board.ts` yang seluruh entri petak non-sudutnya masih ditandai `verified: false`.
2. **Identifikasi Edisi / Versi:**
   * **Edisi / Versi Runtime & Dataset:** `schemaVersion: 1` pada `GameState` (`src/types/game.ts` & `src/engine/GameEngine.ts`), `wni-sims-server@0.1.0` (`server/package.json`), serta prototipe 3D `wni-simulator-3d_v1_0_0.html` (`design_asset/`).
   * **Nomor Edisi / Tanggal Terbit Rulebook Resmi:** **Tidak tersedia / tidak teridentifikasi** (`PENDING_RULEBOOK`). Terdapat potensi perbedaan antara transkripsi papan 45 petak (`board.ts`, 25 properti kota di 5 pulau dengan 8 petak sisi per pulau dan 5 sudut) dan daftar 25 entri kota pada `properties-data.json` (misalnya `Batam` di `board.ts` vs `IKN` di `properties-data.json`, serta `Lampung` vs `Solo` / `Jakarta`), serta penamaan sudut `Start` (`board.ts`) vs `Mulai` (`wni-simulator-3d_v1_0_0.html`). Perbedaan ini dicatat apa adanya tanpa menggabungkannya sebagai fakta aturan yang sudah diverifikasi.

---

## Klasifikasi Status Kredibilitas Sumber

* `OFFICIAL_VERIFIED`: Didukung sumber resmi dengan provenance yang jelas dan terverifikasi. *(Belum ada untuk rulebook cetak/resmi).*
* `OFFICIAL_UNVERIFIED_EDITION`: Berasal dari materi proyek/aset yang terkait tetapi edisi atau otoritas aturannya belum diverifikasi secara resmi.
* `SECONDARY_REFERENCE`: Referensi pendukung sekunder (bukan sumber utama aturan).
* `USER_APPROVED_DECISION`: Keputusan produk yang disetujui secara eksplisit oleh pemilik proyek/pengguna.
* `INTERNAL_IMPLEMENTATION_REFERENCE`: Bukti kode/dokumentasi internal repository (menunjukkan implementasi atau asumsi desain, bukan bukti otomatis aturan resmi).
* `UNVERIFIED_REFERENCE`: Referensi tanpa bukti otoritas atau belum terverifikasi.

---

## Inventaris Sumber (`SRC-01` s.d. `SRC-12`)

| Source ID | Judul Dokumen / Materi | Penerbit / Instansi | Edisi / Versi | Tanggal | Jenis Sumber | Lokasi / Referensi | Bagian / Kartu / Baris | Status Verifikasi | Catatan Keaslian & Keterbatasan |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `SRC-01` | `README.md` | Internal Repository (`wni-sims`) | Direkonsiliasi `BASE-02` (`8dcaf97...`) | `2026-12-11` (direkonsiliasi) | Dokumentasi internal | `/opt/KERJAAN/GPT/wni-sims/README.md` | Seluruh bagian | `INTERNAL_IMPLEMENTATION_REFERENCE` | Merangkum status `IMPLEMENTED`, `PARTIALLY_IMPLEMENTED`, `PROVISIONAL`, `PENDING_RULEBOOK`, dan `NOT_VERIFIED`; bukan rulebook resmi. |
| `SRC-02` | `docs/gameplay-foundation.md` | Internal Repository (`wni-sims`) | Direkonsiliasi `BASE-02` (`8dcaf97...`) | `2026-12-11` (direkonsiliasi) | Dokumentasi internal | `/opt/KERJAAN/GPT/wni-sims/docs/gameplay-foundation.md` | Seluruh bagian | `INTERNAL_IMPLEMENTATION_REFERENCE` | Merekonsiliasi kontrak `GameEngine.ts` dan data; menegaskan flag `verified: false` dan `PENDING_RULEBOOK` bukan bukti aturan resmi. |
| `SRC-03` | `docs/architecture-overview.md` | Internal Repository (`wni-sims`) | Direkonsiliasi `BASE-02` (`8dcaf97...`) | `2026-12-11` (direkonsiliasi) | Dokumentasi internal | `/opt/KERJAAN/GPT/wni-sims/docs/architecture-overview.md` | Seluruh bagian | `INTERNAL_IMPLEMENTATION_REFERENCE` | Menjelaskan arsitektur lapisan frontend, backend LAN, dan engine; bukan sumber aturan permainan. |
| `SRC-04` | `design_asset/wni-simulator-3d_v1_0_0.html` | Prototipe Desain (`wni-sims`) | `v1_0_0` (Three.js `r128` di HTML) | Tidak tercantum | Prototipe visual 3D | `/opt/KERJAAN/GPT/wni-sims/design_asset/wni-simulator-3d_v1_0_0.html` | Seluruh skrip & markup | `OFFICIAL_UNVERIFIED_EDITION` | Referensi visual papan pentagon 3D, 5 pulau, sudut (`Mulai`, `Penjara`, `Pajak Tahunan`, `Pengadilan`, `Parkiran Pungli`), petak sisi, dan landmark 3D; bukan rulebook resmi. |
| `SRC-05` | `src/config/game.ts` & `src/types/game.ts` | Internal Repository (`wni-sims`) | `schemaVersion: 1` | Tidak tercantum | Konfigurasi & kontrak tipe | `/opt/KERJAAN/GPT/wni-sims/src/config/game.ts`, `src/types/game.ts` | Konstanta & interface `GameState`/`GameAction` | `INTERNAL_IMPLEMENTATION_REFERENCE` | Menetapkan `MIN_PLAYERS = 2`, `MAX_PLAYERS = 5`, `DEFAULT_INITIAL_CASH = 10_000_000`, serta tipe fase/aksi/transaksi. |
| `SRC-06` | `src/engine/GameEngine.ts` | Internal Repository (`wni-sims`) | `schemaVersion: 1` | Tidak tercantum | Mesin logika kode | `/opt/KERJAAN/GPT/wni-sims/src/engine/GameEngine.ts` | `START_SALARY`, `createInitialState`, `applyFinancialTransaction`, `dispatchGameAction` | `INTERNAL_IMPLEMENTATION_REFERENCE` | Membuktikan implementasi runtime saat ini (`START_SALARY = 1_000_000`, fase turn, pembelian properti, sewa); bukan bukti otomatis aturan rulebook resmi. |
| `SRC-07` | `src/data/board.ts` & `src/data/landmarks.ts` | Internal Repository (`wni-sims`) | Provisional 45-tile (`PROVISIONAL_BOARD_SIZE = 45`) | Tidak tercantum | Data konfigurasi papan | `/opt/KERJAAN/GPT/wni-sims/src/data/board.ts`, `landmarks.ts` | `ISLANDS`, `CORNERS`, `IMAGE_REFERENCE_LAYOUT`, `board` | `OFFICIAL_UNVERIFIED_EDITION` | Komentar menyatakan transkripsi visual foto papan fisik; 5 sudut bertanda `verified: true`, 40 petak sisi bertanda `verified: false`. |
| `SRC-08` | `src/data/properties.ts` & `src/data/properties-data.json` | Internal Repository (`wni-sims`) | Dataset simulasi 25 kota | Tidak tercantum | Dataset properti | `/opt/KERJAAN/GPT/wni-sims/src/data/properties.ts`, `properties-data.json` | Seluruh 25 entri kota | `UNVERIFIED_REFERENCE` | Seluruh entri di `properties.ts` eksplisit memiliki `verified: false` dan komentar menyatakan nilai masih simulasi/belum diverifikasi rulebook. |
| `SRC-09` | `src/data/destiny-cards.ts`, `destiny-cards.json` & `card-schema.ts` | Internal Repository (`wni-sims`) | Koleksi 40 kartu (`reference: "PENDING_RULEBOOK"`) | Tidak tercantum | Dataset kartu Takdir | `/opt/KERJAAN/GPT/wni-sims/src/data/destiny-cards.ts`, `destiny-cards.json` | Kartu `id` `1` s.d. `40` | `UNVERIFIED_REFERENCE` | Lulus validasi skema (`SCHEMA_VALIDATED`), tetapi `reference: "PENDING_RULEBOOK"`; belum terverifikasi terhadap rulebook resmi. |
| `SRC-10` | `src/data/disaster-cards.ts`, `disaster-cards.json` & `card-schema.ts` | Internal Repository (`wni-sims`) | Koleksi 23 kartu (`reference: "PENDING_RULEBOOK"`) | Tidak tercantum | Dataset kartu Musibah | `/opt/KERJAAN/GPT/wni-sims/src/data/disaster-cards.ts`, `disaster-cards.json` | Kartu `id` `1` s.d. `23` (`ringan`, `sedang`, `brutal`) | `UNVERIFIED_REFERENCE` | Lulus validasi skema (`SCHEMA_VALIDATED`), tetapi `reference: "PENDING_RULEBOOK"`; belum terverifikasi terhadap rulebook resmi. |
| `SRC-11` | `src/animation/pawnMovement.ts` & `src/composables/useGame.ts` | Internal Repository (`wni-sims`) | Implementasi saat ini | Tidak tercantum | Animasi & orkestrator UI | `/opt/KERJAAN/GPT/wni-sims/src/animation/pawnMovement.ts`, `useGame.ts` | `DEFAULT_HOP_DURATION_MS = 180`, `buildMovementPath`, `throwDice` | `INTERNAL_IMPLEMENTATION_REFERENCE` | Mengatur jalur gerak antarpeta dan animasi hop UI (`180 ms`); bukan aturan resmi papan. |
| `SRC-12` | `server/src/services/game.service.ts` & `src/composables/useMultiplayer.ts` | Internal Repository (`wni-sims`) | `wni-sims-server@0.1.0` | Tidak tercantum | Layanan multiplayer LAN | `/opt/KERJAAN/GPT/wni-sims/server/src/services/game.service.ts`, `useMultiplayer.ts` | `GameService.processPlayerAction`, `ROLL_DICE` server-authoritative | `INTERNAL_IMPLEMENTATION_REFERENCE` | Menjalankan `GameEngine.ts` di sisi server LAN; tidak menambah bukti aturan rulebook resmi. |

---

## Perbedaan Edisi / Referensi yang Teridentifikasi

* **Jumlah & Komposisi Petak (`SRC-04` vs `SRC-07`):** Keduanya menggambarkan papan pentagon **45 petak** (`5` sudut + `5 sisi × 8 petak = 40 petak sisi`), namun label sudut indeks `0` (`vertex 2`) tertulis `"Start"` pada `board.ts` (`SRC-07`) dan `"Mulai"` pada prototipe HTML (`SRC-04`).
* **Daftar Kota Properti (`SRC-07` vs `SRC-08`):** `board.ts` (`SRC-07`) memuat 25 petak bertipe `"property"` (termasuk `Batam` di Sumatra dan `Lampung` di Sumatra), sedangkan `properties-data.json` (`SRC-08`) memuat 25 entri kota (termasuk `IKN` di Kalimantan dan `Solo` di Jawa, tanpa `Batam` atau `Lampung`).
* **Status Verifikasi Data (`SRC-07`, `SRC-08`, `SRC-09`, `SRC-10`):** Seluruh petak sisi di `board.ts`, seluruh 25 harga/sewa/biaya bangunan di `properties.ts`, dan seluruh 63 kartu (40 Takdir + 23 Musibah) belum memiliki verifikasi rulebook resmi (`verified: false` / `PENDING_RULEBOOK`).

---

## Referensi Resmi yang Hilang / Diperlukan

1. **Rulebook / Buku Aturan Resmi WNI Simulator** (edisi cetak, PDF, atau panduan resmi pemilik/penerbit) untuk memverifikasi alur giliran, dadu kembar, gaji `Start`, penjara, pajak/denda/tol/tilang/pungli/pengadilan, pengembangan bangunan, likuidasi, kebangkrutan, dan syarat kemenangan.
2. **Kartu Properti & Peta Papan Resmi** yang cocok dengan edisi permainan untuk merekonsiliasi daftar 25 kota, harga tanah, biaya bangunan Subsidi/OKB, tarif sewa, serta posisi petak khusus/kartu.
3. **Panduan Resmi Efek Kartu Takdir & Musibah** untuk mengonfirmasi pemetaan string tujuan kartu (misalnya `"parkiran"`, `"rumah"`, `"penjara"`, `"pengadilan"`, `"parkiran_pungli"`, `"bekasi"`) ke indeks petak papan serta aturan `seize_property`, `protect_from_disaster`, dan fallback pembayaran.
4. **Keputusan Pemilik Produk (`USER_APPROVED_DECISION`)** untuk setiap mekanik yang belum tercantum atau masih berbeda antar-referensi sebelum penguncian aturan implementasi lanjutan.
