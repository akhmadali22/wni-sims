# BATCH-02 — Remediasi dan validasi akhir

Baseline `dcdc1fc`, branch `dev-afif`. Laporan ini menggabungkan hasil UAT awal dan pemeriksaan lanjutan. Baseline performa dijalankan dari arsip Git di direktori temporer dengan dependensi yang sama.

| Pemeriksaan | Expected | Actual |
|---|---|---|
| HUD dan viewport | Lima pemain serta aksi dapat dibaca dan diakses | **PASS** pada matriks sebelumnya dan 667×375 dengan lima nama panjang tanpa spasi serta saldo fixture Rp9.007.199.254.740.991. Inspektor Musibah terbuka lewat raycast, muat di viewport, dan bisa ditutup. Tombol Beli, Lewati dan Akhiri Giliran lolos pemeriksaan bounds dan hit-test. Pembelian dan pergantian giliran dieksekusi. |
| Orientasi | HP mendapatkan fallback yang dapat dilewati | **PASS** pada emulasi penolakan. Tablet dan desktop emulasi tidak memaksa fullscreen. Perangkat fisik **NOT TESTED**. |
| Dadu dan posisi | Keenam sisi sesuai nilai otoritatif dan reset menghentikan toss | **PASS** pada fixture Three.js browser. Normal muka yang menghadap atas setelah settle menghasilkan [1,6], [2,5], [3,4], [4,3], [5,2], [6,1]. Reset saat toss menyembunyikan kedua dadu dan menghentikan update. Dadu 1–1 menuju Petak 3 dari Start dan 2–1 menuju Petak 4. |
| Tata letak objek | Lima pion masuk petak dan menempati zona terpisah | **PASS** untuk sampel Start, Aceh, Medan, dan Surabaya. Jarak pusat minimum 0,440 pada Start dan 0,300 pada properti. Lima footprint pion berada di dalam petak sampel. Pada properti dengan dua rumah, pusat pion berada pada kedalaman −0,82 hingga −0,22, landmark +0,18, rumah +0,52, dan penanda +0,84. Pemeriksaan proyeksi visual seluruh landmark dan level bangunan belum dilakukan. |
| Lifecycle multiplayer | Reconnect memulihkan saldo, posisi, serta aksi dan scene bersih saat keluar | **PASS** untuk dua klien loopback. Tamu diputus saat toss lalu kembali melalui pemulihan sesi. HUD sama, pemain berikutnya bisa roll, dan keluar menghapus kanvas serta feedback. Pada skenario pembelian, kedua klien menampilkan satu debit Rp1.500.000. Setelah reload dan pemulihan sesi, saldo tetap sama dan debit lama tidak diputar ulang. Aksi Socket.IO mengirim broadcast dan ACK untuk state yang sama. Callback klien mengabaikan snapshot dengan revisi sama atau lebih lama. |
| Otomatis | Tes dan build frontend/backend lulus | **PASS**. Frontend 54 tes dan build. Backend typecheck, 4 tes dan build. `git diff --check` bersih. |

## Defek yang diperbaiki

- Strip lama memotong kartu kelima karena lebar minimum dan scrollbar tersembunyi. HUD sekarang reflow, dan popover kamera berada di bawah HUD. Orientasi HP ditentukan dari identitas browser dan input sentuh.
- Dadu sebelumnya langsung menetapkan muka akhir. Presentasi kini menahan pion sampai toss selesai, lalu bergerak mengikuti jalur dari state permainan. Feedback memakai transaksi otoritatif.
- Snapshot lama sebelumnya bisa mengganti state klien dan animasi tetap berjalan ketika socket putus. Klien kini menolak revisi mundur atau duplikat dan membatalkan animasi ketika koneksi terputus.
- Material privat pion yang dilepas sebelumnya tetap tertahan di registry hingga scene ditutup. Material kini dilepas saat pion dihapus. Geometri bersama tetap dipakai selama scene hidup.
- Shadow map sebelumnya dihitung ulang selama animasi. Shadow statis kini di-cache dan diperbarui saat keadaan properti berubah. Pion serta dadu bergerak tidak masuk pass shadow agar tidak meninggalkan bayangan lama.

## Performa

