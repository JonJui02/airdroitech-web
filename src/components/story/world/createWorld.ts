import {
  CanvasTexture,
  Color,
  DirectionalLight,
  DoubleSide,
  Fog,
  HemisphereLight,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  RingGeometry,
  SRGBColorSpace,
  Scene,
  Texture,
  Vector3,
  WebGLRenderer,
  type Group,
  type Material,
} from 'three';
import { INK, pickAt } from './build';
import { SITES, STANDS, buildScenery, islandRadius, type SpotAnchor } from './scenery';

/**
 * The story world: a chain of low-poly islands the visitor's figure walks
 * along. One imperative module, no React. StoryStage loads it with a dynamic
 * import after first paint, so three.js is never in the page's first load.
 *
 * Safeguards (CLAUDE.md rule 3, story-mode exception) — do not remove them:
 * - Every word of the story is in the server HTML. The canvas is aria-hidden;
 *   the labels this module pins over objects are the page's own controls,
 *   which it only moves.
 * - Stills: under reduced motion, or on a device that cannot keep up, nothing
 *   walks, flies, spins or drifts. One frame is drawn per change, and the
 *   walk in through a door, and back out of it, is skipped.
 * - Nothing moves the story on its own. The figure goes where `setProgress`
 *   puts it, which the page takes from its own scroll position, or into an
 *   object the visitor has chosen. The wheel and the touch are the browser's:
 *   nothing here listens for them.
 * - The figure walks at a walking pace, and runs to catch up if the page has
 *   been scrolled ahead of it. It never sprints at the speed of a flick.
 * - The loop stops when the tab is hidden or the canvas is off screen, slows to
 *   30 frames a second (20 on phones) while nothing is travelling, redraws the
 *   shadow map only while something travels, and is capped at 2x pixel density.
 * - Colour: brand tokens only, and no lime: the sun is pale by day and
 *   teal-100 at dusk.
 */

/** How much of the canvas the stop's heading and controls cover, in CSS pixels. */
export interface Inset {
  top: number;
  bottom: number;
  left: number;
}

/** A label on the page, pinned by this module to an object on an island. */
export interface SpotElement {
  stop: number;
  id: string;
  el: HTMLElement;
}

export interface WorldOptions {
  canvas: HTMLCanvasElement;
  /** Where the figure starts along the path, in stops (0 is the first island). */
  start: number;
  reduce: boolean;
  dark: boolean;
  /** The figure has come nearest a different island. */
  onNear?: (stop: number) => void;
  /** The first frame is on the canvas. */
  onReady?: () => void;
  /**
   * The WebGL context was lost (phones do this to backgrounded tabs). The
   * world is paused; if the browser restores the context it resumes and
   * `onReady` fires again.
   */
  onLost?: () => void;
}

export interface World {
  /**
   * Where the figure should be along the path, in stops: 2 is the third
   * island, 2.5 is half-way across the bridge after it. `cut` places it there
   * at once, for a jump from a link.
   */
  setProgress(at: number, cut?: boolean): void;
  /** What each stop's heading covers, so each island is framed clear of it. */
  setInsets(insets: readonly Inset[]): void;
  /** The labels to pin over objects. Measured on arrival, and again on resize. */
  setSpots(spots: readonly SpotElement[]): void;
  /** The object under the visitor's pointer or focus gets a ring; null clears it. */
  setHot(stop: number, id: string | null): void;
  /** The object under this point (canvas CSS pixels) on the island in play, or null. */
  pickSpot(x: number, y: number): { stop: number; id: string } | null;
  /**
   * The figure walks to the object and into it, its door swinging open if it
   * has one, and the camera follows. The promise settles when it is far
   * enough in for the page to change. Under stills it settles at once.
   */
  enter(stop: number, id: string): Promise<void>;
  /**
   * The walk in, reversed, for a visitor coming back: the figure steps out of
   * the object and the camera pulls back to the island. Settles when the
   * island is as it was. Under stills it settles at once.
   */
  leave(stop: number, id: string): Promise<void>;
  /** Puts the island back as it was, if a walk in led nowhere. */
  restore(): void;
  setDark(dark: boolean): void;
  setReduce(reduce: boolean): void;
  /** Canvas box, in CSS pixels. */
  resize(width: number, height: number): void;
  /** False while the tab is hidden or the canvas is off screen. */
  setActive(active: boolean): void;
  /** The stop whose island is under this point (canvas CSS pixels), or -1. */
  pick(x: number, y: number): number;
  dispose(): void;
}

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);

/** Camera per stop: offset from the island's centre, and where it looks. */
const SHOTS: readonly { off: Vector3; look: Vector3 }[] = [
  // Start looks down the chain, so the whole journey is ahead of the figure.
  { off: V(-11, 6.5, 14), look: V(5, 1.6, -3) },
  { off: V(0, 6, 14.5), look: V(0, 2.0, -1) },
  { off: V(5, 7, 15.5), look: V(0, 2.0, -1) },
  { off: V(0, 8, 15.5), look: V(0, 1.4, -1) },
  { off: V(-5, 6, 14), look: V(0, 1.8, -1) },
  { off: V(0, 5.5, 13.5), look: V(0, 1.6, -1) },
  // The summit: the gate centred, with the sun over its shoulder.
  { off: V(-8, 6.5, 14), look: V(2, 2.4, -2.5) },
];

