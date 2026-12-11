# Spesifikasi Gameplay WNI Simulator (`docs/gameplay-specification.md`)

**Task ID:** `RULE-01`  
**Repository:** `/opt/KERJAAN/GPT/wni-sims`  
**Prinsip Inti:** *No verified source, no invented rule.* Implementasi kode saat ini (`GameEngine.ts`, `src/data/`, dan modul UI/jaringan) dicatat sebagai bukti implementasi/data internal, **bukan** bukti otomatis aturan rulebook resmi.

---

## Ringkasan Gameplay & Batas Verifikasi

WNI Simulator memodelkan permainan papan berbasis giliran dengan `2` hingga `5` pemain (`MIN_PLAYERS = 2`, `MAX_PLAYERS = 5` di `src/config/game.ts`, `SRC-05`) dan modal awal bawaan `Rp10.000.000` (`DEFAULT_INITIAL_CASH = 10_000_000` di `src/config/game.ts`, `SRC-05`) di atas papan pentagon **45 petak** (`index 0..44`) yang melingkari lima pulau (**Sumatra**, **Kalimantan**, **Sulawesi**, **Papua**, **Jawa**) (`src/data/board.ts`, `SRC-07`).

**Status keseluruhan aturan resmi:** **Tidak ada rulebook resmi yang tersedia di repository** (`docs/rulebook-source-register.md`). Oleh karena itu, tidak ada aturan gameplay yang berstatus `VERIFIED` dari rulebook cetak/resmi; seluruh aturan dicatat sebagai `PARTIALLY_VERIFIED`, `CONFLICTING`, atau `PENDING_RULEBOOK` sesuai bukti aktual.

---

## 1. Mekanika Papan & Petak (`5.1`)

Papan pada `src/data/board.ts` (`SRC-07`) terdiri atas `45` petak (`PROVISIONAL_BOARD_SIZE = 45`): `5` petak sudut (`CORNERS`, ditandai `verified: true` pada definisi sudut) dan `40` petak sisi (`8` petak per sisi pada `5` pulau, ditandai `verified: false`).