Dua pengulangan per versi pada browser Windows yang sama, 1440×900, lima pemain di Start dan roll 1–1. Frame dihitung hanya bila menjalankan panggilan draw WebGL, sehingga interval ini menunjukkan pekerjaan yang disubmit, bukan pengukuran waktu GPU atau FPS yang ditampilkan layar.

| Metrik | dcdc1fc | BATCH-02 akhir |
|---|---:|---:|
| Frame dengan draw saat idle sebelum/sesudah | 0 / 0 | 0 / 0 |
| Median draw per frame aktif | 350 | 391 |
| Median / p95 interval frame aktif | 7,0 / 7,1 ms | 7,0 / 7,1 ms |
| Durasi rentang frame aktif | 599 ms | 1.051–1.052 ms |
| Frame aktif per pengulangan | 87 | 151 |

Sebelum cache shadow, BATCH-02 mencatat 760 draw median per frame. Durasi dan total draw BATCH-02 masih lebih tinggi daripada baseline karena menambahkan toss. Biaya per frame turun sekitar 49% dibanding BATCH-02 sebelum perbaikan dan sekitar 12% lebih tinggi daripada baseline.

## Bukti dan cara UAT

[Sebelum](batch-02-evidence/batch02-before.png) · [Sesudah](batch-02-evidence/batch02-after.png) · [667×375, lima pion di properti](batch-02-evidence/batch02-phone-property.png) · [Dadu melayang](batch-02-evidence/batch02-dice-flight.png) · [Dadu berhenti](batch-02-evidence/batch02-dice-settled.png). Gambar ini merekam remediasi awal sebelum optimisasi shadow statis.

Jalankan `npm run dev`, buka `/?autoStart=5&tile=1` pada 667×375, buka detail petak, lalu periksa roll dan opsi properti. Untuk UAT multiplayer, jalankan `npm --prefix server run dev`, masuk dengan dua profil browser dan coba reconnect saat toss atau setelah pembelian.

**Verdict: siap UAT pemilik dengan catatan cakupan.** Skenario pembayaran, pemulihan sesi, release scene, dan panel yang disebutkan di atas terverifikasi. Tampilan giliran penjara serta akhir permainan pada 667×375 belum diuji di browser. Orientasi fisik, Linux, dan LAN fisik **NOT TESTED**. Efek untuk mekanik yang belum tersedia **DEFERRED**.

## Git

HEAD `dcdc1fc`. Terdapat file tracked yang dimodifikasi secara unstaged. Engine, data papan dan properti, backend, manifest, serta lockfile tidak berubah. Tidak ada staging, commit, atau push.

---

## Pembaruan Lanjutan — Interior Pulau Membulat & Ekosistem Hidup

Area tengah papan yang sebelumnya datar diperbarui melalui `buildOrganicIslandInterior` (`src/three/BoardGeometry.ts`) dengan batas daratan membulat (`r <= 6.18`, menjaga jarak aman dari tepi dalam 45 petak `6.44`) agar tidak mengganggu lintasan, pion, maupun penanda properti.

- **Komposisi Alam & Buatan:** Pegunungan berujung kabut dengan air terjun dan sungai berjembatan kayu menuju danau 3 lobus bertepian pasir, bukit landai berkontur, hutan tropis & bebatuan via `THREE.InstancedMesh` (3 *draw call* instanced), kampung Nusantara dengan jalan desa, sawah terasering di sisi tenggara dan barat daya, serta Alun-Alun tengah datar khusus untuk pendaratan dadu 3D.
- **Animasi Ambien & Kontrol Performa:** Ditambahkan perahu danau dan 3 awan tipis melayang tinggi di atas kepulauan melengkapi perahu laut, burung, dan riak air. Kontrol **Ambien Aktif / Mati** ditambahkan di popover **Kamera 3D** (`setAmbientEnabled` pada `WniBoard3D` & `BoardObjectsManager`); saat dimatikan (atau saat `prefers-reduced-motion` / tab tersembunyi), panggilan *draw* saat *idle* kembali menjadi **0** (`idleDrawCallsWithAmbientDisabled: 0`).
- **Tampilan Full-Screen:** `html, body, #app` di `src/style.css` dipastikan `width: 100%` dan terverifikasi penuh pada `1920×1080` serta `1440×900` tanpa area kosong di sisi kanan.
