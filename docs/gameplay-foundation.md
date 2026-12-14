# WNI SIMS Gameplay Foundation

Dokumen ini merekonsiliasi kontrak runtime yang ada pada kode sumber (`src/engine/GameEngine.ts`, `src/types/game.ts`, `src/config/game.ts`, dan `src/data/`) dengan status verifikasi aturan dan data pada repository `8dcaf97ba303557bc67a9fb73fc1b6f962211c8d`.

## Label Status Verifikasi & Implementasi

* `IMPLEMENTED`: Terdapat pada kode sumber aktif dan tercakup dalam alur atau unit test yang ada.
* `PARTIALLY_IMPLEMENTED`: Kerangka atau sebagian perilaku tersedia di kode, tetapi belum lengkap atau belum seluruhnya aktif.
* `PROVISIONAL`: Data atau tata letak tersedia di repository namun ditandai `verified: false` atau masih menyimulasikan nilai sementara.
* `PENDING_RULEBOOK`: Aturan atau detail mekanik belum dikonfirmasi dari spesifikasi/rulebook resmi.
* `NOT_VERIFIED`: Tidak diuji ulang secara langsung pada sesi `BASE-02`.

> **Aturan Kontrak:** Implementasi kode saat ini (`GameEngine.ts` dan modul data) bukan berarti seluruh mekanik sudah berstatus `REFERENCE_CONFIRMED`. Seluruh flag `verified: false` dan status `PENDING_RULEBOOK` dipertahankan hingga ada bukti sumber resmi yang terverifikasi.

---

## Papan 45 Petak & Data Properti

### Papan (`src/data/board.ts`)

Papan berbentuk jalur melingkar pentagon dengan **45 petak** (`index 0..44`, `PROVISIONAL_BOARD_SIZE = 45`): 5 petak sudut (`CORNERS`, ditandai `verified: true`) dan 40 petak sisi (`8` petak per sisi pada 5 pulau, ditandai `verified: false` pada entri `BoardTile` non-sudut):

| Index | Definisi di `src/data/board.ts` | Sisi / Pulau | Status Data (`verified`) |
| :--- | :--- | :--- | :--- |
| `0` | `Start` (`type: "start"`, sudut vertex `2`) | `side: -1` (awal jalur) | `verified: true` (`PROVISIONAL` urutan/aturan penuh) |
| `1..8` | 8 petak sisi Sumatra (properti kota, `Tol`, `Takdir`, `Tilang`) | Sumatra (`side: 2`) | `verified: false` (`PROVISIONAL`) |
| `9` | `Penjara` (`type: "jail"`, sudut vertex `3`) | `side: -1` | `verified: true` |
| `10..17` | 8 petak sisi Kalimantan (properti kota, `Takdir`, `Musibah`, `Tol`) | Kalimantan (`side: 3`) | `verified: false` (`PROVISIONAL`) |
| `18` | `Pajak Tahunan` (`type: "tax"`, sudut vertex `4`) | `side: -1` | `verified: true` |
| `19..26` | 8 petak sisi Sulawesi (properti kota, `Musibah`, `Tol`, `Takdir`) | Sulawesi (`side: 4`) | `verified: false` (`PROVISIONAL`) |
| `27` | `Pengadilan` (`type: "court"`, sudut vertex `0`) | `side: -1` | `verified: true` |
| `28..35` | 8 petak sisi Papua (properti kota, `Takdir`, `Tol`, `Musibah`) | Papua (`side: 0`) | `verified: false` (`PROVISIONAL`) |
| `36` | `Parkiran Pungli` (`type: "pungli"`, sudut vertex `1`) | `side: -1` | `verified: true` |
| `37..44` | 8 petak sisi Jawa (properti kota, `Musibah`, `Takdir`) | Jawa (`side: 1`) | `verified: false` (`PROVISIONAL`) |

### Inisialisasi & Kepemilikan Properti (`src/data/properties.ts`, `src/data/properties-data.json`, `GameEngine.ts`)