| Kategori / Jenis Petak | Indeks / Kemunculan di `board.ts` (`SRC-07`) | Kondisi Pemicu | Aksi Pemain & Alur Engine | Konsekuensi Keuangan & Perubahan State | Pergerakan Giliran & Pengecualian | Status & Catatan |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Petak Awal / Start** | `index: 0` (`vertex: 2`, `type: "start"`); `Mulai` pada prototipe (`SRC-04`) | Pemain mulai di indeks `0` (`createInitialState`) atau melewati/menyelesaikan putaran (`completedLaps > 0`) | `applyMovement` (`GameEngine.ts`, `SRC-06`) menghitung `completedLaps = Math.floor((position + steps) / 45)` dan fase `resolving_start` | Gaji `START_SALARY = 1_000_000` per putaran penuh (`completedLaps`) ditransfer dari `"state"` ke pemain (`reason: "start_salary"`) | Melanjutkan fase `resolving_start -> resolving_housing -> resolving_destination`; efek khusus saat berhenti tepat di `Start` selain gaji putaran belum terkonfirmasi | `PARTIALLY_VERIFIED` — gaji `Rp1.000.000` per putaran ada di `GameEngine.ts`, tetapi belum ada rulebook resmi; label `Start` vs `Mulai` berbeda (`CONFLICTING` ringan pada label) |
| **Petak Properti Kota** | `25` petak sisi di 5 pulau (`1..2, 4..5, 7, 10, 12, 15..17, 19, 22..23, 26, 28..29, 31..33, 37..38, 40, 42, 44`) | Pemain mendarat pada fase `resolving_destination` (`GameEngine.ts`, `SRC-06`) | Jika `unowned` dan `cash >= price`, engine memunculkan `pendingDecision` (`kind: "buy_property"`, `optionIds: ["buy", "skip"]`) | Beli: `price` dibayar ke `"state"`, `owner` menjadi `{ kind: "player", playerId }`. Sewa: `getPropertyRent` dibayar ke pemilik (`reason: "property_rent"`), atau `pendingPayment` jika kurang | Maju ke `resolving_doubles_destiny` (jika dadu kembar) atau `awaiting_end_turn` | `PARTIALLY_VERIFIED` — alur beli & sewa ada di `GameEngine.ts`, tetapi seluruh 25 entri di `properties.ts` (`SRC-08`) bertanda `verified: false` |
| **Petak Khusus: Tol (`toll`)** | `index: 3, 14, 21, 34` (`"Tol"` di `board.ts`, `SRC-07`; label `"L"` / `"Tol"` di `SRC-04`) | Pemain berada/mendarat di petak `toll` | `TELEPORT_PLAYER` tersedia di `GameEngine.ts` (`cause: "toll_teleport"`), namun belum otomatis dipicu oleh tipe petak `toll` | Belum ada tarif tol atau perpindahan otomatis untuk tipe `toll` di `GameEngine.ts` | Tidak mengubah fase giliran secara otomatis dari tipe petak | `PENDING_RULEBOOK` — tarif tol dan aturan perpindahan belum terverifikasi |
| **Petak Khusus: Tilang (`ticket`)** | `index: 8` (`"Tilang"` di `board.ts`, `SRC-07`; `"X"` / `"Tilang"` di `SRC-04`) | Pemain berada/mendarat di petak `ticket` | Belum ada penanganan khusus berbasis tipe petak `ticket` di `GameEngine.ts` | Belum ada denda tilang otomatis di `GameEngine.ts` | Tidak mengubah fase giliran secara otomatis | `PENDING_RULEBOOK` — nominal denda dan mekanik tilang belum terverifikasi |
| **Pulau / Wilayah** | `5` sisi (`Sumatra` `side: 2`, `Kalimantan` `side: 3`, `Sulawesi` `side: 4`, `Papua` `side: 0`, `Jawa` `side: 1`) | Petak sisi memiliki `island` dan `side` (`board.ts`, `SRC-07`) | Ditampilkan pada papan 3D (`WniBoard3D`, `SRC-04`) dan `TileInspector` (`tileDetails.ts`) | Tidak ada bonus kepemilikan satu pulau atau aturan regional yang aktif di `GameEngine.ts` | Tidak memengaruhi urutan giliran langsung | `PENDING_RULEBOOK` — aturan bonus kepemilikan pulau/regional belum terverifikasi |
| **Pajak & Pembayaran (`tax`, `court`, `pungli`, `extortion`)** | Sudut `Pajak Tahunan` (`18`, `tax`), `Pengadilan` (`27`, `court`), `Parkiran Pungli` (`36`, `pungli`); tipe `extortion` ada di `TileType` (`SRC-05`) | Pemain melewati atau berhenti pada petak sudut/jenis terkait | Belum ada aturan khusus di `GameEngine.ts` untuk `tax`, `court`, `pungli`, maupun `extortion` | Belum ada pemotongan pajak/denda otomatis dari petak-petak ini di `GameEngine.ts` | Tidak mengubah fase giliran secara otomatis | `PENDING_RULEBOOK` — aturan pajak tahunan, pengadilan, parkiran pungli, dan pemerasan belum terverifikasi |
| **Kas / Hadiah (`state` / `bank`)** | `country: { id: "state", treasury: null }` (`GameEngine.ts`, `SRC-06`); `recipient: "bank" | "negara"` pada kartu (`SRC-09`, `SRC-10`) | Saat `START_SALARY`, pembelian properti ke `"state"`, atau transaksi kartu | `treasury: null` berarti kas negara tidak dibatasi saldo pada state awal; `bank` pada kartu belum dimodelkan sebagai `AccountId` terpisah | Tidak mengubah giliran secara langsung | `PENDING_RULEBOOK` — batas kas negara, sumber dana `bank`, dan aturan reward petak belum terverifikasi |
| **Petak Kartu Takdir (`destiny`)** | `index: 6, 11, 24, 30, 41` (`"Takdir"` di `board.ts`, `SRC-07`) | Mendarat pada petak `destiny` (`40` kartu tersedia di `destiny-cards.json`, `SRC-09`) | Penarikan dan resolusi kartu Takdir belum terhubung ke `resolveDestinationTile` di `GameEngine.ts` | Belum ada mutasi saldo/posisi/status/inventaris otomatis dari kartu Takdir di `GameEngine.ts` | Fase `resolving_doubles_destiny` ada di `GameEngine.ts`, tetapi resolusi kartu belum aktif | `PENDING_RULEBOOK` — dataset tersedia (`40` kartu), tetapi aturan & eksekusi di engine belum terverifikasi |
| **Petak Kartu Musibah (`disaster`)** | `index: 13, 20, 35, 39, 43` (`"Musibah"` di `board.ts`, `SRC-07`) | Mendarat pada petak `disaster` (`23` kartu tersedia di `disaster-cards.json`, `SRC-10`) | Penarikan kartu, lempar dadu keparahan (`ringan` `5,6`, `sedang` `3,4`, `brutal` `1,2`), dan efek belum terhubung ke `GameEngine.ts` | Belum ada potongan uang, sita properti, atau pindah petak otomatis dari kartu Musibah di `GameEngine.ts` | Belum mengubah fase giliran/penjara secara otomatis | `PENDING_RULEBOOK` — dataset tersedia (`23` kartu), tetapi aturan & eksekusi di engine belum terverifikasi |
| **Petak Penjara (`jail`)** | `index: 9` (`"Penjara"` di `board.ts` & `SRC-04`) | Status pemain `"jailed"` memicu fase `awaiting_prison_turn` saat giliran (`GameEngine.ts`, `SRC-06`) | Pemain berstatus `"jailed"` dapat mengakhiri giliran penjara via `END_PRISON_TURN` | Belum ada biaya tebusan/denda keluar penjara di `GameEngine.ts` | Melanjutkan ke `checking_game_over` lalu rotasi giliran; kondisi masuk & keluar penjara belum lengkap | `PARTIALLY_VERIFIED` — fase `awaiting_prison_turn` dan `END_PRISON_TURN` ada di `GameEngine.ts`, aturan penuh `PENDING_RULEBOOK` |
| **Tujuan Khusus / Teleportasi (`TELEPORT_PLAYER` & Kartu)** | Action `TELEPORT_PLAYER` (`GameEngine.ts`, `SRC-06`); tujuan string pada kartu (`"parkiran"`, `"rumah"`, `"penjara"`, `"pengadilan"`, `"parkiran_pungli"`, `"bekasi"`) (`SRC-09`, `SRC-10`) | Pemanggilan `TELEPORT_PLAYER` pada fase `resolving_destination` | Memindahkan pemain langsung ke indeks tujuan (`cause: "toll_teleport"`) tanpa menghitung `completedLaps` | Tidak memicu gaji `Start` karena `completedLaps` tidak dihitung pada `toll_teleport` | Tetap pada fase saat ini hingga aksi berikutnya | `PENDING_RULEBOOK` — pemetaan nama lokasi kartu (terutama `"rumah"` dan `"bekasi"`) ke papan belum terverifikasi |

