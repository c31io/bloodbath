import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { hasMutation } from "../domain/dynasty.js";
import type { HabitatId } from "../domain/types.js";
import { indoors } from "../domain/territory.js";
import { BEDROOM, EGG_SPOTS, ROOM, SILL } from "./bedroom.js";
import { BOUNDS } from "./block.js";
import { BedroomChanges } from "./bedroomChanges.js";
import { ColonyView } from "./colonyView.js";
import { Landscape } from "./landscape.js";
import { NeighborsView } from "./neighborsView.js";
import { WeatherView } from "./weatherView.js";
import { Senses } from "./senses.js";
import { Sky } from "./sky.js";
import { swarmSwat } from "./swarm.js";
import { sweep, type Collider } from "./collision.js";
import { CollisionView } from "./wireframe.js";
import { ActionMark, HeatBody, Water, motes } from "./effects.js";
import { loadProps } from "./props.js";
import { HERO_BODY } from "./components.js";
import type { EggSpotC, Fan, Host, Hot, Mosquito, Plume, Pos } from "./components.js";
import type { NightWorld } from "./night.js";
import { playerState, posOf } from "./night.js";

export interface SenseChannels {
  world: boolean;
  heat: boolean;
  co2: boolean;
}

// Limit the cost of the multisampled HDR buffers and bloom on HiDPI laptops.
function pixelRatio(): number {
  return Math.min(devicePixelRatio, 2, Math.sqrt(2_400_000 / (innerWidth * innerHeight)));
}

interface ParticleField {
  points: THREE.Points;
  attributes: THREE.BufferAttribute[];
}

interface HotView {
  file: string;
  pos: Pos;
  hot: Hot;
  host?: Host;
  body?: HeatBody;
}

const HEAT_RANGE = 3.2;

export class GameView {
  readonly scene = new THREE.Scene();
  private renderer: THREE.WebGLRenderer;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer;
  private worldGroup = new THREE.Group();
  private sky = new Sky(this.scene, this.worldGroup);
  private landscape = new Landscape(this.worldGroup);
  private weather = new WeatherView(this.worldGroup);
  private bedroom = new BedroomChanges(this.worldGroup);
  private colony?: ColonyView;
  private senses?: Senses;
  private current: NightWorld | null = null;
  private collisionLines?: CollisionView;
  private mark = new ActionMark();
  private heatGroup = new THREE.Group();
  private neighbors = new NeighborsView(this.heatGroup);
  private bodies = new Map<string, HeatBody>();
  private hot: HotView[] = [];
  private co2Group = new THREE.Group();
  private viewport = new THREE.Vector2();
  private plumes: (ParticleField & { pos: Pos })[] = [];
  private dust?: ParticleField;
  private nightGroup = new THREE.Group();
  private propsGroup = new THREE.Group();
  private props = new Map<string, THREE.Object3D>();
  private fallbacks: THREE.Object3D[] = [];
  private surfaces = new Map<HabitatId, Water>();
  private waters: Water[] = [];
  private fanBlades?: THREE.Group;
  private fan?: Fan;
  private idleAngle = 0;
  private clock = new THREE.Clock();
  // The hero: the player's own mosquito body. A camera child in play (the
  // lower-center "you" silhouette), a hovering showpiece on the menu. Wings
  // are named pivot groups in the GLB; the abdomen group pulses while feeding.
  private heroPivot = new THREE.Group();
  private heroModel: THREE.Group | null = null;
  private heroWingR: THREE.Object3D | null = null;
  private heroWingL: THREE.Object3D | null = null;
  private heroAbdomen: THREE.Object3D | null = null;
  /** eased pivot-retraction factor: 1 = full body offset, <1 = pulled in
   *  against nearby geometry (model rescaled to hold apparent size) */
  private heroF = 1;
  private heroSize = 1;
  private wingLength = 1;
  private heroOffset = new THREE.Vector3();
  private heroAir = 1; // 1 flying, 0 landed
  private flapPhase = 0;
  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(pixelRatio());
    this.renderer.setSize(innerWidth, innerHeight);