* **Berbeda dari catatan awal dokumen lama:** `src/data/properties.ts` memuat 25 definisi properti kota yang diadaptasi dari `src/data/properties-data.json` (`price`, `buildingCost.subsidy`, `buildingCost.okb`, `rent.empty`, `rent.subsidy1`, `rent.subsidy2`, `rent.okb`) dengan `verified: false` (`PROVISIONAL`).
* **Inisialisasi `propertyStates`:** `createInitialState()` memanggil `createInitialPropertyStates()` yang menginisialisasi entri `PropertyState` untuk setiap properti pada `properties` dengan `owner: { kind: "unowned" }` dan `housingLevel: 0` (`IMPLEMENTED` di kode; nilai properti berstatus `PROVISIONAL`).
* **Kepemilikan Properti:** Kepemilikan runtime disimpan pada `GameState.propertyStates[propertyId].owner` dengan bentuk `{ kind: "unowned" } | { kind: "player", playerId } | { kind: "state" }`. `getPlayerPropertyIds(state, playerId)` menghitung aset pemain dari `propertyStates`, dan `Player` tidak menyimpan daftar mutable ID properti (`IMPLEMENTED`).

---

## State Runtime & Konfigurasi (`src/types/game.ts`, `src/config/game.ts`, `GameEngine.ts`)

* **Konfigurasi Pemain & Modal (`src/config/game.ts`):** `MIN_PLAYERS = 2`, `MAX_PLAYERS = 5`, `DEFAULT_INITIAL_CASH = 10_000_000`. Di `GameEngine.ts`, `START_SALARY = 1_000_000`.
* **Struktur `GameState`:** Memiliki `schemaVersion: 1`, `revision`, `players`, `country: { id: "state", treasury: null }`, `propertyStates`, `currentPlayerIndex`, `turnNumber`, `dice`, `pendingMovement`, `pendingDecision`, `pendingPayment`, `transactions`, `decks`, `processedActionIds`, `logs`, `phase`, `winnerId`, dan `endReason` (`IMPLEMENTED`).
* **ID Pemain:** `createInitialState()` membuat ID pemain deterministik (`player-1`, `player-2`, dst.), dengan `position: 0`, `completedLaps: 0`, `status: "active"`, `prison: { turnsRemaining: 0 }`, dan `inventory: []` (`IMPLEMENTED`).

---

## Alur Aksi, Resolusi Destinasi, Keputusan & Pembayaran

### Pemrosesan Aksi & Idempotensi

* Seluruh aksi utama melewati `dispatchGameAction(state, action)` (`ROLL_DICE`, `RESOLVE_MOVEMENT`, `ADVANCE_RESOLUTION`, `END_TURN`, `END_PRISON_TURN`, `BUY_PROPERTY`, `SKIP_PROPERTY`, `TELEPORT_PLAYER`).
* `action.id` yang sudah ada di `state.processedActionIds` ditolak; `revision` bertambah setiap aksi valid (`IMPLEMENTED`).
* Jika `state.pendingDecision` aktif, `dispatchGameAction` hanya mengizinkan `BUY_PROPERTY` atau `SKIP_PROPERTY` (yang divalidasi harus cocok dengan `pendingDecision.kind === "buy_property"` dan `pendingDecision.propertyId`). Jika `state.pendingPayment` aktif, aksi lain pada `dispatchGameAction` ditolak (`IMPLEMENTED`).

### Urutan Fase & Resolusi Destinasi

Urutan fase pada `GameEngine.ts` mencakup:

```text
awaiting_roll
  -> moving (RESOLVE_MOVEMENT)
  -> resolving_start
  -> resolving_housing
  -> resolving_destination
  -> resolving_doubles_destiny (jika dadu kembar: dice[0] === dice[1])
  -> awaiting_end_turn
  -> checking_game_over -> (rotasi giliran ke awaiting_roll / awaiting_prison_turn atau finished)
```

* **Berbeda dari catatan awal dokumen lama:** `resolveDestinationTile()` pada fase `resolving_destination` **tidak** sekadar maju tanpa efek untuk properti:
  1. Jika petak merujuk ke `PropertyDefinition` (via `getPropertyDefinitionForTile`) dengan `owner.kind === "unowned"`: bila `player.cash < definition.price`, log mencatat dana tidak mencukupi dan fase maju ke `getPostDestinationPhase(state)`; bila `player.cash >= definition.price`, engine menetapkan `state.pendingDecision` (`kind: "buy_property"`, `actorId: player.id`, `optionIds: ["buy", "skip"]`, `propertyId`, `tileIndex`, `price`) (`IMPLEMENTED`).
  2. Keputusan `BUY_PROPERTY` memotong `definition.price` dari `player.id` ke `"state"` melalui `applyFinancialTransaction`, mengubah `owner` menjadi `{ kind: "player", playerId: player.id }`, dan melanjutkan fase. Keputusan `SKIP_PROPERTY` membersihkan `pendingDecision` tanpa membeli dan melanjutkan fase (`IMPLEMENTED`).
  3. Jika petak properti dimiliki pemain lain (`owner.kind === "player"` dan `owner.playerId !== player.id`), engine menghitung sewa (`getPropertyRent`) dan memanggil `applyFinancialTransaction` (`reason: "property_rent"`). Jika dana kurang (`insufficient_funds`), `pendingPayment` diisi dengan `shortfall` dan fase tidak maju otomatis (`IMPLEMENTED`).