---

## 2. Pergerakan & Manajemen Giliran (`5.2`)

* **Mekanika Dadu & Kalkulasi Gerak (`SRC-06`):** `rollDice` menghasilkan dua dadu enam sisi (`[1..6, 1..6]`). Pada `ROLL_DICE`, `pendingMovement` menetapkan `steps = dice[0] + dice[1]` dan fase berubah ke `moving`. Pada `RESOLVE_MOVEMENT`, posisi baru adalah `(position + steps) % 45` (`board.length = 45`). (`PARTIALLY_VERIFIED` — implementasi kode ada, belum terverifikasi rulebook resmi).
* **Arah & Urutan Giliran (`SRC-05`, `SRC-06`):** Pemain `2..5` (`MIN_PLAYERS = 2`, `MAX_PLAYERS = 5`) berputar berurutan sesuai indeks array `players` (`0 -> 1 -> ... -> n-1 -> 0`) melalui `nextEligiblePlayerIndex`. Arah gerak papan mengikuti peningkatan indeks petak (`0..44`) dan urutan sisi pentagon `[2, 3, 4, 0, 1]` (`SRC-04`, `SRC-07`). (`PARTIALLY_VERIFIED`).
* **Dadu Kembar (*Doubles*) & Giliran Tambahan (`SRC-06`):** Ketika `dice[0] === dice[1]`, `getPostDestinationPhase` mengarahkan fase setelah tujuan ke `"resolving_doubles_destiny"` (bukan giliran ekstra otomatis di kode saat ini), dan `ADVANCE_RESOLUTION` pada fase tersebut memindahkannya ke `"awaiting_end_turn"`. Aturan resmi dadu kembar / tiga kali kembar berstatus **`PENDING_RULEBOOK`**.
* **Penyelesaian Giliran & Gaji `Start` (`SRC-06`):** Giliran berakhir melalui `END_TURN` (atau `END_PRISON_TURN` saat di penjara) -> `checking_game_over` -> `ADVANCE_RESOLUTION` -> `finishTurnRotation`. Setiap melewati kelipatan `45` petak (`completedLaps > 0`) dalam `applyMovement` memberikan gaji `Rp1.000.000` (`START_SALARY = 1_000_000`) per putaran. (`PARTIALLY_VERIFIED`).
* **Animasi Pergerakan UI (`SRC-11`):** `DEFAULT_HOP_DURATION_MS = 180` ms per langkah petak di `src/animation/pawnMovement.ts` (`useGame.ts` & `useMultiplayer.ts`). Ini adalah animasi tampilan klien, bukan aturan resmi.

