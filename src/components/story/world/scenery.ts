import {
  BoxGeometry,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  EdgesGeometry,
  ExtrudeGeometry,
  Group,
  IcosahedronGeometry,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  Path,
  PlaneGeometry,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type Scene,
} from 'three';
import { INK, bake, bakedMaterial, pickAt, piece, seeded } from './build';

/**
 * The island chain: seven islands, the bridges between them, and what stands
 * on each. Ported from the deck "The Airdroitechie Journey", minus its
 * internal stop, and recoloured to brand tokens.
 *
 * Island order must match STORY in ../story.ts.
 */

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);

/** Island centres. The last one stands higher: it is the summit. */
export const SITES: readonly Vector3[] = [
  V(-51, 0, 6),
  V(-34, 0, 0),
  V(-17, 0, -6),
  V(0, 0, -2),
  V(17, 0, -8),
  V(34, 0, -2),
  V(50, 2.5, -7),
];

/** Where the figure stands on each island. */
export const STANDS: readonly Vector3[] = SITES.map((s) => s.clone().add(V(0, 0, 3)));

export const islandRadius = (i: number) => (i === SITES.length - 1 ? 6.5 : 7.5);

export interface Figure {
  root: Group;
  legL: Group;
  legR: Group;
  armL: Group;
  armR: Group;
}

/**
 * Something on an island the visitor can touch. `id` matches a spot of the
 * same id on that stop in story.ts; the spot's label is pinned to `anchor`.
 * `front` and `into`, in the island's space at ground level, are where the
 * figure walks to stand before it, and then on into it, when the visitor
 * follows its link.
 */
export interface SpotAnchor {
  stop: number;
  id: string;
  anchor: Object3D;
  front: Vector3;
  into: Vector3;
  /**
   * The object's own outline, in the island's space: its centre on the
   * ground, half its width, and its height. A pointer inside it is on the
   * object, so it can be hovered and pressed like its label.
   */
  hit: { x: number; z: number; w: number; h: number };
  /** A door leaf on a hinge, if the object has one: it swings open to let the figure in. */
  door?: Group;
  /**
   * The figure walks up and stands beside the object instead of going into
   * it: there is no inside to a laptop.
   */
  stay: boolean;
}

interface SpotOptions {
  /** Where the figure ends its walk in. Default: just past the object's centre. */
  into?: Vector3;
  /** Where the figure stands before it. Default: 1.2 in front of its centre. */
  front?: Vector3;
  /** Half the object's width, and its height, where the defaults do not fit. */
  w?: number;
  h?: number;
  door?: Group;
  stay?: boolean;
}

/** A product's screen. It is dark until its picture has loaded. */
export interface Screen {
  material: MeshBasicMaterial;
  /** The picture, under /public. */
  src: string;
}

export interface Pulse {
  mesh: Mesh;
  route: readonly (readonly [number, number])[];
  t: number;
}

export interface Ring {
  mesh: Mesh;
  material: MeshLambertMaterial;
  t: number;
}

export interface Scenery {
  hero: Figure;
  rotors: Group[];
  clouds: Group[];
  sunDisc: Mesh;
  sunMaterial: MeshBasicMaterial;
  anchors: SpotAnchor[];
  /** Air, Droi, Tech: each swells in turn while the figure is at stop 1. */
  monuments: Group[];
  air: Group;
  tech: Group;
  bubble: Group;
  pulses: Pulse[];
  rings: Ring[];
  /** Where the Beam's rings start, in its island's space. */
  beam: Vector3;
  /** The laptop's and the console's screens. */
  screens: Screen[];
}

