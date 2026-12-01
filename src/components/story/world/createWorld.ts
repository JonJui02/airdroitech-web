import {
  CanvasTexture,
  Color,
  DirectionalLight,
  DoubleSide,
  Fog,
  HemisphereLight,
  InstancedMesh,
  MeshLambertMaterial,
  Object3D,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  SRGBColorSpace,
  Scene,
  Texture,
  Vector3,
  WebGLRenderer,
  type Material,
  type Mesh,
} from 'three';
import { INK, pickAt } from './build';
import { SITES, STANDS, buildScenery, islandRadius } from './scenery';

/**
 * The story world: a chain of low-poly islands the visitor's figure walks
 * along. One imperative module, no React. StoryStage loads it with a dynamic
 * import after first paint, so three.js is never in the page's first load.
 *
 * Safeguards (CLAUDE.md rule 3, story-mode exception) — do not remove them:
 * - Decorative only. Every word of the story is in the server HTML; the canvas
 *   and its floating tags are aria-hidden.
 * - Stills: under reduced motion, or on a device that cannot keep up, nothing
 *   walks, flies, spins or drifts. One frame is drawn per change.
 * - Nothing moves the story on its own. The figure stands where `setProgress`
 *   puts it, and the page takes that from its own scroll position. The wheel
 *   and the touch are the browser's: nothing here listens for them.
 * - The loop stops when the tab is hidden or the canvas is off screen, slows to
 *   30 frames a second (20 on phones) while nothing is travelling, redraws the
 *   shadow map only while something travels, and is capped at 2x pixel density.
 * - Colour: brand tokens only, and no lime: the sun is pale by day and
 *   teal-100 at dusk.
 */

export interface WorldOptions {
  canvas: HTMLCanvasElement;
  /** Holds the floating tags. The world creates and removes its children. */
  tagLayer: HTMLElement;
  /** Tag text per stop, in the order scenery.ts anchors them. */
  tags: readonly (readonly string[])[];
  /** Where the figure starts along the path, in stops (0 is the first island). */
  start: number;
  reduce: boolean;
  dark: boolean;
  /** Which of Air, Droi, Tech is lit: 0..2, or -1 for none. */
  onHot?: (part: number) => void;
  /** The first frame is on the canvas. */
  onReady?: () => void;
  /**
   * The WebGL context was lost (phones do this to backgrounded tabs). The
   * world is paused; if the browser restores the context it resumes and
   * `onReady` fires again.
   */
  onLost?: () => void;
}

/** How much of the canvas a stop's caption covers, in CSS pixels. */
export interface Inset {
  left: number;
  bottom: number;
}

export interface World {
  /**
   * Where the figure should be along the path, in stops: 2 is the third
   * island, 2.5 is half-way across the bridge after it.
   */
  setProgress(at: number): void;
  /** The caption's cover at each stop, so each island is framed clear of it. */
  setInsets(insets: readonly Inset[]): void;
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
  // The summit: far enough back, and aimed high enough, to hold the sun.
  { off: V(-10, 7, 15), look: V(4, 3.7, -6) },
];

/** How far the legs swing per stop walked, in radians: about three strides a bridge. */
const STRIDE = 18;
const NO_INSET: Inset = { left: 0, bottom: 0 };

/** Seconds each of Air, Droi, Tech stays lit. */
const HOT_S = 2.4;
const LEAVES = 70;
const LEAF_LIFE_S = 4;

