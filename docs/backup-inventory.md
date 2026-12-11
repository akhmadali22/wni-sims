# Inventaris Backup & Arsip (`docs/backup-inventory.md`)

Dokumen ini menginventarisasi seluruh direktori dan berkas cadangan/arsip yang ditemukan di repository `/opt/KERJAAN/GPT/wni-sims` pada commit `8dcaf97ba303557bc67a9fb73fc1b6f962211c8d`.

> **Kebijakan `BASE-02`:** Tidak ada berkas atau direktori backup/arsip yang dihapus, dipindahkan, diganti nama, atau ditimpa dalam tugas ini. Semua item yang memerlukan keputusan penghapusan/pengarsipan membutuhkan persetujuan eksplisit pemilik repository.

## Daftar Item Backup & Arsip

| ItemPath | Type | Apparent purpose | Reference/use evidence | Recommendation |
| :--- | :--- | :--- | :--- | :--- |
| `.backup/board-layout-20261019-160920/` | Direktori (berisi `board.ts`, `GameBoard.vue`, `game.ts`) | Snapshot cadangan tata letak papan dan tipe awal (`2026-10-19 16:09:20`). | Tidak diimpor atau direferensikan oleh `src/`, `server/`, `package.json`, maupun `tsconfig*.json`. | `SAFE_TO_ARCHIVE_AFTER_APPROVAL` |
| `.backup/board-fix-20261019-160959/` | Direktori (berisi `board.ts`, `GameBoard.vue`, `game.ts`) | Snapshot cadangan perbaikan papan awal (`2026-10-19 16:09:59`). | Tidak diimpor atau direferensikan oleh kode sumber aktif maupun konfigurasi build/test. | `SAFE_TO_ARCHIVE_AFTER_APPROVAL` |
| `backups/board-debug-20261019-161131/` | Direktori (berisi `board.ts`, `GameBoard.vue`) | Snapshot debug papan (`2026-10-19 16:11:31`). | Tidak diimpor atau direferensikan oleh kode sumber aktif maupun konfigurasi build/test. | `SAFE_TO_ARCHIVE_AFTER_APPROVAL` |
| `backups/gameboard-fix-20261019-161412/` | Direktori (berisi `board.ts`, `GameBoard.vue`) | Snapshot perbaikan `GameBoard` (`2026-10-19 16:14:12`). | Tidak diimpor atau direferensikan oleh kode sumber aktif maupun konfigurasi build/test. | `SAFE_TO_ARCHIVE_AFTER_APPROVAL` |
| `backups/island-order-20261019-161720/` | Direktori (berisi `board.ts`, `GameBoard.vue`) | Snapshot urutan pulau pada papan (`2026-10-19 16:17:20`). | Tidak diimpor atau direferensikan oleh kode sumber aktif maupun konfigurasi build/test. | `SAFE_TO_ARCHIVE_AFTER_APPROVAL` |
| `backups/island-mapping-20261019-162031/` | Direktori (berisi `board.ts`, `GameBoard.vue`) | Snapshot pemetaan pulau (`2026-10-19 16:20:31`). | Tidak diimpor atau direferensikan oleh kode sumber aktif maupun konfigurasi build/test. | `SAFE_TO_ARCHIVE_AFTER_APPROVAL` |
| `backups/island-mapping-20261019-162230/` | Direktori (berisi `board.ts`, `GameBoard.vue`) | Snapshot pemetaan pulau lanjutan (`2026-10-19 16:22:30`). | Tidak diimpor atau direferensikan oleh kode sumber aktif maupun konfigurasi build/test. | `SAFE_TO_ARCHIVE_AFTER_APPROVAL` |
| `backups/connected-tiles-20261019-162419/` | Direktori (berisi `GameBoard.vue`) | Snapshot petak terhubung (`2026-10-19 16:24:19`). | Tidak diimpor atau direferensikan oleh kode sumber aktif maupun konfigurasi build/test. | `SAFE_TO_ARCHIVE_AFTER_APPROVAL` |
| `backups/pentagon-layout-20261019-163135/` | Direktori (berisi `board.ts`, `GameBoard.vue`) | Snapshot tata letak pentagon (`2026-10-19 16:31:35`). | Tidak diimpor atau direferensikan oleh kode sumber aktif maupun konfigurasi build/test. | `SAFE_TO_ARCHIVE_AFTER_APPROVAL` |
| `backups/pentagon-layout-20261019-164531/` | Direktori (berisi `board.ts`, `GameBoard.vue`) | Snapshot tata letak pentagon lanjutan (`2026-10-19 16:45:31`). | Tidak diimpor atau direferensikan oleh kode sumber aktif maupun konfigurasi build/test. | `SAFE_TO_ARCHIVE_AFTER_APPROVAL` |
| `backups/pentagon-refinement-20261019-164658/` | Direktori (berisi `GameBoard.vue`) | Snapshot penyempurnaan pentagon (`2026-10-19 16:46:58`). | Tidak diimpor atau direferensikan oleh kode sumber aktif maupun konfigurasi build/test. | `SAFE_TO_ARCHIVE_AFTER_APPROVAL` |
| `backups/tile-layout-inspection-20261019-164909/` | Direktori (berisi `GameBoard.vue`) | Snapshot inspeksi tata letak petak (`2026-10-19 16:49:09`). | Tidak diimpor atau direferensikan oleh kode sumber aktif maupun konfigurasi build/test. | `SAFE_TO_ARCHIVE_AFTER_APPROVAL` |
| `backups/board-track-20261019-165132/` | Direktori (berisi `GameBoard.vue`) | Snapshot jalur papan (`2026-10-19 16:51:32`). | Tidak diimpor atau direferensikan oleh kode sumber aktif maupun konfigurasi build/test. | `SAFE_TO_ARCHIVE_AFTER_APPROVAL` |
| `backups/board-track-20261019-165140/` | Direktori (berisi `GameBoard.vue`) | Snapshot jalur papan (`2026-10-19 16:51:40`). | Tidak diimpor atau direferensikan oleh kode sumber aktif maupun konfigurasi build/test. | `SAFE_TO_ARCHIVE_AFTER_APPROVAL` |
| `backups/board-track-repair-20261019-165303/` | Direktori (berisi `GameBoard.vue`) | Snapshot perbaikan jalur papan (`2026-10-19 16:53:03`). | Tidak diimpor atau direferensikan oleh kode sumber aktif maupun konfigurasi build/test. | `SAFE_TO_ARCHIVE_AFTER_APPROVAL` |
| `backups/board-geometry-20261019-165719/` | Direktori (berisi `GameBoard.vue`) | Snapshot geometri papan (`2026-10-19 16:57:19`). | Tidak diimpor atau direferensikan oleh kode sumber aktif maupun konfigurasi build/test. | `SAFE_TO_ARCHIVE_AFTER_APPROVAL` |
| `backups/board-geometry-20261019-165724/` | Direktori (berisi `GameBoard.vue`) | Snapshot geometri papan (`2026-10-19 16:57:24`). | Tidak diimpor atau direferensikan oleh kode sumber aktif maupun konfigurasi build/test. | `SAFE_TO_ARCHIVE_AFTER_APPROVAL` |
| `src/components/GameBoard.vue.backup-20261019-173548` | Berkas cadangan | Salinan cadangan `GameBoard.vue` (`2026-10-19 17:35:48`). | Tidak diimpor oleh kode aktif; berada di bawah `src/components/`. | `SAFE_TO_ARCHIVE_AFTER_APPROVAL` |
| `src/components/GameBoard.vue.backup-20261019-174830` | Berkas cadangan | Salinan cadangan `GameBoard.vue` (`2026-10-19 17:48:30`). | Tidak diimpor oleh kode aktif; berada di bawah `src/components/`. | `SAFE_TO_ARCHIVE_AFTER_APPROVAL` |
| `src/components/GameBoard.vue.before-restore-20261019-175136` | Berkas cadangan | Salinan sebelum restorasi `GameBoard.vue` (`2026-10-19 17:51:36`). | Tidak diimpor oleh kode aktif; berada di bawah `src/components/`. | `SAFE_TO_ARCHIVE_AFTER_APPROVAL` |
| `src/components/GameBoard.vue.backup-20261019-175733` | Berkas cadangan | Salinan cadangan `GameBoard.vue` (`2026-10-19 17:57:33`). | Tidak diimpor oleh kode aktif; berada di bawah `src/components/`. | `SAFE_TO_ARCHIVE_AFTER_APPROVAL` |

## Keputusan yang Diperlukan dari Pemilik Repository

Sebelum dilakukan penghapusan atau pemindahan arsip dari working tree maupun riwayat Git:

1. **Penghapusan/Pemindahan Folder Snapshot:** Putuskan apakah seluruh folder di `.backup/` dan `backups/` dapat dihapus dari repository atau dipindahkan ke penyimpanan arsip eksternal.
2. **Pembersihan File Cadangan di `src/components/`:** Putuskan apakah empat berkas `GameBoard.vue.backup-*` dan `GameBoard.vue.before-restore-*` dapat dihapus atau dipertahankan sebagai arsip lokal.