    // The landing mark and retracted body must both fit at 25 mm clearance.
    this.camera = new THREE.PerspectiveCamera(68, innerWidth / innerHeight, 0.004, 65);
    // The hero model rides the camera: it must be in the scene graph for
    // camera children to render.
    this.scene.add(this.camera);
    this.camera.add(this.heroPivot);
    void new GLTFLoader()
      .loadAsync(`${import.meta.env.BASE_URL}models/mosquito.glb`)
      .then((gltf) => {
        this.heroModel = gltf.scene;
        // A fine, cool edge separates the indigo body from dark foliage.
        this.heroModel.traverse((o) => {
          if (!(o instanceof THREE.Mesh)) return;
          const material = o.material as THREE.MeshStandardMaterial;
          material.onBeforeCompile = (shader) => {
            shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", `
              float edge = 1.0 - abs(dot(normal, normalize(vViewPosition)));
              outgoingLight += vec3(0.17, 0.28, 0.54) * edge * edge * edge;
              #include <opaque_fragment>`);
          };
        });
        this.heroWingR = this.heroModel.getObjectByName("wingR") ?? null;
        this.heroWingL = this.heroModel.getObjectByName("wingL") ?? null;
        this.heroAbdomen = this.heroModel.getObjectByName("abdomen") ?? null;
        this.heroPivot.add(this.heroModel);
      })
      .catch(() => {}); // cosmetic: play without the hero if it fails to load
    // MSAA on the composer's target: the post pipeline bypasses the canvas
    // multisample buffer, so without this every edge aliases on DPR-1 screens.
    // The target must be DRAWING-BUFFER sized: EffectComposer never resizes a
    // custom target on its own, and a CSS-sized one renders the whole frame at
    // 1x and upscales - big pixels on every DPR>1 screen until a resize fires.
    const buf = this.renderer.getDrawingBufferSize(this.viewport);
    this.composer = new EffectComposer(
      this.renderer,
      new THREE.WebGLRenderTarget(buf.x, buf.y, { samples: 4, type: THREE.HalfFloatType }),
    );
    this.scene.add(this.worldGroup, this.heatGroup, this.co2Group);
    this.worldGroup.add(this.propsGroup, this.nightGroup, this.mark.mesh);

    this.buildBedroomDetails();
    this.buildLights();
    for (const habitat of Object.keys(EGG_SPOTS) as HabitatId[]) {
      const { quality, anchor } = EGG_SPOTS[habitat];
      const water = new Water({ habitat, quality, used: false }, anchor, this.sky.fog.color);
      water.mesh.visible = habitat !== "puddle";
      this.surfaces.set(habitat, water);
      this.worldGroup.add(water.mesh);
    }
    void loadProps(this.propsGroup).then(() => {
      for (const wrapper of this.propsGroup.children) {
        if (wrapper.userData.file) this.props.set(wrapper.userData.file, wrapper);
      }
      for (const mesh of this.fallbacks) mesh.visible = false;
      this.bindProps();
    });

