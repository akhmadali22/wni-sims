import * as THREE from "three";
import type { DisposableRegistry } from "./BoardMaterials";

const W = "#f4f1ea";

function makeMat(
  color: string,
  registry: DisposableRegistry,
  cache: Map<string, THREE.MeshStandardMaterial>,
  side: THREE.Side = THREE.FrontSide,
): THREE.MeshStandardMaterial {
  const key = `${color}:${side}`;
  const existing = cache.get(key);
  if (existing) return existing;
  const mat = registry.trackMaterial(
    new THREE.MeshStandardMaterial({ color, roughness: 0.65, side }),
  );
  cache.set(key, mat);
  return mat;
}

type LandmarkBuilder = (
  g: THREE.Group,
  reg: DisposableRegistry,
  cache: Map<string, THREE.MeshStandardMaterial>,
) => void;

function createHelpers(
  reg: DisposableRegistry,
  cache: Map<string, THREE.MeshStandardMaterial>,
) {
  const add = (
    g: THREE.Group,
    geo: THREE.BufferGeometry,
    c: string,
    x = 0,
    y = 0,
    z = 0,
    rx = 0,
    ry = 0,
    rz = 0,
    side: THREE.Side = THREE.FrontSide,
  ) => {
    reg.trackGeometry(geo);
    const m = new THREE.Mesh(geo, makeMat(c, reg, cache, side));
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = true;
    g.add(m);
    return m;
  };
  const bx = (
    g: THREE.Group,
    w: number,
    h: number,
    d: number,
    c: string,
    x = 0,
    y = 0,
    z = 0,
    rx = 0,
    ry = 0,
    rz = 0,
  ) => add(g, new THREE.BoxGeometry(w, h, d), c, x, y + h / 2, z, rx, ry, rz);

  const cy = (
    g: THREE.Group,
    rt: number,
    rb: number,
    h: number,
    c: string,
    x = 0,
    y = 0,
    z = 0,
    s = 20,
    rx = 0,
    ry = 0,
    rz = 0,
  ) => add(g, new THREE.CylinderGeometry(rt, rb, h, s), c, x, y + h / 2, z, rx, ry, rz);

  const sp = (
    g: THREE.Group,
    r: number,
    c: string,
    x: number,
    y: number,
    z: number,
    sx = 1,
    sy = 1,
    sz = 1,
  ) => {
    const m = add(g, new THREE.SphereGeometry(r, 16, 12), c, x, y, z);
    m.scale.set(sx, sy, sz);
    return m;
  };

  const dome = (g: THREE.Group, r: number, c: string, x: number, y: number, z: number) =>
    add(
      g,
      new THREE.SphereGeometry(r, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2),
      c,
      x,
      y,
      z,
    );

  const arch = (
    g: THREE.Group,
    R: number,
    t: number,
    c: string,
    x: number,
    y: number,
    z: number,
    sy = 1,
  ) => {
    const m = add(g, new THREE.TorusGeometry(R, t, 8, 32, Math.PI), c, x, y, z);
    m.scale.y = sy;
    return m;
  };

  const ln = (
    g: THREE.Group,
    a: [number, number, number],
    b: [number, number, number],
    c = "#888",
    r = 0.02,
  ) => {
    const dir = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const len = dir.length();
    if (len <= 0.0001) return;
    const geo = reg.trackGeometry(new THREE.CylinderGeometry(r, r, len, 5));
    const m = new THREE.Mesh(geo, makeMat(c, reg, cache));
    m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    g.add(m);
  };

  const hang = (
    g: THREE.Group,
    R: number,
    sy: number,
    cx: number,
    y0: number,
    z: number,
    c: string,
  ) => {
    for (let x = -R + 0.35; x < R; x += 0.35) {
      ln(
        g,
        [cx + x, y0, z],
        [cx + x, y0 + sy * Math.sqrt(Math.max(0, R * R - x * x)), z],
        c,
        0.012,
      );
    }
  };

  return { add, bx, cy, sp, dome, arch, ln, hang };
}

