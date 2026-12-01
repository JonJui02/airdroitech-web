import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  Vector3,
  type Object3D,
} from 'three';

/**
 * Low-poly building blocks for the story world.
 *
 * The deck this scene comes from drew every box, cone and cylinder as its own
 * mesh: about 600 draw calls a frame, twice that with shadows. That is fine on
 * a laptop running one slide and wasteful on a phone running a homepage.
 *
 * So scenery is built in two steps. `piece()` places a shape exactly as the
 * deck did, but only records its colour. `bake()` then merges every piece
 * under a group into at most two meshes, coloured per vertex: one that casts a
 * shadow and one that does not. The whole static world becomes two draw calls,
 * and each moving part (a turbine rotor, the figure's arm) becomes one.
 */

/**
 * The scene's colours. Brand tokens only (tailwind.config.ts), written as
 * `#` strings so scripts/brand-check.mjs checks every one of them. The deck's
 * off-palette grass, sky and skin tones are not carried over.
 */
export const INK = {
  grass: '#4f9934', // green-600
  grassDeep: '#3c7628', // green-700
  soil: '#235e42', // teal-700
  rock: '#1a452f', // teal-800
  stone: '#e9ebec', // grey-100
  silver: '#b9bdc0', // grey-300: the laptop
  white: '#fcfef9',
  leaf: '#d7ebe1', // teal-100
  teal: '#2f7f59', // teal-600
  tealDeep: '#235e42', // teal-700
  green: '#4f9934',
  grey: '#8e9093', // grey-400
  dark: '#123122', // teal-900
  ink: '#424547', // grey-700
  hair: '#2b2e30', // grey-800
  face: '#f5f6f7', // grey-50: the figure is stylised, not skin-toned
  glow: '#8fc4ac', // teal-300
} as const;

/** One shared stand-in; pieces are never drawn, only baked. */
const BLANK = new MeshLambertMaterial();

interface PieceData {
  /** Colour to bake in. Its presence marks a mesh as an unbaked piece. */
  c?: string;
  cast?: boolean;
}

/** Places one shape. It is not drawn until its group is baked. */
export function piece(
  geo: BufferGeometry,
  color: string,
  x: number,
  y: number,
  z: number,
  parent: Object3D,
  cast = true,
): Mesh {
  const m = new Mesh(geo, BLANK);
  m.position.set(x, y, z);
  const data = m.userData as PieceData;
  data.c = color;
  data.cast = cast;
  parent.add(m);
  return m;
}

/** The one material every baked mesh shares. */
export function bakedMaterial(): MeshLambertMaterial {
  return new MeshLambertMaterial({ vertexColors: true, flatShading: true });
}

/**
 * Merges every unbaked piece under `root` into at most two meshes, in `root`'s
 * own space, and removes the pieces. Pieces inside a group that was baked
 * earlier are already gone, so bake moving parts first and the world last.
 */
export function bake(root: Object3D, material: MeshLambertMaterial): void {
  root.updateWorldMatrix(true, true);
  const inverse = new Matrix4().copy(root.matrixWorld).invert();
  const local = new Matrix4();
  const v = new Vector3();
  const colour = new Color();

  // Count first, so each bucket is one typed array of the right size instead
  // of a growing list that is copied at the end.
  const pieces: { mesh: Mesh; geo: BufferGeometry; cast: boolean }[] = [];
  const counts = { cast: 0, flat: 0 };
  root.traverse((o) => {
    const data = o.userData as PieceData;
    if (!(o instanceof Mesh) || data.c === undefined) return;
    const source: BufferGeometry = o.geometry;
    const geo = source.index ? source.toNonIndexed() : source;
    const cast = data.cast === true;
    counts[cast ? 'cast' : 'flat'] += geo.getAttribute('position').count;
    pieces.push({ mesh: o, geo, cast });
  });

  const buckets = {
    cast: { pos: new Float32Array(counts.cast * 3), col: new Float32Array(counts.cast * 3), at: 0 },
    flat: { pos: new Float32Array(counts.flat * 3), col: new Float32Array(counts.flat * 3), at: 0 },
  };

  for (const { mesh, geo, cast } of pieces) {
    const bucket = cast ? buckets.cast : buckets.flat;
    local.multiplyMatrices(inverse, mesh.matrixWorld);
    colour.set((mesh.userData as PieceData).c ?? INK.white);
    const p = geo.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      v.set(p.getX(i), p.getY(i), p.getZ(i)).applyMatrix4(local);
      bucket.pos[bucket.at] = v.x;
      bucket.pos[bucket.at + 1] = v.y;
      bucket.pos[bucket.at + 2] = v.z;
      bucket.col[bucket.at] = colour.r;
      bucket.col[bucket.at + 1] = colour.g;
      bucket.col[bucket.at + 2] = colour.b;
      bucket.at += 3;
    }
    if (geo !== mesh.geometry) geo.dispose();
    mesh.removeFromParent();
    mesh.geometry.dispose();
  }

  for (const cast of [true, false]) {
    const b = cast ? buckets.cast : buckets.flat;
    if (b.pos.length === 0) continue;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(b.pos, 3));
    g.setAttribute('color', new BufferAttribute(b.col, 3));
    g.computeVertexNormals();
    const merged = new Mesh(g, material);
    merged.castShadow = cast;
    merged.receiveShadow = true;
    root.add(merged);
  }
}

/** Seeded, so the trees stand in the same place on every visit. */
export function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** Checked array access: `noUncheckedIndexedAccess` is on. */
export function pickAt<T>(items: readonly T[], i: number): T {
  const item = items[i];
  if (item === undefined) throw new RangeError(`index ${i} is outside 0..${items.length - 1}`);
  return item;
}
