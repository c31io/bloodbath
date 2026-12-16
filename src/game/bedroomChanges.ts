import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { BEDROOM } from "./bedroom.js";
import { BLANKET, NET, SPRAY, type Conditions } from "./conditions.js";
import type { NightWorld } from "./night.js";

function blanket() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#475487";
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 512; i += 64) {
    g.fillStyle = "#a995cb55";
    g.fillRect(i, 0, 25, 512);
    g.fillRect(0, i, 512, 25);
    g.fillStyle = "#26224999";
    g.fillRect(i + 30, 0, 4, 512);
    g.fillRect(0, i + 30, 512, 4);
  }
  g.strokeStyle = "#d2afbc";
  g.lineWidth = 7;
  g.strokeRect(17, 17, 478, 478);
  const plaid = new THREE.CanvasTexture(canvas);
  plaid.colorSpace = THREE.SRGBColorSpace;
  const { center, size } = BLANKET;
  const quilt = new THREE.Mesh(new RoundedBoxGeometry(size.x, size.y, size.z, 2, 0.04),
    new THREE.MeshStandardMaterial({ map: plaid, emissiveMap: plaid, emissive: 0x737373, roughness: 1 }));
  quilt.position.copy(center);
  return quilt;
}

/** A single thin veil per solid panel. Fade the weave below pixel size, so
 * the face remains legible from the far side of the Bedroom. */
function mosquitoNet() {
  const net = new THREE.Group();
  const gauze = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    vertexShader: `
      varying vec2 cloth;
      void main() {
        cloth = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec2 cloth;
      void main() {
        vec2 thread = vec2(cloth.x + cloth.y, cloth.x - cloth.y) * 21.0;
        vec2 pixel = max(vec2(0.001), fwidth(thread));
        vec2 line = 1.0 - smoothstep(vec2(0.02), vec2(0.02) + pixel, abs(fract(thread) - 0.5));
        line *= 1.0 - smoothstep(0.08, 0.45, pixel);
        gl_FragColor = vec4(0.47, 0.68, 0.86, 0.055 + 0.32 * max(line.x, line.y));
      }`,
  });
  for (const { center, size } of NET.panels) {
    const front = size.x < size.z;
    const roof = size.y < size.z && size.y < size.x;
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(front ? size.z : size.x, roof ? size.z : size.y), gauze);
    if (roof) panel.rotation.x = -Math.PI / 2;
    else if (front) panel.rotation.y = Math.PI / 2;
    panel.position.copy(center);
    net.add(panel);
  }
  // Gold binding on all four cut edges, visible both on entry and on escape.
  const { gap, halfWidth, halfHeight } = NET;
  const gold = new THREE.MeshBasicMaterial({ color: 0xffca66 });
  const horizontal = new THREE.BoxGeometry(0.012, 0.018, 2 * halfWidth + 0.036);
  const vertical = new THREE.BoxGeometry(0.012, 2 * halfHeight, 0.018);
  for (const side of [-1, 1]) {
    const across = new THREE.Mesh(horizontal, gold);
    const upright = new THREE.Mesh(vertical, gold);
    across.position.set(gap.x, gap.y + side * (halfHeight + 0.009), gap.z);
    upright.position.set(gap.x, gap.y, gap.z + side * (halfWidth + 0.009));
    net.add(across, upright);
  }
  return net;
}

function diffuser() {
  const { size } = SPRAY;
  const device = new THREE.Mesh(new RoundedBoxGeometry(size.x, size.y, size.z, 2, 0.022),
    new THREE.MeshStandardMaterial({ color: 0x77718d, roughness: 0.45 }));
  const slots = new THREE.BoxGeometry(0.13, 0.004, 0.014);
  const vent = new THREE.MeshBasicMaterial();
  for (let i = -2; i <= 2; i++) {
    const slot = new THREE.Mesh(slots, vent);
    slot.position.set(0, size.y / 2, i * 0.025);
    device.add(slot);
  }
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(size.x + 0.002, 0.027, size.z + 0.002), vent);
  stripe.position.y = 0.05;
  device.add(stripe);
  return { device, vent };
}

/** The silhouette and rims show the exact extent of the drain. Vapor moves
 * inside it, so the volume also reads when looking straight down or flying in. */