---

## 3. Ekonomi Properti (`5.3`)

* **Akuisisi, Kelayakan & Harga (`SRC-06`, `SRC-08`):** Pemain aktif dapat membeli properti `unowned` saat mendarat di petak properti pada fase `resolving_destination` jika `player.cash >= definition.price` (`BUY_PROPERTY` atau `SKIP_PROPERTY`). Seluruh `25` entri di `src/data/properties.ts` / `properties-data.json` memuat `price`, `buildingCost`, dan `rent`, namun **seluruhnya bertanda `verified: false`** (`UNVERIFIED_REFERENCE`).
* **Kepemilikan & Sewa (`SRC-06`):** `PropertyOwner` mendukung `{ kind: "unowned" }`, `{ kind: "player", playerId }`, dan `{ kind: "state" }`. `getPropertyRent` mengembalikan `rent.empty` (`level <= 0`), `rent.subsidy1` (`level === 1`), `rent.subsidy2` (`level === 2`), atau `rent.okb` (`level >= 3`). Pembayaran sewa ke pemilik lain memotong saldo pembayar dan menambah saldo penerima melalui `applyFinancialTransaction`. (`PARTIALLY_VERIFIED` — mekanik ada di `GameEngine.ts`, nilai di `properties.ts` belum terverifikasi).
* **Pembangunan / Upgrade, Bonus Wilayah, Likuidasi & Transfer (`SRC-05`, `SRC-06`, `SRC-08`):** `PropertyState.housingLevel` bertipe `number` dan `tileDetails.ts` menampilkan label tingkat hunian (`Tanah Kosong`, `1 Rumah Subsidi`, `2 Rumah Subsidi`, `Rumah OKB`), tetapi aksi upgrade bangunan, syarat kepemilikan wilayah/pulau, gadai/likuidasi properti, dan jual/transfer properti antar-pemain **belum ada** di `GameAction` / `GameEngine.ts` (`PENDING_RULEBOOK`).

---

## 4. Resolusi Finansial (`5.4`)

* **Pembayaran, Pajak, Kas & Hadiah (`SRC-06`):** `applyFinancialTransaction` memvalidasi `amount` bilangan bulat positif aman (`Number.isSafeInteger` dan `> 0`), `payerId !== payeeId`, dan keunikan `id` transaksi, lalu mencatat `FinancialTransaction` beserta nomor giliran (`turn`). (`PARTIALLY_VERIFIED`).
* **Dana Tidak Mencukupi, Urutan Pembayaran, Likuidasi & Kebangkrutan (`SRC-06`):** Jika saldo pembayar kurang dari `amount`, saldo tidak dibuat negatif dan `applyFinancialTransaction` mengembalikan `status: "insufficient_funds"` dengan `pendingPayment` berisi `shortfall`. Namun **tidak ada** aturan urutan penyelesaian tagihan, likuidasi aset/properti, deklarasi bangkrut otomatis saat `pendingPayment` terjadi, maupun penyelesaian `pendingPayment` di `GameEngine.ts` (`PENDING_RULEBOOK`). Status `"bankrupt"` baru muncul pada rotasi giliran (`nextEligiblePlayerIndex`) dan kondisi akhir semua pemain bangkrut.

---

## 5. Mekanika Penjara & Penalti (`5.5`)

* **Masuk Penjara, Durasi, Pembebasan & Pembatasan (`SRC-05`, `SRC-06`):** Tipe status pemain mencakup `"jailed"` dengan `prison: { turnsRemaining: number }`, dan fase `"awaiting_prison_turn"` memicu aksi `"END_PRISON_TURN"` yang meneruskan ke `"checking_game_over"`. Namun aturan pemicu masuk penjara dari papan/kartu, jumlah giliran penjara (`turnsRemaining`), opsi tebusan/denda, pelepasan via dadu kembar, serta pembatasan sewa/pendapatan saat di penjara **belum terverifikasi** (`PENDING_RULEBOOK`).

---

## 6. Kartu Takdir & Musibah (`5.6`)

Kedua dataset tersedia dan lolos validasi skema (`SCHEMA_VALIDATED`), namun **eksekusi efek kartu di `GameEngine.ts` belum terimplementasi** (`PENDING_RULEBOOK`). Berikut ringkasan lengkap per kartu yang teridentifikasi:

### A. Kartu Takdir (`src/data/destiny-cards.json` & `src/data/destiny-cards.ts`, `SRC-09` — 40 Kartu)

Semua kartu Takdir pada dataset memiliki `trigger: "on_draw"` (kecuali kartu item `id: 26` dengan `trigger: "on_disaster"` dan `id: 27..31` dengan `trigger: "manual"`), target utama pemain penarik kartu (kecuali interaksi `all_other_players`, `player_with_least_money`, `richest_player`), dan efek langsung (`immediate`) saat ditarik atau disimpan/digunakan untuk kartu bertipe `"item"` (`charges: 1`, `consumable: true`).

| Card ID | Judul | Tipe & Pemicu | Ringkasan Efek (`SRC-09`) | Arah / Target / Tujuan / Giliran |
| :--- | :--- | :--- | :--- | :--- |
| `1` | Rezeki Nomplok | `good` / `on_draw` | `gain_money` `Rp1.000.000` | Sumber/penerima: `bank`; langsung (`immediate`) |
| `2` | Warisan Mendadak | `good` / `on_draw` | `gain_money` `Rp1.500.000` | Sumber/penerima: `bank`; langsung |
| `3` | Bonus Kerja | `good` / `on_draw` | `gain_money` `Rp750.000` | Sumber/penerima: `bank`; langsung |
| `4` | Investasi Cuan | `good` / `on_draw` | `gain_money` `Rp600.000` | Sumber/penerima: `bank`; langsung |
| `5` | Uang Ditemukan | `good` / `on_draw` | `gain_money` `Rp300.000` | Sumber/penerima: `bank`; langsung |
| `6` | Hadiah Undian | `good` / `on_draw` | `gain_money` `Rp1.200.000` | Sumber/penerima: `bank`; langsung |
| `7` | Tagihan Mendadak | `bad` / `on_draw` | `lose_money` `Rp500.000` | Penerima: `negara` (`state`); langsung |
| `8` | Dompet Ketinggalan | `bad` / `on_draw` | `lose_money` `Rp250.000` | Penerima: `negara` (`state`); langsung |
| `9` | Denda Lingkungan | `bad` / `on_draw` | `lose_money` `Rp400.000` | Penerima: `negara` (`state`); langsung |
| `10` | Biaya Perbaikan | `bad` / `on_draw` | `lose_money` `Rp650.000` | Penerima: `negara` (`state`); langsung |
| `11` | Salah Parkir | `bad` / `on_draw` | `lose_money` `Rp200.000` | Penerima: `negara` (`state`); langsung |
| `12` | Kehilangan Peluang | `bad` / `on_draw` | `lose_turn` (`turns_lost: 1`) | Hilang 1 giliran; langsung |
| `13` | Bonus Pemilik Properti | `conditional` / `on_draw` | Jika `property_count > 0`: `gain_money` `Rp750.000`; else `none` | Penerima: `bank`; langsung |
| `14` | Beban Pemilik Properti | `conditional` / `on_draw` | Jika `property_count > 0`: `lose_money` `Rp300.000`; else `none` | Penerima: `negara`; langsung |
| `15` | Utang Teman | `conditional` / `on_draw` | Jika ada pemain lebih kaya (`exists player_with_more_money`): `gain_money` `Rp300.000`; else `none` | Sumber: `richest_player`; langsung |
| `16` | Investor Andal | `conditional` / `on_draw` | Jika `property_count > 2`: `gain_money` `Rp1.000.000`; else `none` | Penerima: `bank`; langsung |
| `17` | Biaya Pengelolaan | `conditional` / `on_draw` | Jika `property_count > 2`: `lose_money` `Rp500.000`; else `none` | Penerima: `negara`; langsung |
| `18` | Bantuan Pemain Baru | `conditional` / `on_draw` | Jika `property_count > 0`: `none`; else `gain_money` `Rp400.000` | Penerima: `bank`; langsung |
| `19` | Roda Nasib | `probability` (`dice_parity`) / `on_draw` | Genap: `gain_money` `Rp1.000.000` (`bank`); Ganjil: `lose_money` `Rp500.000` (`negara`) | Bergantung lemparan dadu saat ditarik |
| `20` | Langkah Beruntung | `probability` (`dice_parity`) / `on_draw` | Genap: `move_to` `"parkiran"`; Ganjil: `lose_turn` (`turns_lost: 1`) | Bergantung lemparan dadu saat ditarik |
| `21` | Taruhan Kecil | `probability` (`dice_parity`) / `on_draw` | Genap: `gain_money` `Rp400.000` (`bank`); Ganjil: `lose_money` `Rp300.000` (`negara`) | Bergantung lemparan dadu saat ditarik |
| `22` | Nasib Ganda | `probability` (`dice_parity`) / `on_draw` | Genap: `gain_money` `Rp800.000` (`bank`); Ganjil: `lose_turn` (`turns_lost: 1`) | Bergantung lemparan dadu saat ditarik |
| `23` | Sial Beruntun | `probability` (`dice_parity`) / `on_draw` | Genap: `gain_money` `Rp500.000` (`bank`); Ganjil: `lose_money` `Rp500.000` (`negara`) + `turns_lost: 1` | Bergantung lemparan dadu saat ditarik |
| `24` | Lemparan Berkah | `probability` (`dice_parity`) / `on_draw` | Genap: `gain_money` `Rp700.000` (`bank`); Ganjil: `lose_money` `Rp200.000` (`negara`) | Bergantung lemparan dadu saat ditarik |
| `25` | Peluang Terakhir | `probability` (`dice_parity`) / `on_draw` | Genap: `gain_money` `Rp1.500.000` (`bank`); Ganjil: `lose_turn` (`turns_lost: 1`) | Bergantung lemparan dadu saat ditarik |
| `26` | Doa Orang Tua | `item` / `on_disaster` (`automatic`, `consumable: true`, `charges: 1`) | `protect_from_disaster` (melindungi dari satu kartu musibah) | Disimpan hingga terpicu musibah (`deferred`/tersimpan) |
| `27` | Kartu Rezeki | `item` / `manual` (`consumable: true`, `charges: 1`) | `gain_money` `Rp500.000` (`bank`) | Disimpan hingga digunakan manual |
| `28` | Jimat Keberuntungan | `item` / `manual` (`consumable: true`, `charges: 1`) | `gain_money` `Rp300.000` (`bank`) | Disimpan hingga digunakan manual |
| `29` | Bekal Perjalanan | `item` / `manual` (`consumable: true`, `charges: 1`) | `gain_money` `Rp200.000` (`bank`) | Disimpan hingga digunakan manual |
| `30` | Tiket Jalan Pintas | `item` / `manual` (`consumable: true`, `charges: 1`) | `move_to` `"parkiran"` | Disimpan hingga digunakan manual |
| `31` | Kartu Istirahat | `item` / `manual` (`consumable: true`, `charges: 1`) | `lose_turn` (`turns_lost: 1`) | Disimpan hingga digunakan manual |
| `32` | Jalan Pintas | `instant` / `on_draw` | `move_to` `"parkiran"` | Pindah lokasi; langsung |
| `33` | Pulang Dulu | `instant` / `on_draw` | `move_to` `"rumah"` + `turns_lost: 1` | Pindah ke `"rumah"` & hilang 1 giliran; langsung |
| `34` | Uang Saku | `instant` / `on_draw` | `gain_money` `Rp200.000` (`bank`) | Langsung |
| `35` | Patungan Wajib | `instant` / `on_draw` | `lose_money` `Rp150.000` kepada `all_other_players` | Langsung |
| `36` | Sedekah Mendadak | `instant` / `on_draw` | `lose_money` `Rp250.000` kepada `player_with_least_money` | Langsung |
| `37` | Kabar Baik | `good` / `on_draw` | `gain_money` `Rp450.000` (`bank`) | Langsung |
| `38` | Sial di Perjalanan | `bad` / `on_draw` | `lose_money` `Rp350.000` (`negara`) | Langsung |
| `39` | Keberuntungan Berantai | `probability` (`dice_parity`) / `on_draw` | Genap: `gain_money` `Rp600.000` (`bank`); Ganjil: `lose_money` `Rp250.000` (`negara`) | Bergantung lemparan dadu saat ditarik |
| `40` | Lemparan Pengorbanan | `probability` (`dice_parity`) / `on_draw` | Genap: `gain_money` `Rp400.000` (`bank`); Ganjil: `lose_money` `Rp400.000` (`negara`) + `turns_lost: 1` | Bergantung lemparan dadu saat ditarik |

