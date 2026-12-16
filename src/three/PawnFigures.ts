import * as THREE from "three";

export interface PawnFigureDef {
  id: string;
  nameLines: readonly string[];
  displayName: string;
  t: number | "b1" | "b2" | "b3" | "pl";
  b?: number;
  skirt?: number | "b2";
  hair?: number;
  skin?: number;
  hat?: "peci" | "udeng" | "beret";
  pose: "down" | "salute" | "fist" | "clasp" | "open" | "behind" | "pocket" | "cross";
  w?: number;
  h?: number;
  gl?: 1 | 2;
  mu?: 1;
  bun?: 1;
  long?: 1;
  belt?: 1;
  tie?: number;
  strip?: number;
  folder?: 1;
  wrap?: 1;
  shoe?: number;
}

export const PAWN_FIGURES: readonly PawnFigureDef[] = [
  { id: "0", nameLines: ["Prabowo Subianto"], displayName: "Prabowo Subianto", t: 0xcdb68a, b: 0xcdb68a, hat: "peci", pose: "salute", w: 1.12 },
  { id: "1", nameLines: ["Joko Widodo", "(Jokowi)"], displayName: "Joko Widodo (Jokowi)", t: 0xf4f4f4, b: 0x25252a, hair: 0x1a1a1a, pose: "down" },
  { id: "2", nameLines: ["Gibran", "Rakabuming Raka"], displayName: "Gibran Rakabuming Raka", t: "b3", b: 0x25252a, hair: 0x15110f, pose: "pocket" },
  { id: "3", nameLines: ["Bahlil", "Lahadalia"], displayName: "Bahlil Lahadalia", t: 0xe3b51e, b: 0x25252a, hair: 0x1a1a1a, pose: "fist" },
  { id: "4", nameLines: ["Natalius", "Pigai"], displayName: "Natalius Pigai", t: 0xf4f4f4, b: 0x25252a, skin: 0x6a4228, pose: "fist", w: 1.3 },
  { id: "5", nameLines: ["Anies", "Baswedan"], displayName: "Anies Baswedan", t: 0x2b2b3c, b: 0x2b2b3c, hair: 0x1a1a1a, gl: 1, pose: "cross" },
  { id: "6", nameLines: ["Puan", "Maharani"], displayName: "Puan Maharani", t: 0xb0222f, skirt: "b2", hair: 0x1a1a1a, bun: 1, strip: 0x8a1a22, pose: "clasp", h: 0.92 },
  { id: "7", nameLines: ["Ganjar", "Pranowo"], displayName: "Ganjar Pranowo", t: "b3", b: 0x2a2a2e, hair: 0xe8e8e8, pose: "down" },
  { id: "8", nameLines: ["Luhut Binsar", "Pandjaitan"], displayName: "Luhut Binsar Pandjaitan", t: 0xf4f4f4, b: 0x2a2a2e, hair: 0x2a2420, mu: 1, pose: "cross" },
  { id: "9", nameLines: ["Sri Mulyani", "Indrawati"], displayName: "Sri Mulyani Indrawati", t: "b1", b: 0x25252a, hair: 0x1a1a1a, gl: 1, pose: "clasp", folder: 1, h: 0.93 },
  { id: "10", nameLines: ["Purbaya", "Yudhi Sadewa"], displayName: "Purbaya Yudhi Sadewa", t: 0x2b2b38, b: 0x2b2b38, tie: 0x3d5fc4, hair: 0x1a1a1a, gl: 1, pose: "pocket" },
  { id: "11", nameLines: ["Muhaimin", "Iskandar"], displayName: "Muhaimin Iskandar", t: 0x2f4a35, b: 0x2f4a35, hat: "peci", gl: 1, pose: "fist" },
  { id: "12", nameLines: ["Dedi", "Mulyadi"], displayName: "Dedi Mulyadi", t: 0xf2efe6, b: 0xf2efe6, hat: "udeng", wrap: 1, pose: "cross", h: 0.92 },
  { id: "13", nameLines: ["Megawati", "Soekarnoputri"], displayName: "Megawati Soekarnoputri", t: 0xa82832, skirt: 0x2a2023, hair: 0x3a3436, bun: 1, strip: 0xa82832, pose: "clasp", h: 0.9 },
  { id: "14", nameLines: ["Roy", "Suryo"], displayName: "Roy Suryo", t: 0x4a4d50, b: 0x3a3d40, hair: 0x2a2420, mu: 1, pose: "fist" },
  { id: "15", nameLines: ["Rocky", "Gerung"], displayName: "Rocky Gerung", t: 0x3a3d40, b: 0x55575a, hair: 0x8a8a8a, gl: 1, pose: "cross" },
  { id: "16", nameLines: ["Meutya", "Viada Hafid"], displayName: "Meutya Viada Hafid", t: 0x24304f, b: 0x24304f, hair: 0x3a2418, long: 1, pose: "clasp", h: 0.92 },
  { id: "17", nameLines: ["Syahroni"], displayName: "Syahroni", t: 0x2c4a8f, b: 0x2c4a8f, tie: 0x1a1a1a, hair: 0x1a1a1a, gl: 2, mu: 1, pose: "open" },
  { id: "18", nameLines: ["Mayor", "Teddy"], displayName: "Mayor Teddy", t: 0x3b4a33, b: 0x3b4a33, hat: "beret", belt: 1, pose: "down" },
  { id: "19", nameLines: ["Erik", "Thohir"], displayName: "Erik Thohir", t: 0x1b2234, b: 0x1b2234, hair: 0x1a1a1a, pose: "pocket" },
  { id: "20", nameLines: ["Amin", "Rais"], displayName: "Amin Rais", t: 0x2a2a2e, skirt: 0xf2efe6, hat: "peci", strip: 0xd8d8d8, pose: "fist", h: 0.95 },
  { id: "21", nameLines: ["Sandiaga", "Uno"], displayName: "Sandiaga Uno", t: 0x8fb4e8, b: 0xc4b08a, hair: 0x1a1a1a, gl: 1, shoe: 0xf2f2f2, pose: "pocket" },
  { id: "22", nameLines: ["Ahok", "(Basuki Tjahaja Purnama)"], displayName: "Ahok (Basuki Tjahaja Purnama)", t: "pl", b: 0x2a2a2e, hair: 0x1a1a1a, gl: 1, pose: "open" },
  { id: "23", nameLines: ["Hasyim", "Djohadi Kusumo"], displayName: "Hasyim Djohadi Kusumo", t: 0xf4f4f4, b: 0x2a2a2e, hair: 0x666666, pose: "down" },
];