function repellent() {
  const { radius, height, active } = SPRAY;
  const cloud = new THREE.Group();
  cloud.position.set(active.x, 0, active.z);
  const phase = { value: 0 };
  const haze = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 40, 1, true),
    new THREE.ShaderMaterial({
      uniforms: { phase }, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
      vertexShader: `
        varying vec2 shell;
        void main() {
          shell = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform float phase;
        varying vec2 shell;
        void main() {
          float band = shell.y * 15.0 + 0.7 * sin(shell.x * 31.4159 + phase) - phase * 2.0;
          float rim = 1.0 - smoothstep(0.002, 0.018, min(shell.y, 1.0 - shell.y));
          gl_FragColor = vec4(0.52, 0.95, 0.12, 0.08 + 0.045 * sin(band) + rim * 0.44);
        }`,
    }));
  haze.position.y = height / 2;
  const particles = new Float32Array(180 * 3);
  for (let i = 0; i < particles.length; i += 3) {
    const r = radius * Math.sqrt(i / particles.length);
    particles[i] = r * Math.cos(i * 2.4);
    particles[i + 1] = (i * 0.618) % 1;
    particles[i + 2] = r * Math.sin(i * 2.4);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(particles, 3));
  const mist = new THREE.Points(geometry, new THREE.ShaderMaterial({
    uniforms: { phase, height: { value: height } }, transparent: true, depthWrite: false,
    vertexShader: `
      uniform float phase, height;
      varying float opacity;
      void main() {
        float age = fract(position.y + phase * 0.18);
        opacity = sin(age * 3.14159);
        vec4 eye = modelViewMatrix * vec4(position.x, height * age, position.z, 1.0);
        gl_Position = projectionMatrix * eye;
        gl_PointSize = 38.0 / max(0.35, -eye.z);
      }`,
    fragmentShader: `
      varying float opacity;
      void main() {
        float vapor = 1.0 - smoothstep(0.0, 0.5, distance(gl_PointCoord, vec2(0.5)));
        gl_FragColor = vec4(0.58, 1.0, 0.18, opacity * vapor * 0.39);
      }`,
  }));
  cloud.add(haze, mist);
  return { cloud, phase };
}

/** Reuse scene geometry across Nights. The glass model loads asynchronously,
 * independently of both Night changes and its gameplay ripple. */
export class BedroomChanges {
  private current: Conditions | undefined;
  private net?: THREE.Group;
  private quilt?: THREE.Mesh;
  private liquid?: THREE.Mesh;
  private diffuser = diffuser();
  private spray?: { cloud: THREE.Group; phase: { value: number } };

  constructor(private parent: THREE.Group) {
    this.diffuser.device.visible = false;
    parent.add(this.diffuser.device);
  }

  private arrange(c: Conditions | undefined): void {
    if (c?.net && !this.net) this.parent.add(this.net = mosquitoNet());
    if (this.net) this.net.visible = !!c?.net;
    if (c?.blanket && !this.quilt) this.parent.add(this.quilt = blanket());
    if (this.quilt) this.quilt.visible = !!c?.blanket;

    const { device, vent } = this.diffuser;
    device.visible = !!c;
    device.position.copy(c?.repellent ? SPRAY.active : SPRAY.parked);
    vent.color.setHex(c?.repellent ? 0xc6ff49 : 0x191829);
    if (c?.repellent && !this.spray) {
      this.spray = repellent();
      this.parent.add(this.spray.cloud);
    }
    if (this.spray) this.spray.cloud.visible = !!c?.repellent;
    this.current = c;
  }

  sync(world: NightWorld | null, t: number, props: Map<string, THREE.Object3D>): void {
    const c = world?.res.conditions;
    if (c !== this.current) this.arrange(c);
    if (this.spray?.cloud.visible) this.spray.phase.value = t;

    if (!this.liquid) {
      const glass = props.get(BEDROOM.glassSpot.model.file);
      // The vessel generator gives the fill its own blue material; retain
      // the transparent walls and both rim meshes when the glass is dry.
      glass?.traverse((part) => {
        if (part instanceof THREE.Mesh && part.material.color.getHex() === 0x368fb1) this.liquid = part;
      });
    }
    if (this.liquid) this.liquid.visible = !c?.glassEmpty;
  }
}
