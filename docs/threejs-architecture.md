# Arsitektur Three.js (`docs/threejs-architecture.md`)

Dokumen ini mendokumentasikan struktur integrasi Three.js pada `wni-sims` berdasarkan berkas sumber di `src/three/`, `src/composables/useGameBoard3D.ts`, `src/components/GameBoard.vue`, dan referensi di `design_asset/wni-simulator-3d_v1_0_0.html`.

> **Cakupan Verifikasi (`BASE-02`):** Dokumen ini merefleksikan hubungan modul dan pengelolaan *lifecycle* pada kode sumber (`IMPLEMENTED`). Kualitas visual rendering di browser, akurasi *raycasting* interaktif, dan performa *runtime* berstatus `NOT_VERIFIED` pada sesi ini.

## Struktur Modul

| Berkas | Peran Utama |
| :--- | :--- |
| `src/three/boardConfig.ts` | Konstanta geometri pentagon, konfigurasi sudut/sisi pulau, *preset* kamera (`top`, `side`, `iso`, `low`), pose default, dan fungsi pose fokus pulau (`createIslandFocusPose`). |
| `src/three/BoardMaterials.ts` | `DisposableRegistry` untuk melacak dan me-dispose `BufferGeometry`, `Material`, dan `Texture` yang dibuat selama siklus hidup papan 3D. |
| `src/three/BoardGeometry.ts` | `buildBoardGeometry()` untuk membangun alas/permukaan pentagon, 45 mesh petak (`tileMeshes` dan `placementsByIndex`), label pulau, dan elemen tengah papan. |
| `src/three/BoardObjects.ts` | `BoardObjectsManager` untuk landmark 3D, penanda kepemilikan properti/bangunan, pion pemain 3D, indikator pemain aktif, dan pembaruan animasi objek (`update`). |
| `src/three/BoardCamera.ts` | `BoardCameraController` untuk `THREE.PerspectiveCamera`, kontrol *orbit/pan/zoom* (pointer, roda *mouse*, dan *pinch* sentuh), *preset*, fokus pulau, *auto-rotate*, simpan/panggil/reset *view*, dan interpolasi halus (`update`). |
| `src/three/BoardInteraction.ts` | `BoardInteractionController` untuk *raycasting* terhadap `tileMeshes`, *hover highlight* + *tooltip*, pemisahan klik dari *drag/pan*, dan penandaan petak terpilih. |
| `src/three/WniBoard3D.ts` | Orkestrator utama `WebGLRenderer`, `Scene`, pencahayaan, sub-sistem papan, `ResizeObserver`, *loop* `requestAnimationFrame`, dan `dispose()`. |
| `src/composables/useGameBoard3D.ts` | *Composable* Vue 3 yang mengikat elemen kontainer ke `WniBoard3D`, mengekspos `cameraState` dan `hoveredTooltip`, serta me- *watch* perubahan state permainan. |
| `src/components/GameBoard.vue` | Komponen UI yang menampung kontainer *viewport* 3D, tombol kontrol kamera/fokus pulau, *tooltip* hover, `TileInspector.vue`, legenda, dan `<slot />` *sidebar*. |

## Orkestrasi & Alur Rendering (`WniBoard3D`)

1. **Inisialisasi Renderer & Scene:** `WniBoard3D` membuat `THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" })`, membatasi `setPixelRatio` maksimal `2`, mengatur `outputColorSpace = THREE.SRGBColorSpace`, dan menambahkan `HemisphereLight` serta `DirectionalLight` ke `THREE.Scene`.
2. **Pembangunan Papan & Objek:** Memanggil `buildBoardGeometry(this.registry)` lalu menginisialisasi `BoardObjectsManager(builtBoard.placementsByIndex, this.registry)`.
3. **Kamera & Interaksi:** Menginisialisasi `BoardCameraController` pada `renderer.domElement` dan `BoardInteractionController` pada `builtBoard.tileMeshes`.
4. **Loop Render & Pembaruan:** `requestAnimationFrame` menghitung `deltaSeconds`, memanggil `cameraController.update(deltaSeconds)` dan `objectsManager.update(deltaSeconds)`, lalu memanggil `renderer.render(this.scene, this.cameraController.camera)` ketika `needsRender` aktif atau kamera/objek sedang bergerak/beranimasi.

## Sinkronisasi Game State ke Papan 3D

`useGameBoard3D.ts` memantau `players`, `movementAnimation`, `propertyStates`, `activePlayerId`, dan `selectedTileIndex` lalu memanggil `boardInstance.syncGameState(...)`:

* `objectsManager.syncProperties(params.propertyStates, params.players)` memperbarui tampilan kepemilikan properti berdasarkan `GameState`.
* `objectsManager.syncPawns(params.players, params.movementAnimation, params.activePlayerId)` menyelaraskan posisi pion dengan `player.position` atau `movementAnimation.currentTile` saat animasi loncat berlangsung serta menandai pemain aktif.
* `interactionController.syncGameContext(params.players, params.propertyStates, nextSelected)` menyuplai konteks pemain dan properti untuk *tooltip* dan petak terpilih.

## Resize, Lifecycle & Pembersihan Resource

* **Perubahan Ukuran (*Resize*):** `ResizeObserver` memantau perubahan ukuran kontainer dan memanggil `renderer.setSize(width, height, false)` serta `cameraController.setAspect(width, height)`.
* **Unmount & `dispose()`:** Pada `onBeforeUnmount` di `useGameBoard3D.ts`, `boardInstance.dispose()` dipanggil untuk:
  1. Membatalkan `requestAnimationFrame` (`cancelAnimationFrame`).
  2. Memutus `ResizeObserver` (`resizeObserver.disconnect()`).
  3. Memanggil `dispose()` pada `interactionController` dan `cameraController` (melepas *event listener* DOM dan mengosongkan *map pointer*).
  4. Memanggil `registry.disposeAll()` untuk me-dispose geometri, material, dan tekstur yang terdaftar.
  5. Memanggil `renderer.dispose()` dan melepas `renderer.domElement` dari kontainer jika masih terpasang.