/** The governor steps down after this many slow travelling frames in a row. */
const SLOW_FRAMES = 45;

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export function createWorld(options: WorldOptions): World {
  const { canvas, tagLayer } = options;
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

  /* ---------------- floating tags ---------------- */

  const tags = set.anchors.map((a) => {
    const el = document.createElement('span');
    el.className = 'story-tag';
    el.textContent = pickAt(pickAt(options.tags, a.stop), a.part);
    tagLayer.appendChild(el);
    // Width and height are measured on first use, and again after a resize.
    return { ...a, el, w: 0, h: 0 };
  });
  /** Boxes of the tags placed this frame, so later ones can step over them. */
  const placed: { x0: number; x1: number; y0: number; y1: number }[] = [];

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
  /** Where the figure is: `target`, followed a little behind. */
  let at = target;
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
  /** How far the picture is slid to clear the caption, and whether to set it again. */
  let offsetX = 0;
  let offsetY = 0;
  let viewStale = true;
  let clock = 0;
  let yaw = 0;
  let hot = -1;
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
  /** Tag positions or states may have changed since they were last written. */
  let tagsStale = true;
  /** Disposed: nothing runs again. */
  let dead = false;
  /** Context lost: paused until the browser hands it back. */
  let lost = false;
  const halted = () => dead || lost;

  const camPos = new Vector3();
  const camLook = new Vector3();
  const tmp = new Vector3();
  const tmp2 = new Vector3();

  const still = () => reduce || tier === 2;

  const insetAt = (i: number) => insets[i] ?? NO_INSET;

  /**
   * Works out the camera for every stop. Each island is framed in the part of
   * the canvas its caption leaves free: beside it on a wide screen, above it
   * on a phone.
   */
  function reframe() {
    poses.forEach((p, i) => {
      const shot = pickAt(SHOTS, i);
      const site = pickAt(SITES, i);
      const inset = insetAt(i);
      const freeW = Math.max(120, width - inset.left);
      const freeH = Math.max(120, height - inset.bottom);
      const a = freeW / freeH;
      // Pull back on a narrow view so the whole island stays in frame...
      let far = a < 1 ? 1 + (1 - a) * 1.1 : 1;
      far *= a < 1.5 ? 1.3 : 1.15;
      // ...and again where the caption takes height: the field of view spans
      // the whole canvas, and the island has only what is above the caption.
      far *= height / freeH;
      p.pos.copy(shot.off).multiplyScalar(far).add(site);
      p.look.copy(shot.look).add(site);
    });
    viewStale = true;
    tagsStale = true;
    shadowsStale = true;
  }

  function heroAt(s: number) {
    const k = Math.min(Math.floor(s), STANDS.length - 2);
    return tmp2.copy(pickAt(STANDS, k)).lerp(pickAt(STANDS, k + 1), s - k);
  }

  /* ---------------- one step of the world ---------------- */

  function step(dt: number) {
    clock += dt;
    const drift = still() ? 0 : dt;

    // The figure follows the page's scroll, a little behind it, so the steps
    // of a wheel become a walk. In a still it stands on the nearest island.
    const prev = at;
    if (still()) at = Math.round(target);
    else {
      at += (target - at) * (1 - Math.exp(-dt * 9));
      if (Math.abs(target - at) < 0.0004) at = target;
    }
    shifting = at !== prev;
    if (shifting) {
      travelled = true;
      const a = heroAt(prev).clone();
      const b = heroAt(at);
      if (a.distanceToSquared(b) > 1e-8) yaw = Math.atan2(b.x - a.x, b.z - a.z);
      phase += Math.abs(at - prev) * STRIDE;
    }
    const walking = !still() && dt > 0 && Math.abs(at - prev) / dt > 0.03;
    gait += ((walking ? 1 : 0) - gait) * Math.min(1, still() ? 1 : dt * 10);
    const hp = heroAt(at);
    const stride = Math.sin(phase) * gait;
    const { hero } = set;
    hero.root.position.set(hp.x, hp.y + Math.abs(stride) * 0.08, hp.z);
    hero.legL.rotation.x = stride * 0.6;
    hero.legR.rotation.x = -stride * 0.6;
    hero.armL.rotation.x = -stride * 0.5;
    hero.armR.rotation.x = stride * 0.5;
    // It faces the way it walks, forwards or back, and the visitor at rest.
    let turn = (gait > 0.2 ? yaw : 0) - hero.root.rotation.y;
    while (turn > Math.PI) turn -= Math.PI * 2;
    while (turn < -Math.PI) turn += Math.PI * 2;
    hero.root.rotation.y += turn * Math.min(1, still() ? 1 : dt * 8);

    // The camera: between the two stops' cameras, with a rise over the bridge.
    const k = Math.min(Math.floor(at), last - 1);
    const e = ease(at - k);
    const from = pickAt(poses, k);
    const to = pickAt(poses, k + 1);
    camPos.copy(from.pos).lerp(to.pos, e);
    camPos.y += still() ? 0 : Math.sin(e * Math.PI) * 2.5;
    camLook.copy(from.look).lerp(to.look, e);
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    // Slide the picture so the island sits in what the caption leaves free.
    const ia = insetAt(k);
    const ib = insetAt(k + 1);
    const ox = (ia.left + (ib.left - ia.left) * e) / 2;
    const oy = (ia.bottom + (ib.bottom - ia.bottom) * e) / 2;
    if (viewStale || Math.abs(ox - offsetX) > 0.5 || Math.abs(oy - offsetY) > 0.5) {
      viewStale = false;
      offsetX = ox;
      offsetY = oy;
      camera.setViewOffset(width, height, -ox, oy, width, height);
    }
    // The tags are projected below, before the renderer would do this itself.
    camera.updateMatrixWorld();

    // Standing on a stop: its tags come up, and at the last one, the leaves.
    const near = Math.round(at);
    const settled = Math.abs(at - near) < 0.05 && Math.abs(target - at) < 0.02;
    if (near !== cur || settled !== arrived) {
      const landing = settled && !arrived;
      cur = near;
      arrived = settled;
      tagsStale = true;
      shadowsStale = true;
      if (landing && cur === last && travelled && !still() && leafLife >= LEAF_LIFE_S) burst();
    }

    // The light follows the figure, so its shadow map only ever has to cover
    // the island in play.
    sun.target.position.copy(hp);
    sun.position.copy(hp).add(tmp.set(18, 30, 14));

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
      r.mesh.position.set(set.beam.x, set.beam.y + r.t * 1.4, set.beam.z - r.t * 0.6);
      r.mesh.rotation.x = Math.PI / 2 - r.t * 0.6;
      r.mesh.scale.setScalar(1 + r.t * 1.6);
      r.material.opacity = still() ? 0.8 : 1 - r.t;
    }

    // Air, Droi, Tech light up one at a time while the figure is with them.
    const nextHot = cur === 1 && arrived && !still() ? Math.floor(clock / HOT_S) % 3 : -1;
    if (nextHot !== hot) {
      hot = nextHot;
      tagsStale = true;
      options.onHot?.(hot);
    }
    set.monuments.forEach((m, k) => {
      const target = k === hot ? 1.12 : 1;
      m.scale.setScalar(m.scale.x + (target - m.scale.x) * Math.min(1, still() ? 1 : dt * 6));
    });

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

    // Tags follow their anchors. The camera is still once it has landed, so
    // this only runs while something travels or after a change.
    if (tagsStale || shifting) placeTags();
  }

  function placeTags() {
    tagsStale = false;
    // Read pass: measure any tag not yet measured, before anything is written,
    // so the browser lays out once rather than once per tag.
    for (const t of tags) {
      if (t.stop === cur && !t.w) {
        t.w = t.el.offsetWidth;
        t.h = t.el.offsetHeight;
      }
    }
    // Write pass. On a narrow canvas neighbours would collide, so each tag
    // steps up over any already placed, and none leaves the box.
    placed.length = 0;
    for (const t of tags) {
      let show = t.stop === cur && arrived;
      if (show) {
        t.anchor.getWorldPosition(tmp).project(camera);
        if (tmp.z > 1) show = false;
        else {
          const x = ((tmp.x + 1) / 2) * width;
          const y = ((1 - tmp.y) / 2) * height;
          const left = Math.max(4, Math.min(width - t.w - 4, x - t.w / 2));
          let top = y - t.h;
          for (let guard = 0; guard < placed.length; guard++) {
            const hit = placed.find(
              (b) => left < b.x1 + 4 && left + t.w > b.x0 - 4 && top < b.y1 + 4 && top + t.h > b.y0 - 4,
            );
            if (!hit) break;
            top = hit.y0 - t.h - 4;
          }
          top = Math.max(4, top);
          placed.push({ x0: left, x1: left + t.w, y0: top, y1: top + t.h });
          t.el.style.transform = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px)`;
        }
      }
      t.el.classList.toggle('is-shown', show);
      t.el.classList.toggle('is-hot', show && t.stop === 1 && t.part === hot);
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
  const travelling = () => Math.abs(target - at) > 0.0004 || gait > 0.02 || leafLife < LEAF_LIFE_S;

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
    tagsStale = true;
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
    setProgress(next) {
      const clamped = Math.max(0, Math.min(last, next));
      if (clamped === target) return;
      const stopChanged = Math.round(clamped) !== Math.round(target);
      // A jump of more than two stops (a link to a far stop) is a cut, not a
      // sprint through everything in between.
      if (Math.abs(clamped - at) > 2.2) {
        at = clamped;
        tagsStale = true;
        shadowsStale = true;
      }
      target = clamped;
      // A still only changes when the nearest island does.
      if (!still()) wake();
      else if (stopChanged) draw();
    },

    setInsets(next) {
      insets = next;
      reframe();
      if (raf) return;
      if (ready || still()) draw();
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
      if (lost) {
        // Keep the size for when the context comes back.
        width = w;
        height = h;
        return;
      }
      width = w;
      height = h;
      // Tag type size follows the breakpoint: measure again.
      for (const t of tags) t.w = 0;
      tagsStale = true;
      shadowsStale = true;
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
      if (halted()) return -1;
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
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      for (const t of tags) t.el.remove();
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