export function buildScenery(scene: Scene): Scenery {
  const rand = seeded(7);
  const baked = bakedMaterial();
  const anchors: SpotAnchor[] = [];
  const rotors: Group[] = [];
  const clouds: Group[] = [];
  const pulses: Pulse[] = [];
  const rings: Ring[] = [];

  /**
   * Pins a spot over (x, y, z). By default the figure stands 1.2 in front of
   * the object and walks 0.3 past its centre; `into` overrides the second,
   * for a gate to be walked right through.
   */
  const spot = (
    stop: number,
    id: string,
    parent: Object3D,
    x: number,
    y: number,
    z: number,
    options: SpotOptions = {},
  ) => {
    const anchor = new Object3D();
    anchor.position.set(x, y, z);
    parent.add(anchor);
    anchors.push({
      stop,
      id,
      anchor,
      front: options.front ?? V(x, 0, z + 1.2),
      into: options.into ?? V(x, 0, z - 0.3),
      // The label floats a little above the object, so the object ends below it.
      hit: { x, z, w: options.w ?? 1.4, h: options.h ?? Math.max(1, y - 0.5) },
      door: options.door,
      stay: options.stay === true,
    });
  };

  /**
   * A door leaf hung on its left edge, so turning the group swings it inward.
   * Behind it goes a dark panel: an open door shows a doorway, not the wall.
   */
  const hinged = (
    parent: Object3D,
    x: number,
    z: number,
    width: number,
    height: number,
    colour: string,
  ) => {
    piece(new BoxGeometry(width, height, 0.03), INK.dark, x, height / 2, z - 0.04, parent, false);
    const leaf = moving(parent, x - width / 2, 0, z);
    piece(new BoxGeometry(width, height, 0.07), colour, width / 2, height / 2, 0, leaf);
    piece(new SphereGeometry(0.07, 6, 6), INK.leaf, width * 0.82, height * 0.48, 0.07, leaf, false);
    bake(leaf, baked);
    return leaf;
  };

  /** A group whose pieces are merged on their own, because it moves. */
  const moving = (parent: Object3D, x: number, y: number, z: number) => {
    const g = new Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  };

  /* ---------------- islands ---------------- */

  const tree = (x: number, z: number, s: number, parent: Object3D) => {
    piece(new CylinderGeometry(0.12 * s, 0.16 * s, 1.1 * s, 6), INK.grey, x, 0.55 * s, z, parent);
    piece(new ConeGeometry(0.9 * s, 1.6 * s, 7), rand() > 0.5 ? INK.teal : INK.tealDeep, x, 1.7 * s, z, parent);
    piece(new ConeGeometry(0.65 * s, 1.2 * s, 7), INK.teal, x, 2.5 * s, z, parent);
  };

  const islands = SITES.map((centre, i) => {
    const r = islandRadius(i);
    const g = new Group();
    g.position.copy(centre);
    scene.add(g);
    piece(new CylinderGeometry(r, r * 0.96, 1.2, 11), INK.grass, 0, -0.6, 0, g, false);
    piece(new CylinderGeometry(r * 0.96, r * 0.88, 1.1, 11), INK.soil, 0, -1.75, 0, g, false);
    const under = piece(new ConeGeometry(r * 0.88, r * 1.25, 11), INK.rock, 0, -2.3 - r * 0.62, 0, g, false);
    under.rotation.x = Math.PI;
    for (let k = 0; k < 6; k++) {
      const a = rand() * Math.PI * 2;
      const rr = 2 + rand() * (r - 3);
      piece(new ConeGeometry(0.25, 0.5, 5), INK.grassDeep, Math.cos(a) * rr, 0.25, Math.sin(a) * rr, g, false);
    }
    // Trees round the back half only, so they never stand in front of the stop.
    let placed = 0;
    let tries = 0;
    while (placed < 5 && tries < 40) {
      tries++;
      const a = rand() * Math.PI * 2;
      const rr = 5.2 + rand() * (r - 6.2);
      const x = Math.cos(a) * rr;
      const z = Math.sin(a) * rr;
      if (z > 1) continue;
      tree(x, z, 0.8 + rand() * 0.5, g);
      placed++;
    }
    return g;
  });
  const island = (i: number) => pickAt(islands, i);

  const turbine = (x: number, z: number, parent: Object3D) => {
    piece(new CylinderGeometry(0.08, 0.14, 6, 6), INK.white, x, 3, z, parent);
    const hub = moving(parent, x, 6.1, z + 0.2);
    piece(new SphereGeometry(0.2, 8, 6), INK.white, 0, 0, 0, hub);
    for (let k = 0; k < 3; k++) {
      const arm = new Group();
      arm.rotation.z = (k * Math.PI * 2) / 3;
      hub.add(arm);
      piece(new BoxGeometry(0.22, 2.4, 0.06), INK.white, 0, 1.2, 0, arm);
    }
    bake(hub, baked);
    hub.rotation.z = rand() * 3;
    rotors.push(hub);
  };
  turbine(-5.4, -4.2, island(0));
  turbine(5.8, -4, island(2));
  turbine(-5.6, -3.8, island(4));
  turbine(5.6, -4.2, island(5));

  /* ---------------- bridges ---------------- */

  for (let i = 0; i < STANDS.length - 1; i++) {
    const a = pickAt(STANDS, i).clone().add(V(0, -0.05, 0));
    const b = pickAt(STANDS, i + 1).clone().add(V(0, -0.05, 0));
    const len = a.distanceTo(b);
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const deck = piece(new BoxGeometry(1.8, 0.22, len), INK.stone, mid.x, mid.y, mid.z, scene);
    deck.lookAt(b);
    const dir = b.clone().sub(a).normalize();
    const side = V(dir.z, 0, -dir.x).multiplyScalar(1.05);
    for (let p = 1; p < len; p += 2.2) {
      const pt = a.clone().add(dir.clone().multiplyScalar(p));
      piece(new CylinderGeometry(0.06, 0.06, 0.7, 5), INK.grey, pt.x + side.x, pt.y + 0.35, pt.z + side.z, scene);
      piece(new CylinderGeometry(0.06, 0.06, 0.7, 5), INK.grey, pt.x - side.x, pt.y + 0.35, pt.z - side.z, scene);
    }
  }

  /* ---------------- sky ---------------- */

  for (let i = 0; i < 9; i++) {
    const cloud = moving(scene, -90 + rand() * 180, 13 + rand() * 9, -42 + rand() * 46);
    for (let k = 0; k < 4; k++) {
      piece(new IcosahedronGeometry(1.2 + rand() * 1.4, 0), INK.white, k * 1.6 - 2.4, rand() * 0.8, rand() * 1.2, cloud, false);
    }
    bake(cloud, baked);
    clouds.push(cloud);
  }

  // The sun. Unlit and outside the fog, so it is exactly the colour the theme
  // gives it (createWorld's applyTheme): pale by day, a teal-100 moon at dusk.
  // The deck's sun was lime; lime is not spent on decoration here.
  const sunMaterial = new MeshBasicMaterial({ color: INK.white, fog: false });
  const sunDisc = new Mesh(new CircleGeometry(9, 40), sunMaterial);
  sunDisc.position.copy(pickAt(SITES, 6)).add(V(26, 24, -70));
  scene.add(sunDisc);

  /* ---------------- figures ---------------- */

  /**
   * A walking figure. `live` bakes each limb on its own so it can swing; a
   * standing figure is left as pieces and merges into the world.
   */
  const figure = (shirt: string, parent: Object3D, live: boolean, pack = false): Figure => {
    const root = new Group();
    parent.add(root);
    const limb = (x: number, y: number, geo: () => BoxGeometry, colour: string, cy: number) => {
      const g = new Group();
      g.position.set(x, y, 0);
      root.add(g);
      piece(geo(), colour, 0, cy, 0, g);
      if (live) bake(g, baked);
      return g;
    };
    const leg = () => new BoxGeometry(0.2, 0.72, 0.22);
    const arm = () => new BoxGeometry(0.16, 0.7, 0.18);
    const legL = limb(-0.13, 0.72, leg, INK.ink, -0.36);
    const legR = limb(0.13, 0.72, leg, INK.ink, -0.36);
    const armL = limb(-0.4, 1.45, arm, shirt, -0.35);
    const armR = limb(0.4, 1.45, arm, shirt, -0.35);
    piece(new CylinderGeometry(0.3, 0.32, 0.8, 8), shirt, 0, 1.12, 0, root);
    piece(new SphereGeometry(0.3, 10, 8), shirt, 0, 1.5, 0, root).scale.y = 0.5;
    piece(new SphereGeometry(0.27, 12, 10), INK.face, 0, 1.88, 0, root);
    piece(new SphereGeometry(0.29, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), INK.hair, 0, 1.9, 0, root);
    if (pack) piece(new BoxGeometry(0.42, 0.5, 0.2), INK.leaf, 0, 1.15, -0.32, root);
    if (live) bake(root, baked);
    return { root, legL, legR, armL, armR };
  };

  const hero = figure(INK.teal, scene, true, true);

  /* ---------------- 0 · Start: the welcome gate ---------------- */
  {
    const g = island(0);
    piece(new TorusGeometry(2.1, 0.22, 8, 28, Math.PI), INK.teal, 0, 0, 0.6, g);
    // The welcome sign stands to the right of the gate, turned to the camera,
    // clear of where the caption sits on a desktop screen.
    const sign = new Group();
    sign.position.set(3.7, 0, -1.9);
    sign.rotation.y = -0.5;
    g.add(sign);
    piece(new BoxGeometry(2.6, 1.6, 0.12), INK.white, 0, 2.2, 0, sign);
    piece(new BoxGeometry(2.3, 0.18, 0.14), INK.teal, 0, 2.6, 0.08, sign);
    piece(new BoxGeometry(1.6, 0.12, 0.14), INK.leaf, 0, 2.15, 0.08, sign);
    piece(new BoxGeometry(1.9, 0.12, 0.14), INK.leaf, 0, 1.85, 0.08, sign);
    piece(new CylinderGeometry(0.08, 0.08, 1.6, 6), INK.grey, 0, 0.7, -0.1, sign);
  }

  /* ---------------- 1 · Who we are: Air, Droi, Tech ---------------- */
  const air = moving(island(1), -4, 2.5, -1.6);
  const droi = moving(island(1), 0, 2.2, -1.6);
  const tech = moving(island(1), 4, 2.5, -1.6);
  {
    const g = island(1);
    for (const x of [-4, 0, 4]) piece(new CylinderGeometry(1.2, 1.35, 0.6, 10), INK.white, x, 0.3, -1.6, g);

    // Air: a cloud.
    const puffs: readonly (readonly [number, number, number, number])[] = [
      [0, 0, 0, 0.8],
      [-0.7, -0.15, 0.1, 0.6],
      [0.75, -0.1, 0, 0.62],
      [0.2, 0.45, -0.1, 0.55],
      [-0.3, 0.3, 0.3, 0.45],
    ];
    for (const [x, y, z, r] of puffs) piece(new IcosahedronGeometry(r, 1), INK.white, x, y, z, air);
    bake(air, baked);

    // Droi: a circuit slab with pulses running along its traces.
    droi.rotation.x = 0.75;
    piece(new BoxGeometry(2.6, 0.25, 2.6), INK.dark, 0, 0, 0, droi);
    const routes: readonly (readonly (readonly [number, number])[])[] = [
      [[-1.1, -1.0], [-1.1, 0.2], [0.2, 0.2], [0.2, 1.1]],
      [[-0.4, -1.1], [-0.4, -0.4], [1.0, -0.4], [1.0, 0.9]],
      [[-1.1, 0.8], [-0.5, 0.8], [-0.5, 1.1]],
    ];
    const glow = new MeshLambertMaterial({ color: INK.leaf, emissive: INK.glow, emissiveIntensity: 0.9 });
    for (const route of routes) {
      for (let i = 0; i < route.length - 1; i++) {
        const p = pickAt(route, i);
        const q = pickAt(route, i + 1);
        const dx = q[0] - p[0];
        const dz = q[1] - p[1];
        const len = Math.hypot(dx, dz);
        piece(
          new BoxGeometry(dx === 0 ? 0.08 : len + 0.08, 0.05, dz === 0 ? 0.08 : len + 0.08),
          INK.teal,
          (p[0] + q[0]) / 2,
          0.15,
          (p[1] + q[1]) / 2,
          droi,
          false,
        );
      }
      for (const [x, z] of route) piece(new CylinderGeometry(0.1, 0.1, 0.08, 8), INK.green, x, 0.16, z, droi, false);
      const mesh = new Mesh(new SphereGeometry(0.09, 8, 6), glow);
      mesh.position.y = 0.2;
      droi.add(mesh);
      pulses.push({ mesh, route, t: rand() });
    }
    bake(droi, baked);

    // Tech: a lattice of connected nodes.
    const ico = new IcosahedronGeometry(1.0, 0);
    tech.add(new LineSegments(new EdgesGeometry(ico), new LineBasicMaterial({ color: INK.teal })));
    const pos = ico.getAttribute('position');
    const seen = new Set<string>();
    for (let i = 0; i < pos.count; i++) {
      const key = `${pos.getX(i).toFixed(2)},${pos.getY(i).toFixed(2)},${pos.getZ(i).toFixed(2)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      piece(new SphereGeometry(0.11, 8, 6), INK.green, pos.getX(i), pos.getY(i), pos.getZ(i), tech);
    }
    ico.dispose();
    bake(tech, baked);

    spot(1, 'air', g, -4, 3.9, -1.6);
    spot(1, 'droi', g, 0, 4.1, -1.6);
    spot(1, 'tech', g, 4, 3.9, -1.6);
  }

  /* ---------------- 2 · The team: three buildings ---------------- */
  const bubble = moving(island(2), 0.9, 3.9, -2.2);
  {
    const g = island(2);
    // Engineering: a workshop with a solar roof.
    piece(new BoxGeometry(2.8, 1.8, 2.2), INK.white, -4.4, 0.9, -2, g);
    for (let i = 0; i < 3; i++) {
      piece(new BoxGeometry(0.85, 0.06, 2.1), INK.dark, -5.3 + i * 0.9, 2.05, -2, g).rotation.z = 0.45;
    }
    const workshopDoor = hinged(g, -4.4, -0.86, 0.7, 1.1, INK.teal);
    // In through the workshop's door: the wall hides the figure once inside.
    spot(2, 'engineering', g, -4.4, 3.2, -2, { into: V(-4.4, 0, -1.6), w: 1.6, door: workshopDoor });

    // AirMate: a pavilion with a speech bubble.
    piece(new CylinderGeometry(1.3, 1.3, 1.8, 14), INK.white, 0, 0.9, -2.2, g);
    piece(new SphereGeometry(1.3, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), INK.teal, 0, 1.8, -2.2, g);
    piece(new BoxGeometry(1.2, 0.75, 0.3), INK.leaf, 0, 0, 0, bubble);
    piece(new ConeGeometry(0.16, 0.35, 4), INK.leaf, -0.3, -0.5, 0, bubble).rotation.z = Math.PI;
    bake(bubble, baked);
    spot(2, 'airmate', g, 0, 5.0, -2.2, { into: V(0, 0, -1.7), h: 3.4 });

    // Shared Services: a stepped tower with a tree on top.
    piece(new BoxGeometry(1.9, 1.3, 1.9), INK.white, 4.4, 0.65, -2, g);
    piece(new BoxGeometry(1.6, 1.2, 1.6), INK.white, 4.4, 1.9, -2, g);
    piece(new BoxGeometry(1.3, 1.1, 1.3), INK.white, 4.4, 3.05, -2, g);
    piece(new BoxGeometry(1.95, 0.12, 1.95), INK.teal, 4.4, 1.3, -2, g);
    piece(new BoxGeometry(1.65, 0.12, 1.65), INK.teal, 4.4, 2.5, -2, g);
    const roof = new Group();
    roof.position.y = 3.6;
    g.add(roof);
    tree(4.4, -2, 0.45, roof);
    spot(2, 'shared', g, 4.4, 5.3, -2, { into: V(4.4, 0, -1.6), w: 1.2, h: 4.2 });
  }

  /* ---------------- 3 · Our work: the three products, as themselves ----------------
   * A laptop running PolyPlan, the AirTouch console and the Beam (design
   * approved 2026-12-02). Built from boxes and flat colour like the rest of
   * the islands. The two screens are the one photographic thing in the world:
   * real product screens, as product photos are on the project pages. */
  const beam = V(4.2, 1.5, -1.1);
  const screens: Screen[] = [];
  {
    const g = island(3);

    /** A screen: unlit, so it glows like one, and dark until its picture arrives. */
    const screen = (parent: Object3D, w: number, h: number, x: number, y: number, z: number, src: string) => {
      // Outside the fog as well as the light: the picture's colours are the
      // product's own and are not to be shifted (brand ruling, 2026-12-02).
      const material = new MeshBasicMaterial({ color: INK.hair, fog: false });
      const mesh = new Mesh(new PlaneGeometry(w, h), material);
      mesh.position.set(x, y, z);
      parent.add(mesh);
      screens.push({ material, src });
    };

    /** A square with rounded corners, as an outline to extrude or fill. */
    const rounded = (size: number, r: number) => {
      const shape = new Shape();
      const h = size / 2;
      shape.moveTo(-h + r, -h);
      shape.lineTo(h - r, -h);
      shape.quadraticCurveTo(h, -h, h, -h + r);
      shape.lineTo(h, h - r);
      shape.quadraticCurveTo(h, h, h - r, h);
      shape.lineTo(-h + r, h);
      shape.quadraticCurveTo(-h, h, -h, h - r);
      shape.lineTo(-h, -h + r);
      shape.quadraticCurveTo(-h, -h, -h + r, -h);
      return shape;
    };
    const slab = (size: number, r: number, depth: number) => {
      const geo = new ExtrudeGeometry(rounded(size, r), { depth, bevelEnabled: false, curveSegments: 3 });
      geo.translate(0, 0, -depth / 2);
      return geo;
    };

    // PolyPlan: an open laptop, turned a little towards the path.
    piece(new BoxGeometry(2.7, 0.4, 2.3), INK.white, -4.2, 0.2, -1.4, g);
    const laptop = new Group();
    laptop.position.set(-4.2, 0.4, -1.4);
    laptop.rotation.y = 0.22;
    g.add(laptop);
    piece(new BoxGeometry(2.3, 0.09, 1.55), INK.silver, 0, 0.045, 0.12, laptop);
    piece(new BoxGeometry(1.95, 0.02, 0.74), INK.grey, 0, 0.1, -0.06, laptop, false);
    piece(new BoxGeometry(0.74, 0.02, 0.38), INK.stone, 0, 0.1, 0.64, laptop, false);
    const lid = new Group();
    lid.position.set(0, 0.09, -0.64);
    lid.rotation.x = -0.26;
    laptop.add(lid);
    piece(new BoxGeometry(2.3, 1.53, 0.06), INK.silver, 0, 0.765, 0, lid);
    piece(new BoxGeometry(2.17, 1.4, 0.02), INK.hair, 0, 0.765, 0.035, lid, false);
    screen(lid, 2.04, 1.31, 0, 0.765, 0.048, '/story/polyplan-screen.jpg');
    spot(3, 'polyplan', g, -4.2, 2.6, -1.7, {
      front: V(-4.2, 0, 0.5),
      into: V(-5.75, 0, -0.05),
      w: 1.4,
      h: 2.1,
      stay: true,
    });

    // AirTouch: the white console, on a wall panel.
    piece(new BoxGeometry(2.7, 0.4, 1.7), INK.white, 0, 0.2, -2.4, g);
    piece(new BoxGeometry(2.6, 2.3, 0.12), INK.leaf, 0, 1.55, -2.85, g);
    const consoleUnit = new Group();
    consoleUnit.position.set(0, 1.62, -2.73);
    g.add(consoleUnit);
    piece(new BoxGeometry(2.12, 1.5, 0.1), INK.white, 0, 0, 0, consoleUnit);
    piece(new BoxGeometry(1.83, 1.18, 0.02), INK.hair, 0, -0.02, 0.055, consoleUnit, false);
    piece(new CircleGeometry(0.035, 10), INK.hair, 0, 0.66, 0.052, consoleUnit, false);
    screen(consoleUnit, 1.75, 1.1, 0, -0.02, 0.068, '/story/airtouch-screen.jpg');
    const led = new Mesh(new CircleGeometry(0.03, 10), new MeshBasicMaterial({ color: INK.glow }));
    led.position.set(0.94, -0.66, 0.052);
    consoleUnit.add(led);
    spot(3, 'airtouch', g, 0, 3.15, -2.8, {
      front: V(0, 0, -0.7),
      into: V(-1.75, 0, -1.3),
      w: 1.4,
      h: 2.8,
      stay: true,
    });

    // AirTouch Beam: the rounded white unit with its dark band, leaning on a
    // foot, sending rings up to the wall unit behind it.
    piece(new BoxGeometry(2.5, 0.4, 2.1), INK.white, 4.2, 0.2, -1.4, g);
    piece(new BoxGeometry(2.3, 2.2, 0.12), INK.leaf, 4.2, 1.5, -2.3, g);
    piece(new BoxGeometry(1.4, 0.4, 0.32), INK.white, 4.2, 2.2, -2.1, g);
    piece(new BoxGeometry(1.2, 0.05, 0.28), INK.stone, 4.2, 2.02, -2.08, g, false);
    piece(new BoxGeometry(0.46, 0.5, 0.3), INK.stone, 4.2, 0.65, -1.3, g);
    const unit = new Group();
    unit.position.set(4.2, 1.5, -1.2);
    unit.rotation.x = -0.22;
    g.add(unit);
    piece(slab(1.36, 0.28, 0.2), INK.hair, 0, 0, -0.1, unit);
    piece(slab(1.3, 0.26, 0.16), INK.white, 0, 0, 0.06, unit);
    piece(new CircleGeometry(0.14, 14), INK.hair, 0.4, 0.4, 0.145, unit, false);
    // The lit square: an outline, so the white face shows through its middle.
    // Teal-300, like the console's status light, not the product's blue: a
    // colour written in code is a token, whatever it copies (brand ruling,
    // 2026-12-02).
    const outline = new Shape(rounded(0.4, 0.07).getPoints(4));
    outline.holes.push(new Path(rounded(0.31, 0.05).getPoints(4)));
    const lit = new Mesh(new ShapeGeometry(outline), new MeshBasicMaterial({ color: INK.glow }));
    lit.position.set(0, -0.02, 0.146);
    unit.add(lit);
    for (let r = 0; r < 3; r++) {
      const material = new MeshLambertMaterial({ color: INK.teal, transparent: true });
      const mesh = new Mesh(new TorusGeometry(0.3, 0.03, 6, 24), material);
      mesh.position.copy(beam);
      g.add(mesh);
      rings.push({ mesh, material, t: r / 3 });
    }
    spot(3, 'beam', g, 4.2, 3.1, -2.0, {
      front: V(4.2, 0, 0.4),
      into: V(2.65, 0, -0.15),
      w: 1.3,
      h: 2.7,
      stay: true,
    });
  }

  /* ---------------- 4 · Life here: values and the Switch ---------------- */
  {
    const g = island(4);
    [-5.2, -3.4, -1.6].forEach((x, i) => {
      piece(new CylinderGeometry(0.4, 0.45, 2.2 + i * 0.5, 10), INK.white, x, 1.1 + i * 0.25, -2.2, g);
      piece(new BoxGeometry(1.0, 0.18, 1.0), INK.teal, x, 2.3 + i * 0.5, -2.2, g);
    });
    // One label for the three values, over the middle pillar.
    spot(4, 'values', g, -3.4, 3.7, -2.2, { w: 2.4 });
    piece(new BoxGeometry(2.4, 1.4, 0.16), INK.dark, 3.4, 1.7, -2.6, g);
    piece(new CylinderGeometry(0.08, 0.08, 1.0, 6), INK.grey, 3.4, 0.5, -2.65, g);
    for (let i = 0; i < 4; i++) {
      piece(new BoxGeometry(0.4, 0.3, 0.04), i % 2 ? INK.leaf : INK.green, 2.7 + i * 0.47, 1.7 + (i % 2 ? 0.25 : -0.2), -2.5, g, false);
    }
    const p1 = figure(INK.green, g, false);
    p1.root.position.set(2.7, 0, -0.9);
    p1.root.rotation.y = Math.PI + 0.2;
    const p2 = figure(INK.grey, g, false);
    p2.root.position.set(4.1, 0, -0.9);
    p2.root.rotation.y = Math.PI - 0.2;
    for (const p of [p1, p2]) {
      p.armL.rotation.x = -0.9;
      p.armR.rotation.x = -0.9;
    }
    spot(4, 'switch', g, 3.4, 3.0, -2.6, { w: 1.5 });
  }

  /* ---------------- 5 · Roles: a door for each team with roles ---------------- */
  {
    const g = island(5);
    [-2.6, 2.6].forEach((x, i) => {
      piece(new BoxGeometry(0.25, 2.6, 0.3), INK.white, x - 0.9, 1.3, -1.8, g);
      piece(new BoxGeometry(0.25, 2.6, 0.3), INK.white, x + 0.9, 1.3, -1.8, g);
      piece(new BoxGeometry(2.05, 0.3, 0.3), INK.white, x, 2.75, -1.8, g);
      const door = hinged(g, x, -1.82, 1.55, 2.5, i === 0 ? INK.teal : INK.tealDeep);
      // The figure walks up to the door, it swings open, and the figure goes
      // on through into the doorway.
      spot(5, i === 0 ? 'engineering' : 'shared', g, x, 3.5, -1.8, { into: V(x, 0, -2.5), w: 1.15, h: 2.9, door });
    });
  }

  /* ---------------- 6 · Join: the summit gate under the sun ---------------- */
  {
    const g = island(6);
    piece(new TorusGeometry(2.3, 0.24, 8, 32, Math.PI), INK.green, 0, 0, -0.4, g);
    for (let i = 0; i < 7; i++) {
      const a = (Math.PI * (i + 0.5)) / 7;
      piece(new IcosahedronGeometry(0.28, 0), i % 2 ? INK.teal : INK.leaf, Math.cos(a) * 2.3, Math.sin(a) * 2.3, -0.1, g);
    }
    piece(new BoxGeometry(1.2, 0.8, 0.1), INK.white, 3.6, 1.6, -1.2, g);
    piece(new BoxGeometry(1.2, 0.05, 0.12), INK.teal, 3.6, 1.75, -1.15, g);
    piece(new CylinderGeometry(0.06, 0.06, 1.2, 6), INK.grey, 3.6, 0.6, -1.25, g);
    // Through the gate and out the far side.
    spot(6, 'gate', g, 0, 3.5, -0.4, { into: V(0, 0, -3.2), w: 2.5, h: 2.6 });
    spot(6, 'sign', g, 3.6, 2.6, -1.2, { w: 0.8, h: 2.1 });
  }

  // Everything still unbaked is static: merge it into the world's two meshes.
  bake(scene, baked);

  return {
    hero,
    rotors,
    clouds,
    sunDisc,
    sunMaterial,
    anchors,
    monuments: [air, droi, tech],
    air,
    tech,
    bubble,
    pulses,
    rings,
    beam,
    screens,
  };
}