* **Fase Lain (`resolving_start`, `resolving_housing`, `resolving_doubles_destiny`, `TELEPORT_PLAYER`):** Transisi fase dan pemindahan koordinat tersedia, namun efek khusus lanjutan untuk tiap petak/fase masih sebagian (`PARTIALLY_IMPLEMENTED` / `PENDING_RULEBOOK`).

### Pergantian Giliran & Dadu Kembar (*Doubles*)

* `END_TURN` dan `END_PRISON_TURN` mengarahkan fase ke `checking_game_over`, lalu `ADVANCE_RESOLUTION` memanggil `finishTurnRotation()` untuk memilih pemain non-`bankrupt` berikutnya (`IMPLEMENTED`).
* Dadu kembar (`dice[0] === dice[1]`) tidak memberi giliran ekstra otomatis; `getPostDestinationPhase()` mengarah ke `resolving_doubles_destiny`, dan `ADVANCE_RESOLUTION` pada fase tersebut maju ke `awaiting_end_turn` (`IMPLEMENTED` sesuai kontrak saat ini; aturan penuh `PENDING_RULEBOOK`).

### Transaksi Keuangan (`applyFinancialTransaction`)

* Satu-satunya jalur mutasi saldo di `GameEngine.ts`. Memvalidasi `amount` bilangan bulat positif aman, `payerId !== payeeId`, dan keunikan `id` transaksi (`IMPLEMENTED`).
* Jika saldo pembayar (selain `treasury === null`) kurang dari `amount`, saldo tidak dibuat negatif dan transaksi mengembalikan `status: "insufficient_funds"` dengan `pendingPayment` berisi `shortfall` (`IMPLEMENTED`).
* `country.treasury` bernilai `null` pada state awal (`PROVISIONAL` / `PENDING_RULEBOOK` untuk kapasitas kas negara).

---

## Kartu, Penjara, Kebangkrutan & Mode Permainan

* **Data Kartu (`src/data/card-schema.ts`, `src/data/destiny-cards.ts`, `src/data/disaster-cards.ts`):** Dataset Takdir (40 kartu) dan Musibah (23 kartu) lolos validasi skema (`DATA_AVAILABLE`, `SCHEMA_VALIDATED`, `PENDING_RULEBOOK`). Eksekusi efek kartu, pengocokan/penarikan dek (`state.decks`), dan inventaris kartu di engine belum dijalankan (`PARTIALLY_IMPLEMENTED` / `PENDING_RULEBOOK`).
* **Penjara (`awaiting_prison_turn` & `END_PRISON_TURN`):** Pemain berstatus `"jailed"` masuk dalam rotasi melalui fase `awaiting_prison_turn` dan dapat mengakhiri giliran penjaranya via `END_PRISON_TURN` (`PARTIALLY_IMPLEMENTED`). Aturan pembebasan penjara (misalnya denda, dadu kembar, atau batas giliran) berstatus `PENDING_RULEBOOK`.
* **Kebangkrutan:** Status `"bankrupt"` dilewati saat rotasi giliran (`nextEligiblePlayerIndex`), dan jika seluruh pemain `"bankrupt"`, permainan berakhir dengan `winnerId: "state"` dan `endReason: "all_players_bankrupt"` (`PARTIALLY_IMPLEMENTED`). Mekanik deklarasi kebangkrutan, likuidasi properti, dan penyelesaian `pendingPayment` berstatus `PENDING_RULEBOOK`.
* **Single-Player vs Multiplayer LAN:** Mode Single-Player (`useGame.ts`) dan mode Multiplayer LAN (`server/src/services/game.service.ts` + `useMultiplayer.ts`) keduanya menggunakan `GameEngine.ts`; pada Multiplayer LAN, `GameService` menjalankan aksi dan menghasilkan dadu di sisi server (`IMPLEMENTED`, tidak diverifikasi ulang di `BASE-02`).