    this.composer.addPass(new RenderPass(this.scene, this.camera));
    const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.42, 0.72, 0.64);
    this.composer.addPass(bloom);
    this.composer.addPass(new OutputPass());
    this.composer.setSize(innerWidth, innerHeight); // align internal sizes with the buffer

    addEventListener("resize", () => {
      this.camera.aspect = innerWidth / innerHeight;
      this.camera.updateProjectionMatrix();
      const ratio = pixelRatio();
      if (this.renderer.getPixelRatio() !== ratio) {
        this.renderer.setPixelRatio(ratio);
        this.composer.setPixelRatio(ratio);
      }
      this.renderer.setSize(innerWidth, innerHeight);
      this.renderer.getDrawingBufferSize(this.viewport);
      this.composer.setSize(innerWidth, innerHeight);
    });
  }

  private mat(color: number, opts: { emissive?: number; ei?: number; rough?: number } = {}): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({
      color,
      emissive: opts.emissive ?? 0x000000,
      emissiveIntensity: opts.ei ?? 1,
      roughness: opts.rough ?? 0.9,
      metalness: 0,
    });
  }

  private box(w: number, h: number, d: number, x: number, y: number, z: number, material: THREE.Material): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    this.propsGroup.add(mesh);
    return mesh;
  }

  private buildLights(): void {
    const lamp = new THREE.PointLight(0xffa050, 9, 6, 2);
    lamp.position.set(BEDROOM.lamp.anchor.x, BEDROOM.lamp.anchor.y, BEDROOM.lamp.anchor.z);
    this.scene.add(lamp);
    const laptopGlow = new THREE.PointLight(0x9fd0ff, 2.2, 2.2, 2);
    laptopGlow.position.set(BEDROOM.laptop.anchor.x, BEDROOM.laptop.anchor.y + 0.1, BEDROOM.laptop.anchor.z);
    this.scene.add(laptopGlow);
  }

  private buildBedroomDetails(): void {
    const { size, center } = SILL;
    this.box(size.x, size.y, size.z, center.x, center.y, center.z, this.mat(0x35294a));
    this.box(1.0, 0.02, 1.4, -1.5, 0.02, 1.5, this.mat(0x5a3550, { rough: 1 }));
    this.box(0.05, 2.0, 0.9, ROOM.maxX - 0.06, 1.0, 1.2, this.mat(0x35294a));

    // ceiling fan: hub + three blades, spun by the ECS angle each frame
    const fanGroup = new THREE.Group();
    fanGroup.position.set(BEDROOM.fan.anchor.x, BEDROOM.fan.anchor.y, BEDROOM.fan.anchor.z);
    fanGroup.add(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.1, 12), this.mat(0x151221)));
    for (let i = 0; i < 3; i++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.015, 0.16), this.mat(0x241d38, { rough: 0.6 }));
      blade.position.x = 0.42;
      blade.rotation.z = 0.35;
      const arm = new THREE.Group();
      arm.add(blade);
      arm.rotation.y = (i * Math.PI * 2) / 3;
      fanGroup.add(arm);
    }
    this.fanBlades = fanGroup;
    this.propsGroup.add(fanGroup);
  }

  /** Drop every per-Night mesh. Loaded models and their shaders are shared
   * across Nights, but no pose or Heat should carry into the menu. */
  private clearNight(): void {
    for (const group of [this.nightGroup, this.co2Group]) {
      for (const child of group.children) {
        const o = child as THREE.Mesh | THREE.Points;
        if (o instanceof THREE.InstancedMesh) o.dispose(); // instance attributes
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
      group.clear();
    }
    this.current = null;
    this.collisionLines?.reset();
    for (const body of this.bodies.values()) body.update(0, true, null);
    for (const [habitat, water] of this.surfaces) {
      water.mesh.visible = habitat !== "puddle";
      delete water.mesh.userData.entity;
    }
    this.mark.mesh.visible = false;
    this.fallbacks.length = this.hot.length = this.waters.length = 0;
    this.plumes.length = 0;
    this.dust = undefined;
    this.fan = undefined;
    this.senses = undefined;
    this.colony = undefined;
    this.flapPhase = 0;
    this.heroF = this.heroAir = this.heroSize = this.wingLength = 1;
  }

  private fallback(mesh: THREE.Mesh): THREE.Mesh {
    this.fallbacks.push(mesh);
    return mesh;
  }

  /** Either the models or the Night can arrive first. Only bind the latest
   * Night and keep a single shader and rest pose per loaded model. */
  private bindProps(): void {
    for (const fx of this.hot) {
      let body = this.bodies.get(fx.file);
      if (!body) {
        const model = this.props.get(fx.file)!;
        this.heatGroup.add(model); // Heat can be isolated from Vision
        body = new HeatBody(model, fx.host?.kind);
        this.bodies.set(fx.file, body);
      }
      fx.body = body;
    }
  }

  /** Bind live ECS entities to view meshes: Hosts, Heat, Egg Spots, Nectar, airflow, CO2 and the female. */
  bindWorld(world: NightWorld): void {
    this.clearNight();
    this.current = world;
    const { conditions, colony, character, swarm } = world.res;
    this.heroSize = colony.skills.has("rapidDevelopment") ? 0.85 : 1;
    this.wingLength = hasMutation(character, "wings") ? 1.3 : 1;
    for (const id of world.query("hot")) {
      const pos = world.get<Pos>(id, "pos")!;
      const host = world.get<Host>(id, "host");
      const hot = world.get<Hot>(id, "hot")!;
      this.hot.push({ file: hot.body, pos, host, hot });
      if (this.props.size) continue;
      if (!host) {
        const prop = this.fallback(new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 10), this.mat(0xffb060, { emissive: 0xffb060, ei: 1.6 })));
        prop.position.copy(pos);
        prop.userData.entity = id;
        this.nightGroup.add(prop);
        continue;
      }
      if (host.kind === "human") {
        const body = this.fallback(new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.9, 4, 8), this.mat(0xb98d7a, { rough: 0.8 })));
        body.rotation.z = Math.PI / 2;
        body.position.set(pos.x - 0.15, pos.y + 0.08, pos.z);
        body.userData.entity = id;
        this.nightGroup.add(body);
        const head = this.fallback(new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 12), this.mat(0xc9a08c, { rough: 0.8 })));
        head.position.set(pos.x - 0.85, pos.y + 0.12, pos.z);
        head.userData.entity = id;
        this.nightGroup.add(head);
      } else {
        const body = this.fallback(new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.28, 4, 8), this.mat(0x8a6242, { rough: 1 })));
        body.rotation.z = Math.PI / 2;
        body.position.set(pos.x, pos.y + 0.09, pos.z);
        body.userData.entity = id;
        this.nightGroup.add(body);
        const head = this.fallback(new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 10), this.mat(0x9a7050, { rough: 1 })));
        head.position.set(pos.x + 0.24, pos.y + 0.16, pos.z);
        head.userData.entity = id;
        this.nightGroup.add(head);
        for (const dz of [-0.04, 0.04]) {
          const ear = this.fallback(new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.07, 6), this.mat(0x8a6242, { rough: 1 })));
          ear.position.set(pos.x + 0.26, pos.y + 0.26, pos.z + dz);
          this.nightGroup.add(ear);
        }
      }

    }

    for (const surface of this.surfaces.values()) surface.mesh.visible = false;
    for (const id of world.query("eggSpot")) {
      const spot = world.get<EggSpotC>(id, "eggSpot")!;
      const water = this.surfaces.get(spot.habitat)!;
      water.spot = spot;
      water.mesh.visible = true;
      water.mesh.userData.entity = id;
      this.waters.push(water);
    }
    this.senses = new Senses(world, this.waters, this.nightGroup, this.viewport);
    const nurseries = this.waters.filter(w => colony.dynasty.occupied[w.spot.habitat] !== undefined);
    if (swarm.members.length || nurseries.length) {
      this.colony = new ColonyView(swarm.members.length, nurseries, 0.12 * this.heroSize);
      this.nightGroup.add(this.colony.bodies);
    }

    if (this.props.size) this.bindProps();
    else for (const id of world.query("plant")) {
      const pos = world.get<Pos>(id, "pos")!;
      if (!indoors(pos)) continue;
      const pot = this.fallback(new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.08, 0.16, 10), this.mat(0x7a4a3a)));
      pot.position.set(pos.x, pos.y - 0.08, pos.z);
      pot.userData.entity = id;
      this.nightGroup.add(pot);
      for (let i = 0; i < 5; i++) {
        const leaf = this.fallback(new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.42, 5), this.mat(0x2f5a3a, { rough: 1 })));
        const a = (i / 5) * Math.PI * 2;
        leaf.position.set(pos.x + Math.cos(a) * 0.05, pos.y + 0.16, pos.z + Math.sin(a) * 0.05);
        leaf.rotation.set(Math.sin(a) * 0.4, 0, Math.cos(a) * 0.4);
        leaf.userData.entity = id;
        this.nightGroup.add(leaf);
      }
    }

    // CO2 plumes: animals only — the plumes system integrates, the view uploads
    const gain = playerState(world)?.mosquito.senseMod ?? 1;
    for (const id of world.query("plume")) {
      const plume = world.get<Plume>(id, "plume")!;
      const field = motes(plume.positions, this.viewport, plume, gain);
      this.co2Group.add(field.points);
      this.plumes.push({ ...field, pos: posOf(world, id) });
    }

    const fanId = world.query("fan")[0];
    if (fanId !== undefined) {
      this.fan = world.get<Fan>(fanId, "fan")!;
      if (conditions.fan) {
        this.dust = motes(this.fan.dust, this.viewport);
        this.nightGroup.add(this.dust.points);
      }
    }
  }

  /** Null world = menu idle. Keep all spatial views on the same eye and clock. */
  sync(world: NightWorld | null, channels: SenseChannels): void {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const t = performance.now() / 1000;
    const ref = world ? playerState(world) : null;
    const wireOnly = !channels.world && this.collisionLines?.visible;
    const life = world?.res.life;
    this.worldGroup.visible = channels.world;
    this.heroPivot.visible = channels.world && (!life || (life.phase === "emergence" && life.progress >= 0.91));
    this.heatGroup.visible = channels.world || (!!ref && channels.heat && !wireOnly);
    this.co2Group.visible = !!ref && channels.co2 && !wireOnly;
    const fov = ref ? 75 : 68;
    if (this.camera.fov !== fov) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    const eye = this.camera.position;
    if (ref && world) {
      const { mosquito: m, pos: p } = ref;
      this.camera.rotation.set(m.pitch, m.yaw, m.roll, "YXZ");
      this.camera.position.copy(p);
      const action = world.res.night.action;
      this.mark.update(action, this.camera, t);

      const pulse = 0.88 + 0.12 * Math.sin(t * 2.4);
      for (const fx of this.hot) {
        if (!fx.body) continue;
        const d = this.camera.position.distanceTo(fx.pos);
        const heat = channels.heat ? Math.max(0, 1 - d / HEAT_RANGE) * fx.hot.strength * pulse : 0;
        const swat = fx.host && fx.host.kind !== "dog" ? fx.host.state.swatIn ?? swarmSwat(world, fx.host.kind) : null;
        fx.body.update(heat, channels.world && d < 15, swat);
      }

      if (channels.world) {
        this.colony?.sync(world, t);
        this.senses?.sync(world, this.camera, t);
        if (this.dust) {
          this.dust.points.visible = eye.distanceToSquared(BEDROOM.fan.anchor) < 7 * 7;
          if (this.dust.points.visible) for (const attr of this.dust.attributes) attr.needsUpdate = true;
        }
      }

      // Only the ECS advances the fields. Upload in place when visible.
      if (this.co2Group.visible) {
        for (const { points, pos, attributes } of this.plumes) {
          points.visible = eye.distanceToSquared(pos) < 22 * 22;
          if (points.visible) for (const attr of attributes) attr.needsUpdate = true;
        }
      }

      if (this.fan && this.fanBlades) this.fanBlades.rotation.y = this.fan.angle;
      if (this.heroPivot.visible) this.updateHero(dt, t, world, m, ref.vel);
    } else {
      if (this.current) this.clearNight();
      this.idleAngle += dt * 0.16;
      // Across the Garden pond, toward the lit cottage and Bedroom. Keep the
      // pond on the open right of the title even at the ends of the drift.
      eye.set(-11.2 + Math.sin(this.idleAngle) * 0.38, 2.45 + Math.sin(this.idleAngle * 0.72) * 0.09, -9.5);
      this.camera.lookAt(-5.9, 1.02, -4.2);
      if (this.fanBlades) this.fanBlades.rotation.y += dt * 1.5;
      this.updateHero(dt, t, null, null, null);
    }

    const active = ref ? world : null;
    this.sky.sync(active, t);
    this.landscape.sync(active, eye, t);
    this.weather.sync(active, eye, t);
    this.neighbors.sync(active, eye, t, channels.world, channels.heat && !wireOnly);
    this.bedroom.sync(active, t, this.props);
    this.propsGroup.visible = eye.lengthSq() < 15 * 15;
    if (this.collisionLines?.visible) this.collisionLines.sync(active);
    if (channels.world) {
      const selected = active?.res.night.action?.id;
      for (const water of this.surfaces.values()) {
        if (!water.mesh.visible) continue;
        water.update(eye.distanceTo(water.pos), t, selected !== undefined && selected === water.mesh.userData.entity);
      }
    }
    this.composer.render();
  }

  /** How far a point on the camera-mounted body can extend. Water isn't a
   * flight obstacle, but the legs must remain above it during emergence. */
  private clearance(solids: number[][], x: number, y: number, z: number): number {
    const off = this.heroOffset.set(x, y, z).applyQuaternion(this.camera.quaternion);
    const cam = this.camera.position;
    const mg = HERO_BODY.margin;
    let target = sweep(cam, off, undefined, solids)?.time ?? 1;
    if (off.x < 0) target = Math.min(target, (BOUNDS.minX + mg - cam.x) / off.x);
    if (off.x > 0) target = Math.min(target, (BOUNDS.maxX - mg - cam.x) / off.x);
    if (off.z < 0) target = Math.min(target, (BOUNDS.minZ + mg - cam.z) / off.z);
    if (off.z > 0) target = Math.min(target, (BOUNDS.maxZ - mg - cam.z) / off.z);
    if (off.y > 0) target = Math.min(target, (BOUNDS.height - mg - cam.y) / off.y);
    if (off.y < 0) {
      target = Math.min(target, (mg - cam.y) / off.y);
      for (const { pos, mesh } of this.waters) {
        if (cam.y < pos.y) continue;
        const fraction = (pos.y + 0.012 - cam.y) / off.y;
        if (fraction >= target) continue;
        const dx = cam.x + off.x * fraction - pos.x;
        const dz = cam.z + off.z * fraction - pos.z;
        if (dx * dx + dz * dz < (mesh.scale.x * 0.5 + 0.05) ** 2) target = fraction;
      }
    }
    return target;
  }

  /** Hero pose + flap. In play it rides the camera (the lower-center "you");
   *  wings buzz while flying, fold flat when landed, and the belly swells
   *  while feeding. The menu pose is in three-quarter profile. */
  private updateHero(dt: number, t: number, world: NightWorld | null, m: Mosquito | null, vel: Pos | null): void {
    if (!this.heroModel) return;
    const mode = world ? "fp" : "menu";

    // 1 flying, 0 landed; eases over ~0.25 s on takeoff and touchdown
    if (m) this.heroAir += ((m.landedOn !== null ? 0 : 1) - this.heroAir) * Math.min(1, dt * 7);
    else this.heroAir = 1;
    const air = this.heroAir;

    // wing flap: fast buzz in flight (faster with speed), a slow sweep on the
    // menu, stillness when landed. Pivots rotate around the body axis.
    const speed = vel ? Math.hypot(vel.x, vel.y, vel.z) : 0;
    const rate = mode === "menu" ? 4.5 : 13 + 9 * Math.min(speed, 2.2);
    if (air > 0.02) this.flapPhase = (this.flapPhase + dt * rate * air) % 1;
    const buzz = Math.sin(this.flapPhase * Math.PI * 2);
    const base = mode === "menu" ? 0.35 : 0.5;
    const osc = mode === "menu" ? 0.28 : 0.42;
    const theta = (1 - air) * 0.06 + air * (base + osc * buzz);
    if (this.heroWingR) {
      this.heroWingR.rotation.z = theta;
      this.heroWingR.scale.x = this.wingLength;
    }
    if (this.heroWingL) {
      this.heroWingL.rotation.z = -theta;
      this.heroWingL.scale.x = this.wingLength;
    }
    if (world && m && vel) {
      // Trace the nose, low rear legs and both wingtips. A single ray misses
      // the sill during a bank or the water below an upward-looking eye.
      const { solids } = world.res.conditions;
      const { down, fwd, reach } = HERO_BODY;
      const span = 0.1 * this.wingLength * this.heroSize;
      const target = Math.max(0.04, Math.min(
        this.clearance(solids, 0, -down, -fwd - reach),
        this.clearance(solids, 0, -down - 0.032 + 0.025 * air, -fwd + 0.075),
        this.clearance(solids, -span, -down + 0.06, -fwd + 0.035),
        this.clearance(solids, span, -down + 0.06, -fwd + 0.035),
      ));
      this.heroF = Math.min(target, this.heroF + (target - this.heroF) * Math.min(1, dt * 12));
      const k = this.heroF;
      // body: bob and sway with the flap beat, pitch with vertical speed
      const bob = air * 0.006 * Math.sin(this.flapPhase * Math.PI + 1);
      this.heroPivot.position.set(0, (-HERO_BODY.down - 0.025 * (1 - air) + bob) * k, -HERO_BODY.fwd * k);
      this.heroPivot.rotation.set(0, 0, 0);
      this.heroModel.scale.setScalar(0.135 * this.heroSize * k);
      const climb = Math.max(-0.25, Math.min(0.25, vel.y * 0.15)) * air;
      const sway = air * 0.045 * Math.sin(this.flapPhase * Math.PI);
      this.heroModel.rotation.set(-climb + sway * 0.6, Math.PI, sway, "YXZ");
      if (this.heroAbdomen) {
        this.heroAbdomen.scale.setScalar(m.feeding ? 1 + 0.06 * Math.sin(t * 6) : 1);
      }
    } else {
      const halfWidth = 1.5 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * this.camera.aspect;
      const x = halfWidth * 0.56 + 0.035 * Math.sin(t * 0.87);
      this.heroModel.scale.setScalar(0.55 * Math.min(1, halfWidth * 0.82));
      this.heroPivot.position.set(x, -0.27 + 0.04 * Math.sin(t * 2.1), -1.5);
      this.heroPivot.rotation.set(-0.06, -Math.atan2(x, 1.5) - 0.56 + 0.11 * Math.sin(t * 0.65), -0.06, "YXZ");
      this.heroModel.rotation.set(0, 0, 0, "YXZ");
      if (this.heroAbdomen) this.heroAbdomen.scale.setScalar(1);
    }
  }
  /** Independent of Vision for a collision-only view. */
  showCollision(visible: boolean): void {
    if (visible && !this.collisionLines) {
      this.collisionLines = new CollisionView();
      this.scene.add(this.collisionLines);
    }
    if (!visible) this.collisionLines?.reset();
    if (this.collisionLines) this.collisionLines.visible = visible;
  }

  /** Entity id under normalized device coordinates, for the inspector. */
  raycastEntity(nx: number, ny: number): number | undefined {
    const world = this.current;
    if (!world) return;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(nx * 2 - 1, -(ny * 2 - 1)), this.camera);
    const delta = ray.ray.direction.clone().multiplyScalar(this.camera.far);
    let entity: number | undefined;
    let nearest = this.camera.far;
    for (const id of world.query("collider")) {
      const hit = sweep(ray.ray.origin, delta, world.get<Collider>(id, "collider")!);
      if (hit && hit.time * this.camera.far < nearest) {
        nearest = hit.time * this.camera.far;
        entity = id;
      }
    }
    for (const mesh of this.fallbacks) {
      if (!mesh.visible || mesh.userData.entity === undefined) continue;
      const hit = ray.intersectObject(mesh)[0];
      if (hit && hit.distance < nearest) {
        nearest = hit.distance;
        entity = mesh.userData.entity;
      }
    }
    for (const water of this.waters) {
      const hit = ray.intersectObject(water.mesh)[0];
      if (hit && hit.distance < nearest && hit.point.distanceTo(water.pos) <= water.mesh.scale.x / 2) {
        nearest = hit.distance;
        entity = water.mesh.userData.entity;
      }
    }
    return entity;
  }
}