const POSES: Record<PawnFigureDef["pose"], [number, number, number, number]> = {
  down: [0, -0.12, 0, 0.12],
  salute: [-0.8, -2.2, 0, 0.12],
  fist: [-0.5, -2.4, 0, 0.12],
  clasp: [-1, 0.5, -1, -0.5],
  open: [-1.1, -0.9, 0, 0.12],
  behind: [0.5, -0.1, 0.5, 0.1],
  pocket: [0.15, 0.5, 0, 0.12],
  cross: [-1.2, 0.9, -1.2, -0.9],
};

function makeCanvasTexture(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  return t;
}

let cachedBatik1: THREE.CanvasTexture | null | undefined;
let cachedBatik2: THREE.CanvasTexture | null | undefined;
let cachedBatik3: THREE.CanvasTexture | null | undefined;
let cachedPlaid: THREE.CanvasTexture | null | undefined;

function createBatikTexture(bg: string, accent: string): THREE.CanvasTexture | null {
  const t = makeCanvasTexture(64, 64, (x) => {
    x.fillStyle = bg;
    x.fillRect(0, 0, 64, 64);
    x.fillStyle = accent;
    for (let i = 0; i < 2; i += 1) {
      for (let j = 0; j < 2; j += 1) {
        const cx = 16 + i * 32;
        const cy = 16 + j * 32;
        x.beginPath();
        x.moveTo(cx, cy - 9);
        x.lineTo(cx + 9, cy);
        x.lineTo(cx, cy + 9);
        x.lineTo(cx - 9, cy);
        x.fill();
        x.beginPath();
        x.arc(cx + 16, cy + 16, 4, 0, Math.PI * 2);
        x.fill();
      }
    }
  });
  if (t) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2, 2);
  }
  return t;
}

function getFabricTexture(key: "b1" | "b2" | "b3" | "pl"): THREE.CanvasTexture | null {
  if (key === "b1") {
    if (cachedBatik1 === undefined) cachedBatik1 = createBatikTexture("#5a3218", "#d9a441");
    return cachedBatik1;
  }
  if (key === "b2") {
    if (cachedBatik2 === undefined) cachedBatik2 = createBatikTexture("#6b3a1e", "#e6c27a");
    return cachedBatik2;
  }
  if (key === "b3") {
    if (cachedBatik3 === undefined) cachedBatik3 = createBatikTexture("#2a2018", "#c98a2e");
    return cachedBatik3;
  }
  if (cachedPlaid === undefined) {
    const t = makeCanvasTexture(64, 64, (x) => {
      x.fillStyle = "#b02020";
      x.fillRect(0, 0, 64, 64);
      x.fillStyle = "rgba(20,10,10,0.75)";
      for (let i = 0; i < 64; i += 16) {
        x.fillRect(i, 0, 6, 64);
        x.fillRect(0, i, 64, 6);
      }
    });
    if (t) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(2, 2);
    }
    cachedPlaid = t;
  }
  return cachedPlaid;
}