### B. Kartu Musibah (`src/data/disaster-cards.json` & `src/data/disaster-cards.ts`, `SRC-10` — 23 Kartu)

Setiap kartu Musibah memuat tiga tingkat keparahan berdasarkan dadu: `ringan` (`dice: [5, 6]`), `sedang` (`dice: [3, 4]`), dan `brutal` (`dice: [1, 2]`), dengan efek langsung (`immediate`) pada pemain penarik kartu (kecuali penerima khusus seperti `all_other_players`, `next_player`, `richest_player`, `player_with_least_money`, `negara`, atau `bank`).

| Card ID | Judul | Ringan (`dice: [5, 6]`) | Sedang (`dice: [3, 4]`) | Brutal (`dice: [1, 2]`) |
| :--- | :--- | :--- | :--- | :--- |
| `1` | Pungli di Jalan | `pay` `Rp300.000` ke `negara` | `pay` `Rp600.000` ke `negara` | `pay` `Rp1.200.000` ke `negara` |
| `2` | Pajak Mendadak | `pay` `Rp200.000` ke `negara` | `pay` `Rp500.000` ke `negara` | `pay` `Rp1.000.000` ke `negara` |
| `3` | Tilang Elektronik | `pay` `Rp150.000` ke `negara` | `pay` `Rp400.000` ke `negara` | `pay` `Rp800.000` ke `negara` |
| `4` | Kendaraan Mogok | `pay` `Rp200.000` ke `bank` | `pay` `Rp500.000` ke `bank` | `pay_and_lose_turn` `Rp1.000.000` ke `bank`, `turns_lost: 1` |
| `5` | Dompet Raib | `pay` `Rp200.000` ke `bank` | `lose_money` `Rp500.000` (`bank`) | `lose_money` `Rp1.000.000` (`bank`) |
| `6` | Salah Transfer | `pay` `Rp150.000` ke `bank` | `lose_money` `Rp400.000` (`bank`) | `lose_money` `Rp900.000` (`bank`) |
| `7` | Properti Disegel | `pay` `Rp200.000` ke `negara` | `pay_and_lose_turn` `Rp500.000` ke `negara`, `turns_lost: 1` | `seize_property` ke `negara`; fallback `no_property`: `pay` `Rp1.000.000` ke `negara` |
| `8` | Sengketa Tanah | `pay` `Rp200.000` ke `negara` | `pay` `Rp600.000` ke `negara` | `seize_property` ke `negara`; fallback `no_property`: `pay` `Rp1.200.000` ke `negara` |
| `9` | Penggusuran Mendadak | `pay` `Rp250.000` ke `bank` | `pay_and_lose_turn` `Rp600.000` ke `bank`, `turns_lost: 1` | `move_and_lose_turn` ke `"penjara"`, `turns_lost: 2` |
| `10` | Panggilan Pengadilan | `pay` `Rp200.000` ke `negara` | `pay_and_lose_turn` `Rp500.000` ke `negara`, `turns_lost: 1` | `move_and_lose_turn` ke `"pengadilan"`, `turns_lost: 2` |
| `11` | Kasus Salah Sasaran | `pay` `Rp150.000` ke `negara` | `pay_and_lose_turn` `Rp500.000` ke `negara`, `turns_lost: 1` | `move_and_pay` ke `"pengadilan"`, `pay` `Rp1.000.000` ke `negara` |
| `12` | Ditahan Semalam | `pay` `Rp200.000` ke `negara` | `move_and_lose_turn` ke `"penjara"`, `turns_lost: 1` | `move_pay_and_lose_turn` ke `"penjara"`, `pay` `Rp500.000` ke `negara`, `turns_lost: 2` |
| `13` | Kena Tipu Investasi | `lose_money` `Rp250.000` (`bank`) | `lose_money` `Rp600.000` (`bank`) | `lose_money` `Rp1.200.000` (`bank`) |
| `14` | Pinjaman Berbunga | `pay` `Rp200.000` ke `bank` | `pay` `Rp500.000` ke `bank` | `pay_and_lose_turn` `Rp1.000.000` ke `bank`, `turns_lost: 1` |
| `15` | Tagihan Rumah Membengkak | `pay` `Rp150.000` ke `bank` | `pay` `Rp400.000` ke `bank` | `pay` `Rp900.000` ke `bank` |
| `16` | Kena Musibah Tetangga | `pay` `Rp100.000` ke `bank` | `pay_and_transfer` `Rp250.000` ke `bank` + `pay_player` `Rp250.000` ke `player_with_least_money` | `pay_each_player` `Rp500.000` ke `all_other_players` |
| `17` | Patungan Wajib | `pay_player` `Rp100.000` ke `next_player` | `pay_each_player` `Rp250.000` ke `all_other_players` | `pay_each_player` `Rp500.000` ke `all_other_players` |
| `18` | Teman Pinjam Uang | `pay_player` `Rp150.000` ke `richest_player` | `pay_player` `Rp300.000` ke `richest_player` | `pay_each_player` `Rp500.000` ke `all_other_players` |
| `19` | Biaya Administrasi | `pay` `Rp100.000` ke `bank` | `pay` `Rp350.000` ke `bank` | `pay_and_lose_turn` `Rp800.000` ke `bank`, `turns_lost: 1` |
| `20` | Banjir Mendadak | `pay` `Rp200.000` ke `bank` | `pay_and_lose_turn` `Rp500.000` ke `bank`, `turns_lost: 1` | `move_and_pay` ke `"parkiran_pungli"`, `pay` `Rp1.000.000` ke `bank` |
| `21` | Barang Disita | `pay` `Rp250.000` ke `bank` | `lose_money` `Rp500.000` (`bank`) | `seize_property` ke `bank`; fallback `no_property`: `lose_money` `Rp1.000.000` (`bank`) |
| `22` | Tiket ke Bekasi | `pay` `Rp200.000` ke `bank` | `move_and_pay` ke `"bekasi"`, `pay` `Rp500.000` ke `bank` | `move_pay_and_lose_turn` ke `"bekasi"`, `pay` `Rp1.000.000` ke `bank`, `turns_lost: 1` |
| `23` | Musibah Beruntun | `pay` `Rp300.000` ke `bank` | `pay_and_lose_turn` `Rp600.000` ke `bank`, `turns_lost: 1` | `move_pay_and_lose_turn` ke `"penjara"`, `pay` `Rp1.200.000` ke `bank`, `turns_lost: 1` |

