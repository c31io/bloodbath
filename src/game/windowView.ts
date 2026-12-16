import * as THREE from "three";
import { ROOM } from "./bedroom.js";
import { Facets } from "./colonyView.js";
import { WINDOW } from "./conditions.js";
import type { NightWorld } from "./night.js";

const { sin, cos, PI } = Math;
const vertexShader = `
  varying vec2 local;
  void main() {
    local = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;

/** Two arcs fill with the two rallies. On the last Night, the glass and
 * crossbar swing away together and the signal changes to a pair of wings. */
export class WindowView {
  private right = new THREE.Group();
  private time = { value: 0 };
  private rallies = { value: 0 };
  private open = { value: false };
  private signal = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { time: this.time, rallies: this.rallies, openPane: this.open },
    transparent: true, depthWrite: false, vertexShader,
    fragmentShader: `
      uniform float time, rallies;
      uniform bool openPane;
      varying vec2 local;
      void main() {
        vec2 p = local;
        float d = length(p);
        float beat = 0.5 + 0.5 * sin(time * 3.5);
        float w = max(0.012, fwidth(d));
        float arc = (1.0 - smoothstep(0.02, 0.02 + w, abs(d - 0.64))) * smoothstep(0.03, 0.1, abs(p.x));
        float lit = step(p.x > 0.0 ? 2.0 : 1.0, rallies);
        vec3 color = openPane ? vec3(0.22, 1.3, 1.0) : vec3(1.35, 0.74, 0.25);
        float pulse = fract(time * 0.68);
        float wave = (1.0 - pulse) * (1.0 - smoothstep(0.0, 0.04 + w, abs(d - pulse)));
        vec2 wing = vec2(abs(p.x) - 0.24, p.y - abs(p.x) * (0.48 + 0.3 * beat) + 0.08);
        float icon = openPane ? length(wing * vec2(1.0, 2.7)) - 0.2 : abs(p.y + abs(p.x) - 0.18) - 0.04;
        float mark = (1.0 - smoothstep(0.0, w, icon)) * (1.0 - smoothstep(0.4, 0.48, d));
        float glow = 0.34 * (1.0 - smoothstep(0.05, 0.98, d));
        gl_FragColor = vec4(color, glow + mark + arc * (0.3 + lit * 0.7) + 0.64 * wave);
      }`,
  }));
  private garden?: Garden;

  constructor(private parent: THREE.Group) {
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.74),
      new THREE.MeshBasicMaterial({ color: 0x9db8ff, transparent: true, opacity: 0.11, side: THREE.DoubleSide, depthWrite: false }));
    pane.position.set(-0.4, 0, -0.04);
    const frame = new THREE.MeshStandardMaterial({ color: 0x211934, roughness: 0.9 });
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.05, 0.06), frame);
    bar.position.x = -0.4;
    this.right.add(pane, bar);
    const left = this.right.clone();
    left.position.set(0, 1.78, ROOM.minZ);
    this.right.position.set(0.8, 1.78, ROOM.minZ);
    const stile = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.74, 0.06), frame);
    stile.position.x = -0.78;
    this.right.add(stile);
    this.signal.position.copy(WINDOW);
    this.signal.scale.setScalar(0.26);
    this.signal.visible = false;
    parent.add(left, this.right, this.signal);
  }

  sync(world: NightWorld | null, t: number): void {
    const res = world?.res;
    const open = this.open.value = !!res?.conditions.windowOpen;
    this.right.rotation.y = open ? -1.42 : 0;
    this.signal.visible = !!res && !res.colony.dynasty.endless && res.colony.night >= 24 && res.night.exitProgress === 0;
    if (res && this.signal.visible) {
      this.time.value = t;
      this.rallies.value = res.colony.dynasty.rallies;
      this.signal.scale.setScalar(res.night.rallied ? 0.14 : 0.26);
    }
    if (open && !this.garden) this.garden = new Garden(this.parent);
    if (this.garden) this.garden.sync(open, t, res?.night.exitProgress ?? 0);
  }
}

/** A moonlit pond below the escape path. The reeds frame the flock; a
 * nursery raft surfaces on its own expanding ripple as they settle. */
class Garden {
  private scene = new THREE.Group();
  private time = { value: 0 };
  private arrival = { value: 0 };
  private raft = new Facets(15);

  constructor(parent: THREE.Group) {
    const pond = new THREE.Mesh(new THREE.PlaneGeometry(24, 12), new THREE.ShaderMaterial({
      uniforms: { time: this.time, arrival: this.arrival }, vertexShader,
      fragmentShader: `
        varying vec2 local;
        uniform float time, arrival;
        void main() {
          vec2 p = local + vec2(0.0, 3.7);
          float d = length(p - vec2(-0.29, 0.09));
          float wave = sin(p.y * 128.0 + 2.0 * sin(p.x * 18.0 + time) + time * 1.4);
          float shine = smoothstep(0.8, 1.0, wave) / (1.0 + 13.0 * pow(abs(p.x - 0.55 + p.y * 0.23), 2.0));
          float ring = abs(fract(6.0 * d - 1.25 * time) - 0.5);
          float ripple = (1.0 - smoothstep(0.01, 0.06 + fwidth(ring), ring)) * (1.0 - smoothstep(0.0, 0.6, d));
          vec3 water = mix(vec3(0.015, 0.11, 0.16), vec3(0.007, 0.019, 0.052), smoothstep(0.0, 2.4, length(p)));
          water += vec3(0.12, 0.35, 0.46) * (0.67 * shine + arrival * ripple);
          water += arrival * vec3(0.14, 0.19, 0.04) * (1.0 - smoothstep(0.0, 0.24, d));
          gl_FragColor = vec4(water, 1.0);
        }`,
    }));
    pond.rotation.x = -PI / 2;
    pond.position.z = -3.7;
    this.scene.position.set(WINDOW.x, 1.16, -5.3);
    const plants = new Facets(180);
    for (let i = 0; i < 36; i++) {
      const side = i % 2 ? 1 : -1;
      const x = side * (0.78 + 0.44 * (1 + sin(i * 34)));
      const z = -0.3 + cos(i * 7) * 0.68;
      const h = 0.42 + 0.28 * cos(i * 3.69);
      plants.oval(x, h / 2, z, 0.031, h * 0.59, 0.018, i % 3 ? 0x287679 : 0x55ae91, 0, 0, 0.37 * sin(i * 15));
      if (i % 3 === 0) {
        plants.oval(x, h * 0.59, z, 0.009, h * 0.65, 0.009, 0x6aaa84);
        plants.oval(x, h * 1.25, z, 0.033, 0.102, 0.033, 0xffab65);
      }
    }
    for (let i = 0; i < 6; i++) {
      const x = 0.62 * cos(i * PI / 3);
      const z = 0.64 * sin(i * PI / 3) - 0.18;
      plants.oval(x, 0.005, z, 0.206, 0.014, 0.165, 0x44aa90);
      plants.oval(x + 0.19, 0.004, z + 0.12, 0.108, 0.009, 0.116, 0x2e8272);
      if (i % 2) continue;
      for (let j = 0; j < 12; j++) {
        const a = j * PI / 3 + (j < 6 ? 0 : 0.5);
        const r = j < 6 ? 0.072 : 0.043;
        plants.oval(x + r * sin(a), 0.065, z + r * cos(a), 0.036, 0.021, 0.085,
          j < 6 ? 0xdb8adc : 0xffc8de, j < 6 ? -0.37 : -0.86, a);
      }
      plants.oval(x, 0.09, z, 0.044, 0.048, 0.044, 0xffdd8b);
    }
    for (let i = 0; i < 15; i++) {
      this.raft.oval((i % 5 - 2) * 0.026, 0, (Math.floor(i / 5) - 1) * 0.025,
        0.016, 0.035 + 0.008 * sin(i), 0.016, i % 3 ? 0xffeb9e : 0xffb969, 0, 0, 0.16 * sin(i));
    }
    this.raft.position.set(-0.29, 0.017, -0.09);
    this.scene.add(pond, plants, this.raft);
    parent.add(this.scene);
  }

  sync(open: boolean, t: number, progress: number): void {
    this.scene.visible = open;
    if (!open) return;
    this.time.value = t;
    const growth = this.arrival.value = THREE.MathUtils.smoothstep(progress, 0.64, 0.81);
    this.raft.visible = growth > 0;
    this.raft.scale.setScalar(growth);
    this.raft.position.y = 0.018 + sin(t * 4) * 0.003;
  }
}