function makeMat(
  colorOrKey: number | "b1" | "b2" | "b3" | "pl",
  roughness = 0.7,
): THREE.MeshStandardMaterial {
  if (typeof colorOrKey === "string") {
    const tex = getFabricTexture(colorOrKey);
    if (tex) {
      return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 });
    }
    return new THREE.MeshStandardMaterial({ color: 0x5a3218, roughness });
  }
  return new THREE.MeshStandardMaterial({ color: colorOrKey, roughness });
}

function addPart(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  parent: THREE.Object3D,
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  parent.add(m);
  return m;
}

export function getPawnFigureById(avatarId?: string): PawnFigureDef {
  return PAWN_FIGURES.find((f) => f.id === avatarId) ?? PAWN_FIGURES[0];
}

export interface BuiltPawnCharacter {
  group: THREE.Group;
  baseMaterial: THREE.MeshStandardMaterial;
}

/**
 * Membangun mesh 3D karakter figur beserta alas (pedestal) yang warnanya
 * mengikuti warna pemain.
 */
export function buildPawnCharacter(
  avatarId: string | undefined,
  baseColor: string,
  scale = 0.28,
): BuiltPawnCharacter {
  const d = getPawnFigureById(avatarId);
  const root = new THREE.Group();
  const modelWrap = new THREE.Group();
  modelWrap.scale.setScalar(scale);
  root.add(modelWrap);

  // Alas pion mengikuti warna pemain + cincin aksen gelap di atasnya
  const baseMaterial = new THREE.MeshStandardMaterial({
    color: baseColor,
    roughness: 0.38,
    metalness: 0.12,
  });
  addPart(new THREE.CylinderGeometry(0.84, 0.94, 0.24, 32), baseMaterial, 0, 0.12, 0, modelWrap);
  addPart(
    new THREE.CylinderGeometry(0.68, 0.72, 0.06, 32),
    makeMat(0x16181e, 0.45),
    0,
    0.27,
    0,
    modelWrap,
  );

  const f = new THREE.Group();
  modelWrap.add(f);

  const y0 = 0.3;
  const w = d.w ?? 1;
  const sk = d.skin ?? 0xe0b08a;
  const shoeMat = makeMat(d.shoe ?? 0x111111);
  addPart(new THREE.BoxGeometry(0.17, 0.1, 0.28), shoeMat, -0.14, y0 + 0.05, 0.04, f);
  addPart(new THREE.BoxGeometry(0.17, 0.1, 0.28), shoeMat, 0.14, y0 + 0.05, 0.04, f);

  if (d.skirt !== undefined) {
    addPart(new THREE.CylinderGeometry(0.3, 0.42, 0.78, 20), makeMat(d.skirt), 0, y0 + 0.49, 0, f);
  } else {
    const legMat = makeMat(d.b ?? 0x25252a);
    addPart(new THREE.CylinderGeometry(0.1, 0.1, 0.7, 12), legMat, -0.14, y0 + 0.45, 0, f);
    addPart(new THREE.CylinderGeometry(0.1, 0.1, 0.7, 12), legMat, 0.14, y0 + 0.45, 0, f);
  }

  if (d.wrap) {
    addPart(new THREE.CylinderGeometry(0.34, 0.37, 0.36, 20), makeMat("b2"), 0, 1.0, 0, f);
  }
  const torsoMat = makeMat(d.t);
  addPart(new THREE.CylinderGeometry(0.3 * w, 0.27 * w, 0.8, 20), torsoMat, 0, 1.46, 0, f);

  if (d.tie !== undefined) {
    const tieMat = makeMat(d.tie);
    addPart(new THREE.BoxGeometry(0.08, 0.42, 0.03), tieMat, 0, 1.6, 0.28 * w, f);
    addPart(new THREE.BoxGeometry(0.11, 0.08, 0.04), tieMat, 0, 1.82, 0.28 * w, f);
  }

  const skinMat = makeMat(sk, 0.6);
  addPart(new THREE.CylinderGeometry(0.1, 0.12, 0.14, 12), skinMat, 0, 1.9, 0, f);

  const pose = POSES[d.pose];
  [-1, 1].forEach((side, idx) => {
    const arm = new THREE.Group();
    arm.position.set(side * (0.3 * w + 0.09), 1.8, 0);
    const ag = new THREE.CylinderGeometry(0.085, 0.075, 0.62, 10);
    ag.translate(0, -0.31, 0);
    addPart(ag, torsoMat, 0, 0, 0, arm);
    addPart(new THREE.SphereGeometry(0.09, 10, 8), skinMat, 0, -0.66, 0, arm);
    arm.rotation.x = idx === 0 ? pose[0] : pose[2];
    arm.rotation.z = idx === 0 ? pose[1] : pose[3];
    f.add(arm);
  });

  // Kepala & fitur wajah
  addPart(new THREE.SphereGeometry(0.32, 20, 16), skinMat, 0, 2.16, 0, f);
  const eyeMat = makeMat(0x111111);
  addPart(new THREE.SphereGeometry(0.035, 8, 8), eyeMat, -0.11, 2.2, 0.29, f);
  addPart(new THREE.SphereGeometry(0.035, 8, 8), eyeMat, 0.11, 2.2, 0.29, f);
  addPart(new THREE.BoxGeometry(0.1, 0.02, 0.02), makeMat(0x8a3b3b), 0, 2.07, 0.31, f);

  if (d.hair !== undefined) {
    const hairMesh = addPart(
      new THREE.SphereGeometry(0.335, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
      makeMat(d.hair),
      0,
      2.18,
      -0.02,
      f,
    );
    hairMesh.rotation.x = -0.25;
  }
  if (d.hat === "peci") {
    addPart(new THREE.CylinderGeometry(0.3, 0.33, 0.2, 20), makeMat(0x111111), 0, 2.44, 0, f);
  }
  if (d.hat === "udeng") {
    const udengMat = makeMat(0xf6f3ea);
    addPart(new THREE.CylinderGeometry(0.34, 0.34, 0.15, 20), udengMat, 0, 2.4, 0, f);
    const knot = addPart(new THREE.BoxGeometry(0.14, 0.18, 0.1), udengMat, 0, 2.55, 0.18, f);
    knot.rotation.z = 0.4;
  }
  if (d.bun && d.hair !== undefined) {
    addPart(new THREE.SphereGeometry(0.13, 10, 8), makeMat(d.hair), 0, 2.4, -0.26, f);
  }
  if (d.gl) {
    const glassMat = makeMat(0x222222);
    [-1, 1].forEach((s) =>
      addPart(new THREE.TorusGeometry(0.075, 0.013, 6, 16), glassMat, s * 0.11, 2.2, 0.31, f),
    );
    addPart(new THREE.BoxGeometry(0.06, 0.014, 0.014), glassMat, 0, 2.21, 0.31, f);
  }
  if (d.mu && d.hair !== undefined) {
    addPart(new THREE.BoxGeometry(0.17, 0.035, 0.04), makeMat(d.hair), 0, 2.12, 0.31, f);
  }
  if (d.folder) {
    const folder = addPart(new THREE.BoxGeometry(0.28, 0.36, 0.04), makeMat(0x1d1d24), 0.04, 1.5, 0.36, f);
    folder.rotation.z = 0.15;
  }
  if (d.hat === "beret") {
    const beret = addPart(new THREE.CylinderGeometry(0.34, 0.32, 0.1, 20), makeMat(0x8a1020), 0, 2.42, 0, f);
    beret.rotation.z = 0.12;
  }
  if (d.long && d.hair !== undefined) {
    addPart(new THREE.BoxGeometry(0.56, 0.6, 0.12), makeMat(d.hair), 0, 2.0, -0.22, f);
  }
  if (d.belt) {
    addPart(new THREE.CylinderGeometry(0.31 * w, 0.31 * w, 0.07, 20), makeMat(0x111111), 0, 1.1, 0, f);
  }
  if (d.strip !== undefined) {
    const stripMat = makeMat(d.strip);
    [-1, 1].forEach((s) => addPart(new THREE.BoxGeometry(0.12, 0.62, 0.03), stripMat, s * 0.11, 1.5, 0.29 * w, f));
  }
  if (d.gl === 2) {
    const shadeMat = makeMat(0x050505);
    [-1, 1].forEach((s) => addPart(new THREE.BoxGeometry(0.14, 0.09, 0.03), shadeMat, s * 0.11, 2.2, 0.32, f));
  }

  f.scale.set(1, d.h ?? 1, 1);

  return { group: root, baseMaterial };
}