/*
 * The walk. Speeds are in stops a second: one stop is one bridge, about
 * eight times the figure's height.
 *
 * The figure walks at WALK. When the page is scrolled further ahead than one
 * stop it breaks into a run, up to RUN, and leans into it. A gap wider than
 * CUT (a fast fling down the whole page) is closed at once instead of being
 * run, which would take seconds.
 */
const WALK = 0.6;
const RUN = 1.25;
const CUT = 3.5;
/** How quickly the figure gets up to speed, and slows to a stop. */
const ACCEL = 4;
/** Leg swings a second: about two steps a second walking, three running. */
const CADENCE_WALK = 13.5;
const CADENCE_RUN = 20;

/** The walk in through a door: units a second, and the pause before the page changes. */
const ENTER_SPEED = 4.2;
const ENTER_STEP_IN = 0.55;
/** How far a door swings, in radians. */
const DOOR_OPEN = 1.7;

const LEAVES = 70;
const LEAF_LIFE_S = 4;

/** The governor steps down after this many slow travelling frames in a row. */
const SLOW_FRAMES = 45;

const NO_INSET: Inset = { top: 0, bottom: 0, left: 0 };

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));

interface PlacedSpot extends SpotElement {
  anchor: SpotAnchor;
  /** Where the page lays the label out, before this module moves it. */
  ox: number;
  oy: number;
  w: number;
  h: number;
  /** The label's bubble, which opens beside it. */
  bubble: HTMLElement | null;
  bw: number;
  bh: number;
  measured: boolean;
  /** Last values written, so the DOM is touched only on change. */
  off: boolean | null;
  bx: number | null;
  below: boolean | null;
}

interface Shot {
  pos: Vector3;
  look: Vector3;
}

/** A walk into an object, or back out of it. */
interface Script {
  /** Out of the object and back onto the island: the walk in, reversed. */
  out: boolean;
  stop: number;
  /** The figure's path, in two legs: a to b, then b to c. */
  a: Vector3;
  b: Vector3;
  c: Vector3;
  /** Seconds for each leg. */
  d1: number;
  d2: number;
  t0: number;
  camFrom: Shot;
  camTo: Shot;
  /** How far the picture is slid at the island's own framing. */
  ox: number;
  oy: number;
  door: Group | undefined;
  /** The figure stands beside the object, in view, instead of going inside. */
  stay: boolean;
  settle: (() => void) | null;
}