---

## 7. Kondisi Kemenangan & Akhir Permainan (`5.7`)

* **Kondisi Akhir yang Tercatat di Engine (`SRC-05`, `SRC-06`):** `GameState` memiliki `phase: "finished"`, `winnerId: AccountId | null`, dan `endReason: GameEndReason | null` (`"all_players_bankrupt"`). Dalam `finishTurnRotation`, jika tidak ada pemain non-`bankrupt` (`nextIndex === null`), engine menetapkan `phase: "finished"`, `winnerId: "state"`, dan `endReason: "all_players_bankrupt"`.
* **Syarat Kemenangan Pemain, Eliminasi, Tie-Breaking & Skor (`PENDING_RULEBOOK`):** Belum ada aturan resmi yang menentukan syarat kemenangan pemain/tim (misalnya pemain terakhir bertahan, ambang kekayaan/properti, batas putaran), mekanisme eliminasi pemain saat bangkrut, aturan *tie-breaking*, maupun perhitungan skor/aset akhir. Seluruh aspek ini berstatus **`PENDING_RULEBOOK`** hingga dikonfirmasi oleh rulebook resmi atau keputusan pemilik produk.

---

## 8. Aturan Belum Selesai / Konflik Ringkas

* **Belum ada sumber rulebook resmi (`PENDING_RULEBOOK`):** Seluruh mekanik ekonomi lanjutan (upgrade rumah, bonus pulau, likuidasi, kebangkrutan), petak khusus (`toll`, `ticket`, `tax`, `court`, `pungli`, `extortion`), penjara penuh, eksekusi 40 kartu Takdir & 23 kartu Musibah, dan syarat kemenangan pemain belum terverifikasi.
* **Data belum terverifikasi (`UNVERIFIED_REFERENCE` / `PROVISIONAL`):** Seluruh 25 entri di `properties.ts` (`verified: false`) dan 40 petak sisi di `board.ts` (`verified: false`).
* **Perbedaan antar-referensi yang perlu keputusan (`CONFLICTING`):**
  1. Sudut indeks `0`: `"Start"` (`board.ts`, `SRC-07`) vs `"Mulai"` (`wni-simulator-3d_v1_0_0.html`, `SRC-04`).
  2. Daftar 25 kota: `board.ts` (`SRC-07`) memuat `Batam` dan `Lampung`, sedangkan `properties-data.json` (`SRC-08`) memuat `IKN` dan `Solo` (dan `Jakarta` di posisi berbeda).
  3. Penanganan dadu kembar (`dice[0] === dice[1]`): `GameEngine.ts` (`SRC-06`) mengarah ke fase `resolving_doubles_destiny` lalu `awaiting_end_turn` tanpa giliran ekstra otomatis, yang belum dicocokkan dengan rulebook resmi.