const LANDMARK_BUILDERS: Record<string, LandmarkBuilder> = {
  aceh: (g, reg, cache) => {
    const { bx, dome, cy } = createHelpers(reg, cache);
    bx(g, 3, 0.6, 1.4, W);
    [
      [0, 0.55],
      [-0.9, 0.45],
      [0.9, 0.45],
    ].forEach(([x, r]) => dome(g, r, "#26262b", x, 0.6, 0));
    [-1, 1].forEach((s) => {
      cy(g, 0.07, 0.09, 1.8, W, s * 1.45, 0, 0.6);
      cy(g, 0, 0.1, 0.3, "#26262b", s * 1.45, 1.8, 0.6);
    });
  },
  medan: (g, reg, cache) => {
    const { bx, dome, cy } = createHelpers(reg, cache);
    bx(g, 2.8, 0.9, 1.4, "#f1d35a");
    bx(g, 2.4, 0.25, 1.2, "#3f8f55", 0, 0.9);
    dome(g, 0.5, "#2f6fb5", 0, 1.15, 0);
    cy(g, 0.03, 0.03, 0.6, "#ccc", 0, 1.65);
    bx(g, 0.6, 0.6, 0.05, "#2a7f8a", 0, 0, 0.72);
    bx(g, 0.3, 0.4, 0.05, "#2a7f8a", -0.9, 0.2, 0.72);
    bx(g, 0.3, 0.4, 0.05, "#2a7f8a", 0.9, 0.2, 0.72);
  },
  lampung: (g, reg, cache) => {
    const { bx, cy, sp } = createHelpers(reg, cache);
    bx(g, 3, 0.5, 0.8, "#e8c040");
    [0.6, 0.9, 1.4, 0.9, 0.6].forEach((h, i) =>
      cy(g, 0, 0.32, h, "#f2b830", (i - 2) * 0.6, 0.5, 0, 4),
    );
    cy(g, 0, 0.12, 0.6, "#d33", 0, 1.9, 0, 8);
    sp(g, 0.09, "#d33", 0, 2.55, 0);
  },
  padang: (g, reg, cache) => {
    const { bx, cy } = createHelpers(reg, cache);
    bx(g, 1.3, 0.4, 1.3, "#d9d4c8");
    bx(g, 0.8, 2.6, 0.8, W, 0, 0.4);
    bx(g, 0.95, 0.55, 0.95, "#e7e7e7", 0, 3);
    cy(g, 0, 0.75, 0.9, "#8a2b2b", 0, 3.55, 0, 4, 0, Math.PI / 4);
    cy(g, 0.02, 0.04, 0.6, "#8a2b2b", 0, 4.4);
  },
  batam: (g, reg, cache) => {
    const { bx, ln } = createHelpers(reg, cache);
    bx(g, 5, 0.15, 0.7, "#b8bec2", 0, 0.5);
    bx(g, 0.2, 2.6, 0.2, W, -0.4, 0);
    [-2.3, -1.8, -1.3, -0.9, 0.1, 0.6, 1.1, 1.6, 2.1].forEach((x) =>
      ln(g, [-0.4, 2.5, 0], [x, 0.65, 0], "#9aa", 0.014),
    );
    [-2, 0, 2].forEach((x) => bx(g, 0.2, 0.5, 0.6, "#889", x, 0));
  },
  ikn: (g, reg, cache) => {
    const { bx } = createHelpers(reg, cache);
    bx(g, 3, 0.4, 1.4, "#5b8a5f");
    bx(g, 1, 1.1, 0.8, "#a7c6b0", 0, 0.4);
    [-1, 1].forEach((s) =>
      [1, 2, 3, 4].forEach((i) =>
        bx(g, 0.14, 1.7 - i * 0.2, 1, "#7fb094", s * (0.5 + i * 0.38), 0.4, 0, 0, 0, -s * 0.28),
      ),
    );
  },
  pontianak: (g, reg, cache) => {
    const { cy, add, sp, ln } = createHelpers(reg, cache);
    cy(g, 1.1, 1.4, 0.5, W);
    cy(g, 0.14, 0.18, 2.6, "#222", 0, 0.5);
    add(g, new THREE.TorusGeometry(0.4, 0.04, 8, 24), "#222", 0, 2.3, 0);
    sp(g, 0.25, "#2a2a30", 0, 3.35, 0);
    ln(g, [0, 3.1, 0], [0, 3.9, 0], "#222", 0.03);
  },
  samarinda: (g, reg, cache) => {
    const { bx, arch, hang } = createHelpers(reg, cache);
    bx(g, 5, 0.18, 0.8, "#999", 0, 0.4);
    [-0.3, 0.3].forEach((z) => {
      arch(g, 2.4, 0.07, "#7a8a96", 0, 0.5, z, 0.55);
      hang(g, 2.4, 0.55, 0, 0.5, z, "#7a8a96");
    });
    [-1.6, 1.6].forEach((x) => bx(g, 0.3, 0.4, 0.9, "#777", x, 0));
  },
  balikpapan: (g, reg, cache) => {
    const { sp } = createHelpers(reg, cache);
    sp(g, 1, "#555", 0, 0.6, 0, 1.2, 0.8, 1);
    sp(g, 0.55, "#1b1b1e", 0, 1.6, 0, 1, 1.3, 0.9);
    sp(g, 0.4, "#1b1b1e", 0, 2.45, 0.15);
    sp(g, 0.13, "#1b1b1e", -0.3, 2.8, 0.1);
    sp(g, 0.13, "#1b1b1e", 0.3, 2.8, 0.1);
    sp(g, 0.17, "#c9a46a", 0, 2.38, 0.5);
    sp(g, 0.2, "#e3b04b", 0, 1.9, 0.4, 1.1, 0.7, 0.3);
  },
  palangkaraya: (g, reg, cache) => {
    const { bx, cy, sp } = createHelpers(reg, cache);
    bx(g, 1.4, 0.8, 1.4, "#333");
    bx(g, 0.9, 0.6, 0.9, "#444", 0, 0.8);
    cy(g, 0.22, 0.3, 1.2, "#1f1f1f", 0, 1.4);
    sp(g, 0.17, "#222", 0, 2.75, 0);
    bx(g, 0.1, 0.6, 0.1, "#222", 0.32, 2.0, 0, 0, 0, -0.5);
    bx(g, 0.1, 0.5, 0.1, "#222", -0.3, 2.0, 0, 0, 0, 0.2);
  },
  makassar: (g, reg, cache) => {
    const { bx, cy } = createHelpers(reg, cache);
    bx(g, 3, 0.5, 0.9, "#8a5a30", 0, 0.1);
    bx(g, 0.8, 0.4, 0.8, "#8a5a30", 1.7, 0.2, 0, 0, 0, 0.3);
    [-0.6, 0.7].forEach((x) => {
      cy(g, 0.04, 0.05, 2.4, "#6b4423", x, 0.5, 0, 8);
      bx(g, 1, 1.6, 0.04, "#f6f3ea", x + 0.1, 0.8, 0, 0, 0, -0.05);
    });
    bx(g, 1.3, 0.05, 0.05, "#6b4423", 2.2, 0.8, 0, 0, 0, 0.3);
  },
  palu: (g, reg, cache) => {
    const { bx, arch, hang } = createHelpers(reg, cache);
    bx(g, 5, 0.15, 0.9, "#9a9a9a", 0, 0.4);
    [
      [-1.25, "#f5c518"],
      [1.25, "#e8861a"],
    ].forEach(([x, c]) =>
      [-0.4, 0.4].forEach((z) => {
        arch(g, 1.2, 0.09, c as string, x as number, 0.45, z, 1.1);
        hang(g, 1.2, 1.1, x as number, 0.5, z, "#e6b020");
      }),
    );
  },
  kendari: (g, reg, cache) => {
    const { cy } = createHelpers(reg, cache);
    cy(g, 0.9, 1, 0.3, "#d8d8c8");
    cy(g, 0.25, 0.55, 2.8, "#cfe3f5", 0, 0.3, 0, 8);
    cy(g, 0.55, 0.55, 0.12, "#fff", 0, 2.5);
    cy(g, 0.3, 0.28, 0.3, "#3b7dd8", 0, 3.1);
    cy(g, 0.02, 0.06, 0.7, "#fff", 0, 3.4);
  },
  gorontalo: (g, reg, cache) => {
    const { bx, cy } = createHelpers(reg, cache);
    [-0.6, 0.6].forEach((x) => bx(g, 0.25, 1, 0.25, "#4a5260", x, 0));
    bx(g, 1.6, 0.3, 0.5, "#4a5260", 0, 1);
    cy(g, 0.2, 0.5, 2.8, "#444c58", 0, 1.3, 0, 4, 0, Math.PI / 4);
    cy(g, 0.5, 0.5, 0.12, "#aab", 0, 2.3);
    cy(g, 0.35, 0.35, 0.12, "#aab", 0, 3.1);
    cy(g, 0, 0.2, 0.5, "#444c58", 0, 4.1);
  },
  manado: (g, reg, cache) => {
    const { cy, sp, bx } = createHelpers(reg, cache);
    cy(g, 0.5, 0.7, 0.8, "#b9a98d");
    cy(g, 0.2, 0.38, 1.8, W, 0, 0.8);
    sp(g, 0.18, W, 0, 2.8, 0);
    [-1, 1].forEach((s) => bx(g, 0.95, 0.1, 0.1, W, s * 0.5, 2.35, 0, 0, 0, s * 0.75));
  },
  merauke: (g, reg, cache) => {
    const { cy, add, bx } = createHelpers(reg, cache);
    cy(g, 1.8, 1.9, 0.7, "#3a2a5a");
    add(g, new THREE.TorusGeometry(1.4, 0.13, 8, 32), "#8a5acb", 0, 0.9, 0, Math.PI / 2);
    add(g, new THREE.TorusGeometry(0.8, 0.1, 8, 32), "#4f7fe0", 0, 1.1, 0, Math.PI / 2);
    bx(g, 3.2, 0.1, 0.5, "#5a6ccf", 0, 0.85, 0, 0, 0.6, 0);
    bx(g, 3.2, 0.1, 0.5, "#5a6ccf", 0, 1.0, 0, 0, -0.6, 0);
  },
  timika: (g, reg, cache) => {
    const { bx } = createHelpers(reg, cache);
    bx(g, 2.2, 0.5, 0.8, "#333");
    bx(g, 0.55, 2.6, 0.4, "#262a30", -0.6, 0.5);
    bx(g, 0.55, 2.3, 0.4, "#262a30", 0.6, 0.5);
    bx(g, 0.7, 1.5, 0.3, "#4a4f58", 0, 0.5, 0.2);
    [-0.7, -0.5, 0.5, 0.7].forEach((x) => bx(g, 0.1, 0.5, 0.1, "#262a30", x, 2.9));
  },
  jayapura: (g, reg, cache) => {
    const { bx, arch, hang } = createHelpers(reg, cache);
    bx(g, 5, 0.15, 0.8, "#aaa", 0, 0.4);
    [-0.8, 0.8].forEach((x) =>
      [-0.35, 0.35].forEach((z) => {
        arch(g, 1.5, 0.09, "#e04a2e", x, 0.45, z, 0.75);
        hang(g, 1.5, 0.75, x, 0.5, z, "#e04a2e");
      }),
    );
  },
  manokwari: (g, reg, cache) => {
    const { bx, cy } = createHelpers(reg, cache);
    bx(g, 3, 0.4, 1.2, "#444");
    [-1, 1].forEach((s) => bx(g, 0.15, 2, 0.15, "#e6c230", s * 0.95, 0.4, 0, 0, 0, -s * 0.1));
    bx(g, 2.2, 1, 0.2, "#2a5aa8", 0, 1.8);
    bx(g, 1.8, 0.35, 0.22, "#fff", 0, 2.1);
    for (let i = 0; i < 5; i += 1) {
      cy(g, 0.05, 0.05, 0.45, "#e6c230", -0.8 + i * 0.4, 2.8);
    }
  },
  sorong: (g, reg, cache) => {
    const { cy, add } = createHelpers(reg, cache);
    cy(g, 1.7, 1.7, 0.2, "#3d8bd1");
    cy(g, 1.9, 1.9, 0.12, "#ddd");
    const pts = [
      [0.75, 0],
      [0.35, 0.5],
      [0.15, 1.3],
      [0.25, 1.9],
      [0.7, 2.6],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    add(g, new THREE.LatheGeometry(pts, 20), "#d9522e", 0, 0.2, 0, 0, 0, 0, THREE.DoubleSide);
  },
  jakarta: (g, reg, cache) => {
    const { bx, cy } = createHelpers(reg, cache);
    bx(g, 3, 0.4, 3, "#e3ddd0");
    bx(g, 1.8, 0.7, 1.8, W, 0, 0.4);
    cy(g, 0.2, 0.3, 3.8, "#f0ede4", 0, 1.1, 0, 4, 0, Math.PI / 4);
    cy(g, 0.45, 0.25, 0.2, "#ddd", 0, 4.9);
    cy(g, 0, 0.22, 0.6, "#ffc83a", 0, 5.1);
  },
  bandung: (g, reg, cache) => {
    const { bx, cy, sp } = createHelpers(reg, cache);
    bx(g, 3.4, 0.9, 1.2, W);
    bx(g, 3.4, 0.15, 1.3, "#b34a3a", 0, 0.9);
    bx(g, 0.8, 1.2, 0.8, "#eeeae0", 0, 0.9);
    cy(g, 0, 0.6, 0.6, "#6f7f89", 0, 2.1, 0, 4, 0, Math.PI / 4);
    cy(g, 0.02, 0.02, 0.5, "#bbb", 0, 2.7);
    sp(g, 0.1, "#ccc", 0, 3.25, 0);
    [-1.4, 1.4].forEach((x) => bx(g, 0.6, 1.2, 1.3, "#eeeae0", x, 0.9));
  },
  solo: (g, reg, cache) => {
    const { bx, cy } = createHelpers(reg, cache);
    bx(g, 3.2, 0.25, 1.4, "#e8e1d0");
    for (let i = 0; i < 6; i += 1) {
      cy(g, 0.07, 0.07, 0.8, "#3fb8c9", -1.3 + i * 0.52, 0.25, 0.55, 10);
    }
    bx(g, 3.4, 0.25, 1.6, "#2a95a8", 0, 1.05);
    bx(g, 2.4, 0.3, 1.2, "#7fd3de", 0, 1.3);
    bx(g, 0.7, 1.2, 0.7, "#e4ecef", -1.4, 1.3);
    cy(g, 0, 0.55, 0.45, "#2a95a8", -1.4, 2.5, 0, 4, 0, Math.PI / 4);
  },
  yogyakarta: (g, reg, cache) => {
    const { bx, cy } = createHelpers(reg, cache);
    bx(g, 1.1, 0.5, 1.1, W);
    cy(g, 0.32, 0.36, 1.2, W, 0, 0.5, 0, 8);
    cy(g, 0.4, 0.4, 0.08, "#ccc", 0, 1);
    cy(g, 0, 0.34, 1.4, W, 0, 1.7, 0, 8);
  },
  surabaya: (g, reg, cache) => {
    const SV = (x: number, y: number, z = 0) =>
      new THREE.Vector3((x - 245) / 100, (850 - y) / 100, z);
    const makeMesh = (geo: THREE.BufferGeometry, color: string) => {
      reg.trackGeometry(geo);
      const m = new THREE.Mesh(geo, makeMat(color, reg, cache));
      m.castShadow = true;
      return m;
    };
    const sweep = (
      pts: THREE.Vector3[],
      prof: (t: number) => [number, number],
      rings = 70,
      seg = 16,
    ) => {
      const cu = new THREE.CatmullRomCurve3(pts);
      const fr = cu.computeFrenetFrames(rings, false);
      const P: number[] = [];
      const I: number[] = [];
      for (let i = 0; i <= rings; i += 1) {
        const t = i / rings;
        const p = cu.getPoint(t);
        const q = prof(t);
        const N = fr.normals[i];
        const B = fr.binormals[i];
        for (let j = 0; j < seg; j += 1) {
          const u = (j / seg) * 6.2832;
          const c = Math.cos(u) * q[0];
          const s = Math.sin(u) * q[1];
          P.push(
            p.x + N.x * c + B.x * s,
            p.y + N.y * c + B.y * s,
            p.z + N.z * c + B.z * s,
          );
        }
      }
      for (let i = 0; i < rings; i += 1) {
        for (let j = 0; j < seg; j += 1) {
          const a = i * seg + j;
          const b = i * seg + ((j + 1) % seg);
          const c = (i + 1) * seg + j;
          const d = (i + 1) * seg + ((j + 1) % seg);
          I.push(a, b, c, b, d, c);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
      geo.setIndex(I);
      geo.computeVertexNormals();
      return { geo, cu, fr, rings };
    };
    const mergeGeos = (list: THREE.BufferGeometry[]) => {
      const P: number[] = [];
      const N: number[] = [];
      const I: number[] = [];
      let o = 0;
      list.forEach((geo) => {
        const p = geo.attributes.position;
        const n = geo.attributes.normal;
        for (let i = 0; i < p.count; i += 1) {
          P.push(p.getX(i), p.getY(i), p.getZ(i));
          N.push(n.getX(i), n.getY(i), n.getZ(i));
        }
        if (geo.index) {
          for (let i = 0; i < geo.index.count; i += 1) {
            I.push(geo.index.getX(i) + o);
          }
        } else {
          for (let i = 0; i < p.count; i += 1) {
            I.push(i + o);
          }
        }
        o += p.count;
        geo.dispose();
      });
      const out = new THREE.BufferGeometry();
      out.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
      out.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
      out.setIndex(I);
      return out;
    };

    const prof = (t: number): [number, number] => {
      const w =
        (t < 0.38
          ? 0.3 * Math.pow(Math.sin((t / 0.38) * 1.5708), 0.55)
          : 0.3 * Math.pow(1 - (t - 0.38) / 0.62, 1.15) + 0.018) * 0.92;
      return [w, w * 0.82];
    };
    const ang = (cu: THREE.CatmullRomCurve3, t: number) => {
      const d = cu.getTangent(t);
      return Math.atan2(-d.x, d.y);
    };
    const fin = (
      path: (s: THREE.Shape) => void,
      c: string,
      cu: THREE.CatmullRomCurve3,
      f: number,
      a: number,
      sc: number,
      off: number,
    ) => {
      const s = new THREE.Shape();
      path(s);
      const e = new THREE.ExtrudeGeometry(s, {
        depth: 0.05,
        bevelEnabled: true,
        bevelThickness: 0.025,
        bevelSize: 0.025,
        bevelSegments: 2,
        curveSegments: 10,
      });
      e.translate(0, 0, -0.025);
      const o = makeMesh(e, c);
      const p = cu.getPoint(f);
      o.position.set(p.x - Math.sin(a) * off, p.y + Math.cos(a) * off, p.z);
      o.rotation.z = a;
      o.scale.setScalar(sc);
      g.add(o);
    };
    const dP = (s: THREE.Shape) => {
      s.moveTo(-0.12, 0);
      s.quadraticCurveTo(-0.02, 0.35, 0.24, 0.64);
      s.quadraticCurveTo(0.2, 0.3, 0.2, 0);
      s.closePath();
    };
    const pP = (s: THREE.Shape) => {
      s.moveTo(-0.08, 0);
      s.quadraticCurveTo(-0.14, 0.5, 0, 0.95);
      s.quadraticCurveTo(0.2, 0.5, 0.1, 0);
      s.closePath();
    };
    const tP = (s: THREE.Shape) => {
      s.moveTo(-0.07, 0);
      s.quadraticCurveTo(-0.15, 0.25, -0.42, 0.78);
      s.quadraticCurveTo(-0.12, 0.55, 0, 0.42);
      s.quadraticCurveTo(0.12, 0.55, 0.42, 0.78);
      s.quadraticCurveTo(0.15, 0.25, 0.07, 0);
      s.closePath();
    };

    const up = new THREE.Vector3(0, 1, 0);
    const Q = new THREE.Quaternion();
    const Mx = new THREE.Matrix4();
    const sph = new THREE.SphereGeometry(1, 8, 6);
    const cone = new THREE.ConeGeometry(1, 1, 6, 1);

    // Hiu (Sura): lengkung atas huruf S
    const sharkPts = [
      [266, 472],
      [225, 442],
      [150, 392],
      [118, 312],
      [148, 230],
      [226, 184],
      [300, 168],
    ].map(([x, y], i) => SV(x, y, 0.2 + 0.04 * Math.sin(i)));
    const sA = sweep(sharkPts, prof, 72, 16);
    g.add(makeMesh(sA.geo, "#e3e3e1"));
    fin(dP, "#e3e3e1", sA.cu, 0.45, ang(sA.cu, 0.45) + 1.5708, 1.15, 0.17);
    fin(pP, "#e3e3e1", sA.cu, 0.3, ang(sA.cu, 0.3) + 2.1, 1, 0);
    fin(tP, "#e3e3e1", sA.cu, 0.985, ang(sA.cu, 0.985), 1.3, 0);

    // Buaya (Baya): lengkung bawah huruf S
    const crocPts = [
      [236, 420],
      [262, 466],
      [312, 522],
      [346, 584],
      [336, 648],
      [286, 692],
      [216, 692],
      [166, 652],
      [154, 592],
    ].map(([x, y], i) => SV(x, y, 0.45 + 0.04 * Math.sin(i * 1.5)));
    const L2 = (a: number, b: number, t: number) => a + (b - a) * t;
    const cp = (t: number): [number, number] => {
      let w: number;
      if (t < 0.07) w = 0.035 + t * 0.7;
      else if (t < 0.2) w = 0.085;
      else if (t < 0.3) w = L2(0.085, 0.2, (t - 0.2) / 0.1);
      else w = 0.2 * Math.pow(1 - (t - 0.3) / 0.7, 1.15) + 0.012;
      return [w, w * 0.8];
    };
    const sC = sweep(crocPts, cp, 80, 14);
    g.add(makeMesh(sC.geo, "#9fa1a2"));

    const jawPts = [
      [270, 470],
      [252, 456],
      [234, 448],
      [218, 446],
    ].map(([x, y]) => SV(x, y, 0.45));
    const sJaw = sweep(
      jawPts,
      (t) => {
        const w = 0.055 * Math.sin(Math.PI * Math.min(1, t * 0.85 + 0.1)) + 0.006;
        return [w, w * 0.8];
      },
      24,
      10,
    );
    g.add(makeMesh(sJaw.geo, "#8d8f90"));

    const cs: THREE.BufferGeometry[] = [];
    for (let i = 8; i <= sC.rings - 4; i += 2) {
      const t = i / sC.rings;
      const p = sC.cu.getPoint(t);
      const T = sC.cu.getTangent(t);
      const q = cp(t);
      const c = [
        sC.fr.normals[i],
        sC.fr.normals[i].clone().negate(),
        sC.fr.binormals[i],
        sC.fr.binormals[i].clone().negate(),
      ].reduce((m, v) => (v.z > m.z ? v : m));
      const per = new THREE.Vector3().crossVectors(T, c).normalize();
      for (const r of [-0.45, 0, 0.45]) {
        const d = c.clone().multiplyScalar(Math.cos(r)).addScaledVector(per, Math.sin(r)).normalize();
        const rad = Math.max(q[0], q[1]);
        const sc = Math.max(0.012, rad * 0.2);
        Q.setFromUnitVectors(up, d);
        Mx.compose(p.clone().addScaledVector(d, rad * 0.98), Q, new THREE.Vector3(sc, sc * 2.2, sc));
        cs.push(cone.clone().applyMatrix4(Mx));
      }
    }
    g.add(makeMesh(mergeGeos(cs), "#9fa1a2"));

    // Enam tentakel dengan suction cups
    const tentacleSpecs: [[number, number][], number, number][] = [
      [[[185, 790], [170, 650], [150, 530], [188, 410], [218, 300], [205, 215], [216, 128]], -0.45, 0.2],
      [[[300, 740], [310, 620], [292, 500], [286, 400], [296, 300], [286, 215]], -0.5, 0.16],
      [[[330, 790], [350, 680], [395, 560], [420, 450], [395, 360], [445, 262]], -0.5, 0.21],
      [[[140, 790], [110, 745], [90, 700], [76, 655]], 0.5, 0.13],
      [[[390, 785], [410, 735], [392, 712], [376, 722]], 0.45, 0.1],
      [[[215, 780], [170, 700], [140, 620], [165, 540], [186, 500]], -0.35, 0.14],
    ];
    tentacleSpecs.forEach(([pts, z, R], n) => {
      const tp = (t: number): [number, number] => {
        const w = R * Math.pow(1 - t, 0.85) * (1 + 0.12 * Math.sin(t * 14)) + 0.006;
        return [w, w];
      };
      const gt = sweep(
        pts.map(([x, y], i) => SV(x, y, z + 0.14 * Math.sin(i * 1.7 + n))),
        tp,
        64,
        12,
      );
      g.add(makeMesh(gt.geo, "#4a4b4e"));
      const cups: THREE.BufferGeometry[] = [];
      for (let i = 6; i < gt.rings - 6; i += 3) {
        const t = i / gt.rings;
        const p = gt.cu.getPoint(t);
        const w = tp(t)[0];
        for (const r of [-0.55, 0.55]) {
          const d = gt.fr.normals[i]
            .clone()
            .multiplyScalar(Math.cos(r))
            .addScaledVector(gt.fr.binormals[i], Math.sin(r))
            .normalize();
          const sc = w * 0.3;
          Q.setFromUnitVectors(up, d);
          Mx.compose(p.clone().addScaledVector(d, w * 0.93), Q, new THREE.Vector3(sc, sc * 0.5, sc));
          cups.push(sph.clone().applyMatrix4(Mx));
        }
      }
      g.add(makeMesh(mergeGeos(cups), "#6c6d70"));
    });

    sph.dispose();
    cone.dispose();

    // Alas batu tidak beraturan
    const blob = (cx: number, cy: number, sx: number, sy: number, sz: number, seed: number) => {
      const e = new THREE.SphereGeometry(1, 32, 16);
      const p = e.attributes.position;
      const v = new THREE.Vector3();
      for (let i = 0; i < p.count; i += 1) {
        v.fromBufferAttribute(p, i);
        const k =
          1 +
          0.14 * Math.sin(v.x * 3.1 + seed) * Math.cos(v.z * 2.7 + seed * 0.7) +
          0.08 * Math.sin(v.x * 7 + v.y * 5 + seed) * Math.sin(v.z * 6.1) +
          0.04 * Math.sin(v.x * 17 + v.z * 13 + seed);
        v.multiplyScalar(k);
        if (v.y < -0.35) v.y = -0.35 + (v.y + 0.35) * 0.1;
        p.setXYZ(i, v.x * sx, v.y * sy, v.z * sz);
      }
      e.computeVertexNormals();
      const o = makeMesh(e, "#2b2c2f");
      o.position.copy(SV(cx, cy, 0.05));
      g.add(o);
    };
    blob(262, 792, 2.15, 0.42, 1.2, 1.3);
    blob(255, 745, 1.05, 0.6, 0.75, 4.1);
    blob(420, 820, 0.55, 0.22, 0.5, 2.2);
    blob(110, 800, 0.5, 0.2, 0.45, 5.5);
  },
};

/**
 * Membangun landmark 3D khas tiap kota dan menormalisasi skalanya agar pas
 * di zona luar petak papan tanpa menghalangi pion.
 */
export function buildCityLandmarkMesh(
  cityName: string,
  registry: DisposableRegistry,
  fitSize = 0.54,
): THREE.Group | null {
  const key = cityName.trim().toLowerCase();
  const builder = LANDMARK_BUILDERS[key];
  if (!builder) return null;

  const raw = new THREE.Group();
  const matCache = new Map<string, THREE.MeshStandardMaterial>();
  builder(raw, registry, matCache);

  const box = new THREE.Box3().setFromObject(raw);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  raw.position.set(-center.x, -box.min.y, -center.z);

  const wrapper = new THREE.Group();
  wrapper.name = `Landmark-${cityName}`;
  wrapper.add(raw);
  const maxDim = Math.max(size.x, size.y, size.z, 0.01);
  wrapper.scale.setScalar(fitSize / maxDim);
  return wrapper;
}