export function createWorld(options: WorldOptions): World {
  const { canvas } = options;
  const last = SITES.length - 1;

  // Ask for the context here rather than letting the renderer do it: where
  // WebGL is unavailable this throws quietly, StoryStage catches it and the
  // illustration stays, with no error logged for an expected case.
  const context = canvas.getContext('webgl2', { antialias: true, alpha: false, stencil: false });
  if (!context) throw new Error('WebGL 2 is not available');
  const renderer = new WebGLRenderer({ canvas, context, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  // The sun only moves with the figure, so the shadow map is redrawn on
  // request (see `render`), not on every frame.
  renderer.shadowMap.autoUpdate = false;

  const scene = new Scene();
  scene.fog = new Fog(INK.white, 80, 200);
  const camera = new PerspectiveCamera(42, 1, 0.1, 500);

  const hemi = new HemisphereLight();
  scene.add(hemi);
  const sun = new DirectionalLight();
  sun.castShadow = true;
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  /** Milliseconds between frames while only ambient motion is on screen. */
  const idleFrameMs = coarse ? 50 : 33;
  sun.shadow.mapSize.set(coarse ? 1024 : 2048, coarse ? 1024 : 2048);
  sun.shadow.camera.left = -24;
  sun.shadow.camera.right = 24;
  sun.shadow.camera.top = 24;
  sun.shadow.camera.bottom = -24;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 120;
  sun.shadow.bias = -0.0008;
  scene.add(sun, sun.target);

  const set = buildScenery(scene);
  // Turn first, then lean: the figure leans forward along the way it faces.
  set.hero.root.rotation.order = 'YXZ';

  /* ---------------- theme: the same world, by day or at dusk ---------------- */

  let sky: CanvasTexture | null = null;
  function applyTheme(dark: boolean) {
    const stops = dark ? ['#0e1411', '#161e1a', '#1b2420'] : ['#d7ebe1', '#eef7f2', '#f6fbed'];
    const paint = document.createElement('canvas');
    paint.width = 2;
    paint.height = 256;
    const ctx = paint.getContext('2d');
    if (ctx) {
      const g = ctx.createLinearGradient(0, 0, 0, 256);
      stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 2, 256);
    }
    sky?.dispose();
    sky = new CanvasTexture(paint);
    sky.colorSpace = SRGBColorSpace;
    scene.background = sky;
    (scene.fog as Fog).color.set(dark ? '#161e1a' : '#eef7f2');
    hemi.color.set(dark ? '#8fc4ac' : '#ffffff');
    hemi.groundColor.set(dark ? '#0e1411' : '#2f7f59');
    hemi.intensity = dark ? 0.9 : 2.3;
    sun.color.set(dark ? '#d7ebe1' : '#fefefc');
    sun.intensity = dark ? 1.1 : 2.2;
    set.sunMaterial.color.set(dark ? '#d7ebe1' : '#ffffff');
  }
  applyTheme(options.dark);

  /* ---------------- the ring under whatever the visitor points at ---------------- */

  const ringMaterial = new MeshBasicMaterial({ color: INK.leaf, transparent: true, opacity: 0.9, depthWrite: false });
  // Wide enough to show round the base of a monument or a doorway.
  const ring = new Mesh(new RingGeometry(1.45, 1.75, 48), ringMaterial);
  ring.rotation.x = -Math.PI / 2;
  ring.visible = false;
  scene.add(ring);
  let ringT = 1;

  /* ---------------- the leaf burst at the last stop ---------------- */

  const leafMaterial = new MeshLambertMaterial({ side: DoubleSide, transparent: true });
  const leaves = new InstancedMesh(new PlaneGeometry(0.3, 0.14), leafMaterial, LEAVES);
  leaves.visible = false;
  leaves.frustumCulled = false;
  const leafColours = [INK.teal, INK.green, INK.leaf];
  const leafState = Array.from({ length: LEAVES }, () => ({ p: V(0, 0, 0), v: V(0, 0, 0), spin: 0 }));
  const paintLeaf = new Color();
  for (let i = 0; i < LEAVES; i++) leaves.setColorAt(i, paintLeaf.set(pickAt(leafColours, i % 3)));
  scene.add(leaves);
  let leafLife = LEAF_LIFE_S;
  const dummy = new Object3D();

  function burst() {
    const from = pickAt(STANDS, last).clone().add(V(0, 1.5, -1));
    for (const leaf of leafState) {
      const a = Math.random() * Math.PI * 2;
      const speed = 1.5 + Math.random() * 2.5;
      leaf.p.copy(from);
      leaf.v.set(Math.cos(a) * speed, 3 + Math.random() * 4, Math.sin(a) * speed);
      leaf.spin = Math.random() * 6;
    }
    leafLife = 0;
    leaves.visible = true;
  }

  /* ---------------- state ---------------- */

  let width = 1;
  let height = 1;
  /** Where the page's scroll says the figure should be, in stops. */
  let target = Math.max(0, Math.min(last, options.start));
  /** Where the figure is, and how fast it is going (stops a second). */
  let at = target;
  let vel = 0;
  /** The nearest stop, and whether the figure is standing on it. */
  let cur = Math.round(at);
  let arrived = false;
  /** The figure moved this frame. */
  let shifting = false;
  /** It has walked at all: a page that loads at the last stop gets no leaf burst. */
  let travelled = false;
  /** 0 standing, 1 in full stride: eased, so the legs settle instead of snapping. */
  let gait = 0;
  let phase = 0;
  let insets: readonly Inset[] = [];
  /** The camera at each stop, worked out by `reframe`. */
  const poses = SITES.map(() => ({ pos: new Vector3(), look: new Vector3() }));
  /** How far the picture is slid to clear the heading, and whether to set it again. */
  let offsetX = 0;
  let offsetY = 0;
  let viewStale = true;
  let spots: PlacedSpot[] = [];
  /** The spot with a ring under it. */
  let hot: { stop: number; id: string } | null = null;
  let script: Script | null = null;
  let clock = 0;
  let yaw = 0;
  let reduce = options.reduce;
  /** 0 full, 1 one-times density and no shadows, 2 stills. */
  let tier = 0;
  let slow = 0;
  let active = true;
  let raf = 0;
  let before = 0;
  let ready = false;
  /** Shaders are compiled; until then nothing is drawn. */
  let compiled = false;
  /** The shadow map needs one more pass (after a cut, a resize, a theme change). */
  let shadowsStale = true;
  /** Label positions may have changed since they were last written. */
  let spotsStale = true;
  /** Labels must be measured again before they are placed. */
  let spotsUnmeasured = true;
  /** The product screens' pictures have been asked for. */
  let screensAsked = false;
  /** Disposed: nothing runs again. */
  let dead = false;
  /** Context lost: paused until the browser hands it back. */
  let lost = false;
  const halted = () => dead || lost;

  const camPos = new Vector3();
  const camLook = new Vector3();
  const tmp = new Vector3();
  const tmp2 = new Vector3();
  const tmp3 = new Vector3();

  const still = () => reduce || tier === 2;

  /**
   * Fetches the product screens' pictures, once, when the figure is a stop
   * away from them: a visitor who never gets that far never pays for them.
   */
  function loadScreens() {
    if (screensAsked) return;
    screensAsked = true;
    for (const s of set.screens) {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        if (dead) return;
        const map = new Texture(img);
        map.colorSpace = SRGBColorSpace;
        map.needsUpdate = true;
        s.material.map = map;
        s.material.color.set('#ffffff');
        s.material.needsUpdate = true;
        if (still() || !raf) draw();
      };
      img.src = s.src;
    }
  }

  const insetAt = (i: number) => insets[i] ?? NO_INSET;

  /**
   * Works out the camera for every stop. Each island is framed in the part of
   * the canvas its heading leaves free.
   */
  function reframe() {
    poses.forEach((p, i) => {
      const shot = pickAt(SHOTS, i);
      const site = pickAt(SITES, i);
      const inset = insetAt(i);
      const freeW = Math.max(120, width - inset.left);
      const freeH = Math.max(120, height - inset.top - inset.bottom);
      const a = freeW / freeH;
      // Pull back on a narrow view so the whole island stays in frame...
      let far = a < 1 ? 1 + (1 - a) * 1.1 : 1;
      far *= a < 1.5 ? 1.3 : 1.15;
      // ...and again where the heading takes height: the field of view spans
      // the whole canvas, and the island has only what is left.
      far *= height / freeH;
      p.pos.copy(shot.off).multiplyScalar(far).add(site);
      p.look.copy(shot.look).add(site);
    });
    viewStale = true;
    spotsStale = true;
    shadowsStale = true;
  }

  function heroAt(s: number) {
    const k = Math.min(Math.floor(s), STANDS.length - 2);
    return tmp2.copy(pickAt(STANDS, k)).lerp(pickAt(STANDS, k + 1), s - k);
  }

  const anchorFor = (stop: number, id: string) => set.anchors.find((a) => a.stop === stop && a.id === id);

  /** The ground point of an anchor's island, in world space. */
  function onIsland(stop: number, local: Vector3, out: Vector3) {
    return out.copy(local).add(pickAt(SITES, stop));
  }

  /** Legs, arms, bob and lean for a figure moving at `speed` stops a second. */
  function pose(speed: number, dt: number) {
    const running = clamp01((speed - WALK) / (RUN - WALK));
    const cadence = speed <= WALK ? (speed / WALK) * CADENCE_WALK : CADENCE_WALK + running * (CADENCE_RUN - CADENCE_WALK);
    phase += cadence * dt;
    const swing = Math.sin(phase) * gait * (0.55 + running * 0.3);
    const { hero } = set;
    hero.legL.rotation.x = swing;
    hero.legR.rotation.x = -swing;
    hero.armL.rotation.x = -swing * (0.85 + running * 0.4);
    hero.armR.rotation.x = swing * (0.85 + running * 0.4);
    hero.root.rotation.x += (running * 0.16 * gait - hero.root.rotation.x) * Math.min(1, dt * 8);
    return Math.abs(Math.sin(phase)) * gait * (0.06 + running * 0.08);
  }

  function face(direction: number, dt: number) {
    const { hero } = set;
    let turn = direction - hero.root.rotation.y;
    while (turn > Math.PI) turn -= Math.PI * 2;
    while (turn < -Math.PI) turn += Math.PI * 2;
    hero.root.rotation.y += turn * Math.min(1, still() ? 1 : dt * 8);
  }

  /* ---------------- one step of the world ---------------- */

  function step(dt: number) {
    clock += dt;
    const drift = still() ? 0 : dt;
    const prev = at;
    const { hero } = set;

    if (script) {
      stepScript(dt);
    } else {
      // Follow the page's scroll: speed up to a walk, or a run if the page is
      // well ahead, and ease to a stop on arrival. In a still, stand on the
      // nearest island.
      if (still()) {
        at = Math.round(target);
        vel = 0;
      } else {
        const gap = target - at;
        const top = WALK + clamp01((Math.abs(gap) - 0.9) / 0.8) * (RUN - WALK);
        const want = Math.max(-top, Math.min(top, gap * 2.2));
        vel += (want - vel) * (1 - Math.exp(-dt * ACCEL));
        const next = at + vel * dt;
        // Never step past the target.
        if ((target - next) * gap <= 0 || (Math.abs(gap) < 0.0008 && Math.abs(vel) < 0.02)) {
          at = target;
          vel = 0;
        } else at = next;
      }
      shifting = at !== prev;
      if (shifting) {
        travelled = true;
        const a = heroAt(prev).clone();
        const b = heroAt(at);
        if (a.distanceToSquared(b) > 1e-8) yaw = Math.atan2(b.x - a.x, b.z - a.z);
      }
      const speed = Math.abs(vel);
      gait += ((speed > 0.04 && !still() ? 1 : 0) - gait) * Math.min(1, still() ? 1 : dt * 8);
      const bob = pose(speed, dt);
      const hp = heroAt(at);
      hero.root.position.set(hp.x, hp.y + bob, hp.z);
      // It faces the way it walks, forwards or back, and the visitor at rest.
      face(gait > 0.2 ? yaw : 0, dt);

      // The camera: between the two stops' cameras, with a rise over the bridge.
      const k = Math.min(Math.floor(at), last - 1);
      const e = ease(at - k);
      const from = pickAt(poses, k);
      const to = pickAt(poses, k + 1);
      camPos.copy(from.pos).lerp(to.pos, e);
      camPos.y += still() ? 0 : Math.sin(e * Math.PI) * 2.5;
      camLook.copy(from.look).lerp(to.look, e);

      // Slide the picture so the island sits in what the heading leaves free.
      const ia = insetAt(k);
      const ib = insetAt(k + 1);
      const ox = (ia.left + (ib.left - ia.left) * e) / 2;
      const oy = (ia.bottom - ia.top + (ib.bottom - ib.top - (ia.bottom - ia.top)) * e) / 2;
      if (viewStale || Math.abs(ox - offsetX) > 0.5 || Math.abs(oy - offsetY) > 0.5) {
        viewStale = false;
        offsetX = ox;
        offsetY = oy;
        camera.setViewOffset(width, height, -ox, oy, width, height);
      }
    }

    camera.position.copy(camPos);
    camera.lookAt(camLook);
    // Labels are projected below, before the renderer would do this itself.
    camera.updateMatrixWorld();

    // Nearest island, and standing on it.
    const near = Math.round(at);
    const settled = !script && Math.abs(at - near) < 0.05 && Math.abs(target - at) < 0.02;
    if (near >= 2) loadScreens();
    if (near !== cur) {
      cur = near;
      spotsStale = true;
      if (hot && hot.stop !== cur) hot = null;
      options.onNear?.(cur);
    }
    if (settled !== arrived) {
      const landing = settled && !arrived;
      arrived = settled;
      shadowsStale = true;
      if (landing && cur === last && travelled && !still() && leafLife >= LEAF_LIFE_S) burst();
    }

    // The light follows the figure, so its shadow map only ever has to cover
    // the island in play.
    sun.target.position.copy(hero.root.position);
    sun.position.copy(hero.root.position).add(tmp.set(18, 30, 14));

    // Ambient life.
    for (const r of set.rotors) r.rotation.z -= drift * 1.6;
    for (const c of set.clouds) {
      c.position.x += drift * 0.7;
      if (c.position.x > 100) c.position.x = -100;
    }
    set.sunDisc.lookAt(camera.position);
    set.air.position.y = 2.5 + (still() ? 0 : Math.sin(clock * 1.4) * 0.15);
    set.tech.rotation.y += drift * 0.5;
    set.bubble.position.y = 3.9 + (still() ? 0 : Math.sin(clock * 2) * 0.12);
    for (const p of set.pulses) {
      p.t = (p.t + drift * 0.35) % 1;
      const segs = p.route.length - 1;
      const f = p.t * segs;
      const k = Math.min(segs - 1, Math.floor(f));
      const a = pickAt(p.route, k);
      const b = pickAt(p.route, k + 1);
      p.mesh.position.set(a[0] + (b[0] - a[0]) * (f - k), 0.2, a[1] + (b[1] - a[1]) * (f - k));
    }
    for (const r of set.rings) {
      r.t = (r.t + drift * 0.45) % 1;
      // From the Beam's face, up and back to the wall unit, leaning as they go.
      r.mesh.position.set(set.beam.x, set.beam.y + r.t * 0.75, set.beam.z - r.t * 0.95);
      r.mesh.rotation.x = -0.22 - r.t * 0.5;
      r.mesh.scale.setScalar(0.9 + r.t * 1.4);
      r.material.opacity = still() ? 0.8 : 1 - r.t;
    }

    // Air, Droi or Tech swells while its label is pointed at.
    const lit = hot && hot.stop === 1 ? ['air', 'droi', 'tech'].indexOf(hot.id) : -1;
    set.monuments.forEach((m, k) => {
      const want = k === lit ? 1.14 : 1;
      m.scale.setScalar(m.scale.x + (want - m.scale.x) * Math.min(1, still() ? 1 : dt * 8));
    });

    // The ring settles into place over 200 ms.
    if (ring.visible && ringT < 1) {
      ringT = still() ? 1 : Math.min(1, ringT + dt / 0.2);
      ring.scale.setScalar(0.7 + 0.3 * ease(ringT));
    }

    // Leaves.
    if (leafLife < LEAF_LIFE_S) {
      leafLife += dt;
      leafState.forEach((leaf, i) => {
        leaf.v.y -= dt * 2.2;
        leaf.p.addScaledVector(leaf.v, dt);
        dummy.position.copy(leaf.p);
        dummy.rotation.set(leaf.spin * leafLife, leaf.spin * 0.7 * leafLife, 0);
        dummy.updateMatrix();
        leaves.setMatrixAt(i, dummy.matrix);
      });
      leaves.instanceMatrix.needsUpdate = true;
      leafMaterial.opacity = Math.max(0, 1 - leafLife / LEAF_LIFE_S);
      if (leafLife >= LEAF_LIFE_S) leaves.visible = false;
    }

    if (spotsStale || shifting || script) placeSpots();
  }

  /** The camera close behind the figure at an object's threshold, looking in. */
  function closeShot(stop: number, anchor: SpotAnchor, front: Vector3, into: Vector3): Shot {
    const look = anchor.anchor.getWorldPosition(new Vector3());
    look.y = pickAt(SITES, stop).y + 1.4;
    const back = front.clone().sub(into).setY(0).normalize();
    return { pos: front.clone().addScaledVector(back, 6).add(V(0, 2.6, 0)), look };
  }

  /**
   * A walk in or out. In: across to the front of the object as its door
   * swings open, then on into it. Out: the same, backwards, the door closing
   * behind the figure as the camera pulls back to the island.
   */
  function stepScript(dt: number) {
    const sc = script;
    if (!sc) return;
    const t = clock - sc.t0;
    const total = sc.d1 + sc.d2;
    const { hero } = set;
    const p = tmp3;
    let moving = true;
    if (t < sc.d1) {
      // The first leg is eased on the way in, the second on the way out.
      const f = t / sc.d1;
      p.copy(sc.a).lerp(sc.b, sc.out ? f : ease(f));
      tmp.copy(sc.b).sub(sc.a);
    } else if (t < total) {
      const f = (t - sc.d1) / sc.d2;
      p.copy(sc.b).lerp(sc.c, sc.out ? ease(f) : f);
      tmp.copy(sc.c).sub(sc.b);
    } else {
      p.copy(sc.c);
      tmp.set(0, 0, 0);
      moving = false;
    }
    shifting = true;
    if (tmp.lengthSq() > 1e-6) yaw = Math.atan2(tmp.x, tmp.z);
    gait += ((moving ? 1 : 0) - gait) * Math.min(1, dt * 8);
    const bob = pose(moving ? WALK : 0, dt);
    hero.root.position.set(p.x, p.y + bob, p.z);
    face(moving || !sc.out ? yaw : 0, dt);
    // Going in, the figure is gone once it is inside; coming out, it appears
    // as it crosses the threshold.
    hero.root.visible = sc.stay || (sc.out ? t > sc.d1 * 0.15 : t < total);

    if (sc.door) {
      const open = sc.out
        ? 1 - ease(clamp01((t - sc.d1) / (sc.d2 * 0.8)))
        : ease(clamp01((t - sc.d1 * 0.2) / (sc.d1 * 0.7)));
      sc.door.rotation.y = DOOR_OPEN * open;
    }

    const c = ease(clamp01(t / (total * 0.9)));
    camPos.copy(sc.camFrom.pos).lerp(sc.camTo.pos, c);
    camLook.copy(sc.camFrom.look).lerp(sc.camTo.look, c);
    // The slide that clears the heading eases away on the way in, so the
    // door ends centred, and back on the way out.
    const k = sc.out ? c : 1 - c;
    camera.setViewOffset(width, height, -sc.ox * k, sc.oy * k, width, height);

    if (!sc.out) {
      if (sc.settle && t >= sc.d1 + sc.d2 * ENTER_STEP_IN) {
        sc.settle();
        sc.settle = null;
      }
      return;
    }
    if (t >= total) {
      // Back on the island, as if the walk in had never happened.
      script = null;
      at = sc.stop;
      target = sc.stop;
      vel = 0;
      viewStale = true;
      spotsStale = true;
      shadowsStale = true;
      sc.settle?.();
    }
  }

  /** Undoes a walk in or out at once. */
  function endScript() {
    const sc = script;
    if (!sc) return;
    script = null;
    if (sc.door) sc.door.rotation.y = 0;
    set.hero.root.visible = true;
    vel = 0;
    viewStale = true;
    spotsStale = true;
    shadowsStale = true;
    sc.settle?.();
  }

  /**
   * Pins the current stop's labels over their objects. The page lays every
   * label out in a stack at the foot of the screen; this moves each one with
   * a transform, so nothing on the page shifts.
   */
  function placeSpots() {
    spotsStale = false;
    const mine = spots.filter((s) => s.stop === cur);
    // Read pass: measure before anything is written, so the browser lays out
    // once rather than once per label.
    for (const s of mine) {
      if (s.measured && !spotsUnmeasured) continue;
      s.ox = s.el.offsetLeft;
      s.oy = s.el.offsetTop;
      s.w = s.el.offsetWidth;
      s.h = s.el.offsetHeight;
      s.bw = s.bubble?.offsetWidth ?? 0;
      s.bh = s.bubble?.offsetHeight ?? 0;
      s.measured = true;
    }
    spotsUnmeasured = false;

    // Write pass. Neighbours that would collide step up over one another.
    const placed: { x0: number; x1: number; y0: number; y1: number }[] = [];
    for (const s of mine) {
      s.anchor.anchor.getWorldPosition(tmp).project(camera);
      const x = ((tmp.x + 1) / 2) * width;
      const y = ((1 - tmp.y) / 2) * height;
      const off = !!script || tmp.z > 1 || x < -40 || x > width + 40 || y < -40 || y > height + 40;
      if (off !== s.off) {
        s.off = off;
        s.el.toggleAttribute('data-off', off);
      }
      if (off) continue;
      const left = Math.max(6, Math.min(width - s.w - 6, x - s.w / 2));
      let top = y - s.h - 4;
      for (let guard = 0; guard < placed.length; guard++) {
        const hit = placed.find((b) => left < b.x1 + 4 && left + s.w > b.x0 - 4 && top < b.y1 + 4 && top + s.h > b.y0 - 4);
        if (!hit) break;
        top = hit.y0 - s.h - 4;
      }
      const floor = insetAt(cur).top + 4;
      top = Math.max(floor, Math.min(height - s.h - 4, top));
      placed.push({ x0: left, x1: left + s.w, y0: top, y1: top + s.h });
      s.el.style.transform = `translate(${(left - s.ox).toFixed(1)}px, ${(top - s.oy).toFixed(1)}px)`;
      // Where its bubble opens: centred on the label, but never past an edge
      // of the screen; and below the label if there is no room above it.
      const bubbleLeft = Math.max(8, Math.min(width - 8 - s.bw, left + s.w / 2 - s.bw / 2));
      const bx = Math.round(bubbleLeft - left);
      if (bx !== s.bx) {
        s.bx = bx;
        s.el.style.setProperty('--bx', `${bx}px`);
      }
      const below = top - s.bh - 12 < floor;
      if (below !== s.below) {
        s.below = below;
        s.el.toggleAttribute('data-below', below);
      }
    }
  }

  function render() {
    // The figure's shadow moves only while it walks; a rotor's shadow standing
    // still while the rotor turns is not worth a depth pass every frame.
    if (shadowsStale || shifting) {
      renderer.shadowMap.needsUpdate = true;
      shadowsStale = false;
    }
    renderer.render(scene, camera);
    if (!ready) {
      ready = true;
      options.onReady?.();
    }
  }

  /** One frame, outside the loop: for stills, resizes and theme changes. */
  function draw() {
    if (halted() || !compiled) return;
    step(0);
    render();
  }

  /** Whether anything is travelling: those frames run at full rate. */
  const travelling = () =>
    !!script || Math.abs(target - at) > 0.0008 || gait > 0.02 || leafLife < LEAF_LIFE_S || ringT < 1;

  function govern(ms: number) {
    if (tier === 2 || !travelling()) return;
    slow = ms > (tier === 0 ? 28 : 45) ? slow + 1 : 0;
    if (slow < SLOW_FRAMES) return;
    slow = 0;
    tier += 1;
    if (tier === 1) {
      renderer.setPixelRatio(1);
      renderer.setSize(width, height, false);
      renderer.shadowMap.enabled = false;
      sun.castShadow = false;
    }
  }

  function loop(now: number) {
    raf = 0;
    if (halted() || !active || still()) {
      if (still()) draw();
      return;
    }
    raf = requestAnimationFrame(loop);
    // Ambient motion only: a slower frame is plenty, and far kinder to a
    // phone's battery.
    if (!travelling() && before && now - before < idleFrameMs - 4) return;
    const ms = before ? now - before : 16;
    before = now;
    step(Math.min(0.1, ms / 1000));
    render();
    govern(ms);
  }

  function wake() {
    if (halted() || !compiled || raf || !active) return;
    if (still()) {
      draw();
      return;
    }
    before = 0;
    raf = requestAnimationFrame(loop);
  }

  /* ---------------- context loss ---------------- */

  // preventDefault tells the browser we can take the context back. three.js
  // re-uploads its own resources on restore; all this module has to do is stop
  // drawing in between, and let the stage show the illustration meanwhile.
  const onLost = (e: Event) => {
    e.preventDefault();
    lost = true;
    cancelAnimationFrame(raf);
    raf = 0;
    options.onLost?.();
  };
  const onRestored = () => {
    lost = false;
    ready = false;
    spotsStale = true;
    shadowsStale = true;
    // The box may have changed size while the context was away.
    renderer.setSize(width, height, false);
    reframe();
    wake();
  };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);

  /* ---------------- start ---------------- */

  reframe();

  // Compile the shaders off the first frame, in parallel where the browser
  // can: otherwise the first draw stalls the page while they build.
  void renderer
    .compileAsync(scene, camera)
    .catch(() => undefined)
    .then(() => {
      if (dead) return;
      compiled = true;
      wake();
    });

  return {
    setProgress(next, cut = false) {
      const clamped = Math.max(0, Math.min(last, next));
      if (script) {
        // A walk in or out has the figure: the scroll is caught up afterwards.
        if (!script.out) target = clamped;
        return;
      }
      // A jump from a link, or a fling down most of the page, is a cut: a run
      // that long would take seconds.
      if (cut || Math.abs(clamped - at) > CUT) {
        at = clamped;
        vel = 0;
        spotsStale = true;
        shadowsStale = true;
      }
      if (clamped === target && !cut) return;
      const stopChanged = Math.round(clamped) !== Math.round(target);
      target = clamped;
      // A still only changes when the nearest island does.
      if (!still()) wake();
      else if (stopChanged || cut) draw();
    },

    setInsets(next) {
      insets = next;
      reframe();
      if (raf) return;
      if (ready || still()) draw();
      else wake();
    },

    setSpots(next) {
      // Labels no longer handed over go back to where the page put them.
      const kept = new Set(next.map((s) => s.el));
      for (const s of spots) {
        if (kept.has(s.el)) continue;
        s.el.style.removeProperty('transform');
        s.el.style.removeProperty('--bx');
        s.el.removeAttribute('data-off');
        s.el.removeAttribute('data-below');
      }
      spots = [];
      for (const s of next) {
        const anchor = anchorFor(s.stop, s.id);
        if (!anchor) continue;
        spots.push({
          ...s,
          anchor,
          ox: 0,
          oy: 0,
          w: 0,
          h: 0,
          bubble: s.el.querySelector<HTMLElement>('.story-bubble'),
          bw: 0,
          bh: 0,
          measured: false,
          off: null,
          bx: null,
          below: null,
        });
      }
      spotsStale = true;
      spotsUnmeasured = true;
      if (!raf && ready) draw();
    },

    setHot(stop, id) {
      const anchor = id === null || script ? undefined : anchorFor(stop, id);
      if (!anchor) {
        hot = null;
        ring.visible = false;
      } else {
        hot = { stop, id: anchor.id };
        // Round the object's base: its front point, stepped back to its centre.
        onIsland(stop, anchor.front, ring.position).add(tmp.set(0, 0.04, -1.2));
        ring.visible = true;
        ringT = 0;
      }
      if (still()) draw();
      else wake();
    },

    pickSpot(x, y) {
      if (halted() || script) return null;
      camera.updateMatrixWorld();
      const right = tmp2.setFromMatrixColumn(camera.matrixWorld, 0).clone();
      const site = pickAt(SITES, cur);
      let best: SpotAnchor | null = null;
      let bestDepth = Infinity;
      for (const a of set.anchors) {
        if (a.stop !== cur) continue;
        // The object's outline on screen: its foot, its top, and one side.
        const foot = tmp.set(a.hit.x, 0, a.hit.z).add(site).clone();
        const top = foot.clone().setY(foot.y + a.hit.h).project(camera);
        const side = foot.clone().addScaledVector(right, a.hit.w).project(camera);
        foot.project(camera);
        if (foot.z > 1 || foot.z < -1) continue;
        const fx = ((foot.x + 1) / 2) * width;
        const fy = ((1 - foot.y) / 2) * height;
        const ty = ((1 - top.y) / 2) * height;
        const half = Math.abs(((side.x + 1) / 2) * width - fx) + 6;
        if (x < fx - half || x > fx + half || y < ty - 6 || y > fy + 6) continue;
        if (foot.z < bestDepth) {
          best = a;
          bestDepth = foot.z;
        }
      }
      return best ? { stop: best.stop, id: best.id } : null;
    },

    enter(stop, id) {
      const anchor = anchorFor(stop, id);
      if (!anchor || script || still() || halted() || !compiled || !active) return Promise.resolve();
      hot = null;
      ring.visible = false;
      const front = onIsland(stop, anchor.front, new Vector3());
      const into = onIsland(stop, anchor.into, new Vector3());
      const from = set.hero.root.position.clone();
      return new Promise<void>((settle) => {
        script = {
          out: false,
          stop,
          a: from,
          b: front,
          c: into,
          d1: Math.max(0.45, Math.min(1.1, from.distanceTo(front) / ENTER_SPEED)),
          d2: Math.max(0.35, front.distanceTo(into) / (ENTER_SPEED * 0.8)),
          t0: clock,
          camFrom: { pos: camPos.clone(), look: camLook.clone() },
          camTo: closeShot(stop, anchor, front, into),
          ox: offsetX,
          oy: offsetY,
          door: anchor.door,
          stay: anchor.stay,
          settle,
        };
        spotsStale = true;
        wake();
      });
    },

    leave(stop, id) {
      const anchor = anchorFor(stop, id);
      if (!anchor || script || still() || dead) return Promise.resolve();
      hot = null;
      ring.visible = false;
      // The figure belongs on this island, whatever the scroll said so far.
      at = stop;
      target = stop;
      vel = 0;
      const front = onIsland(stop, anchor.front, new Vector3());
      const into = onIsland(stop, anchor.into, new Vector3());
      const stand = pickAt(STANDS, stop).clone();
      const inset = insetAt(stop);
      const home = pickAt(poses, stop);
      if (anchor.door) anchor.door.rotation.y = DOOR_OPEN;
      set.hero.root.visible = anchor.stay;
      return new Promise<void>((settle) => {
        script = {
          out: true,
          stop,
          a: into,
          b: front,
          c: stand,
          d1: Math.max(0.35, into.distanceTo(front) / (ENTER_SPEED * 0.8)),
          d2: Math.max(0.45, Math.min(1.1, front.distanceTo(stand) / ENTER_SPEED)),
          t0: clock,
          camFrom: closeShot(stop, anchor, front, into),
          camTo: { pos: home.pos.clone(), look: home.look.clone() },
          ox: inset.left / 2,
          oy: (inset.bottom - inset.top) / 2,
          door: anchor.door,
          stay: anchor.stay,
          settle,
        };
        spotsStale = true;
        wake();
      });
    },

    restore() {
      endScript();
      if (still()) draw();
      else wake();
    },

    setDark(dark) {
      applyTheme(dark);
      shadowsStale = true;
      if (still() || !raf) draw();
    },

    setReduce(next) {
      reduce = next;
      if (still()) {
        cancelAnimationFrame(raf);
        raf = 0;
        draw();
      } else wake();
    },

    resize(w, h) {
      if (dead || w < 2 || h < 2) return;
      width = w;
      height = h;
      // Labels' sizes follow the breakpoint: measure again.
      spotsUnmeasured = true;
      if (lost) return;
      renderer.setSize(w, h, false);
      reframe();
      if (raf) return;
      if (ready || still()) draw();
      else wake();
    },

    setActive(next) {
      active = next;
      if (!active) {
        cancelAnimationFrame(raf);
        raf = 0;
      } else wake();
    },

    pick(x, y) {
      if (halted() || script) return -1;
      let best = -1;
      let bestDepth = Infinity;
      camera.updateMatrixWorld();
      const right = tmp2.setFromMatrixColumn(camera.matrixWorld, 0).clone();
      for (let i = 0; i <= last; i++) {
        // Aim a little above the ground: what stands on the island is the target.
        const centre = pickAt(SITES, i).clone().add(V(0, 1.5, 0));
        const edge = centre.clone().addScaledVector(right, islandRadius(i));
        centre.project(camera);
        if (centre.z > 1 || centre.z < -1) continue;
        edge.project(camera);
        const cx = ((centre.x + 1) / 2) * width;
        const cy = ((1 - centre.y) / 2) * height;
        const reach = Math.abs(((edge.x + 1) / 2) * width - cx);
        // Islands are wider than they are tall on screen.
        const dx = (x - cx) / reach;
        const dy = (y - cy) / (reach * 0.7);
        if (dx * dx + dy * dy <= 1 && centre.z < bestDepth) {
          best = i;
          bestDepth = centre.z;
        }
      }
      return best;
    },

    dispose() {
      dead = true;
      cancelAnimationFrame(raf);
      raf = 0;
      script?.settle?.();
      script = null;
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      for (const s of spots) {
        s.el.style.removeProperty('transform');
        s.el.removeAttribute('data-off');
      }
      const materials = new Set<Material>();
      scene.traverse((o) => {
        const m = o as Partial<Mesh>;
        m.geometry?.dispose();
        const mat = m.material;
        if (Array.isArray(mat)) mat.forEach((x) => materials.add(x));
        else if (mat) materials.add(mat);
      });
      for (const m of materials) {
        for (const value of Object.values(m)) if (value instanceof Texture) value.dispose();
        m.dispose();
      }
      sky?.dispose();
      sun.shadow.map?.dispose();
      renderer.dispose();
    },
  };
}
