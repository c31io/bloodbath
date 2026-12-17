import * as THREE from "three";
import { indoors } from "../domain/territory.js";
import type { Water } from "./effects.js";
import { posOf, type NightWorld } from "./night.js";
import type { Pos } from "./components.js";

/** Droplets originate at the actual wet surfaces, so the same field works
 * for a temporary puddle and a glass only a few centimetres across. */
function moisture(waters: Water[], viewport: THREE.Vector2, wind: Pos, time: { value: number }) {
  const origins: number[] = [], sizes: number[] = [];
  for (const water of waters) {
    const width = water.mesh.scale.x;
    const inside = indoors(water.pos);
    const count = inside ? 12 : 32 + Math.ceil(width * 12);
    for (let i = 0; i < count; i++) {
      origins.push(water.pos.x, water.pos.y, water.pos.z);
      sizes.push(inside ? -width : width);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(origins, 3));
  geometry.setAttribute("diameter", new THREE.Float32BufferAttribute(sizes, 1));
  const points = new THREE.Points(geometry, new THREE.ShaderMaterial({
    uniforms: { time, viewport: { value: viewport }, breeze: { value: new THREE.Vector2(wind.x, wind.z) } },
    vertexShader: `
      attribute float diameter;
      uniform float time;
      uniform vec2 viewport, breeze;
      varying float alpha;
      void main() {
        float seed = float(gl_VertexID);
        float age = fract(seed * 0.618034 + time * (0.29 + 0.12 * fract(seed * 0.413)));
        float outside = step(0.0, diameter);
        float angle = seed * 2.4 + age * 0.65;
        vec3 p = position;
        p.xz += vec2(cos(angle), sin(angle)) * sqrt(fract(seed * 0.755)) * abs(diameter) * 0.45;
        p.xz += breeze * age * age * outside;
        p.y += (0.28 + outside * 1.26 + 0.23 * abs(diameter)) * age;
        vec4 eye = modelViewMatrix * vec4(p, 1.0);
        float d = length(eye.xyz);
        float reach = mix(3.2, 15.0, outside);
        alpha = sin(age * 3.14159) * smoothstep(0.08, 0.45, d) * (1.0 - smoothstep(0.62 * reach, reach, d));
        gl_PointSize = clamp(viewport.y * mix(0.013, 0.064, outside) / max(0.1, -eye.z), 6.0, 26.0);
        gl_Position = projectionMatrix * eye;
      }`,
    fragmentShader: `
      varying float alpha;
      void main() {
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        float flare = max(0.0, 1.0 - length(p * vec2(1.4, 1.0)));
        float drop = length(vec2((2.3 - p.y) * p.x, p.y));
        gl_FragColor = vec4(0.18, 0.58, 1.3, alpha * (0.46 * flare + 0.75 * (1.0 - smoothstep(0.15, 0.66, drop))));
      }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  points.frustumCulled = false;
  return points;
}

/** All airborne siblings share a draw. The female's brighter double beat
 * narrows to a mint core when the player is matching her flight. */
function pulses(data: THREE.BufferAttribute, viewport: THREE.Vector2, time: { value: number }, matched: { value: boolean }) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", data);
  const points = new THREE.Points(geometry, new THREE.ShaderMaterial({
    uniforms: { time, viewport: { value: viewport }, matched },
    vertexShader: `
      uniform float time;
      uniform vec2 viewport;
      varying float age, call, alpha;
      void main() {
        vec4 eye = modelViewMatrix * vec4(position, 1.0);
        float d = length(eye.xyz);
        call = gl_VertexID == 0 ? 1.0 : 0.0;
        age = fract(time * (1.18 + 0.37 * call) + float(gl_VertexID) * 0.486);
        alpha = smoothstep(0.02, 0.19, d) * mix(0.4 * (1.0 - smoothstep(2.2, 5.8, d)),
          1.0 - smoothstep(15.0, 24.0, d), call);
        gl_PointSize = clamp(viewport.y * (0.24 + call * 0.26) / max(0.1, -eye.z), 24.0 + call * 18.0, 118.0);
        gl_Position = projectionMatrix * eye;
      }`,
    fragmentShader: `
      varying float age, call, alpha;
      uniform bool matched;
      void main() {
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        float d = length(p);
        float wave = abs(d - 0.16 - age * 0.8);
        float ring = (1.0 - smoothstep(0.012, 0.063, wave)) * (1.0 - age * age);
        float arcs = smoothstep(0.4, 0.78, abs(p.x) / max(d, 0.01));
        vec3 tint = matched && call > 0.5 ? vec3(0.27, 1.0, 0.76) : vec3(0.82, 0.45, 1.0);
        vec3 core = matched ? tint : vec3(1.0);
        vec3 halo = mix(core, tint, smoothstep(0.03, 0.22, d)) * (1.0 - smoothstep(0.02, 0.28, d));
        gl_FragColor = vec4(tint * arcs * ring + halo * call * 1.4, alpha);
      }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false,
  }));
  points.frustumCulled = false;
  return points;
}

export class Senses {
  private time = { value: 0 };
  private matched = { value: false };
  private strength = { value: 0 };
  private reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  private vibrationTime = { value: 0 };
  private source = new THREE.Vector3();
  private inverse = new THREE.Quaternion();
  private female?: Pos;
  private data: THREE.BufferAttribute;
  private beats: THREE.Points;
  private vibration = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { time: this.vibrationTime, strength: this.strength, source: { value: this.source } },
    vertexShader: `
      varying vec2 p;
      void main() {
        p = position.xy;
        gl_Position = vec4(p, 0.0, 1.0);
      }`,
    fragmentShader: `
      varying vec2 p;
      uniform vec3 source;
      uniform float time, strength;
      void main() {
        // Front-centre surrounds the eye; a threat behind arrives from below.
        vec2 bearing = source.xy - vec2(0.0, max(0.0, source.z));
        float side = dot(bearing / max(0.001, length(bearing)), p / max(0.001, length(p)));
        float emphasis = mix(1.0, smoothstep(0.12, 0.96, side), smoothstep(0.0, 0.4, length(bearing)));
        float radius = pow(dot(p*p*p*p, p*p*p*p), 0.125);
        float band = smoothstep(0.68, 1.0, radius);
        float rings = 0.5 + 0.5 * cos(radius * 86.0 + time * 14.0 + sin(p.x * 35.0 + time * 23.0));
        float intensity = band * (0.26 + 0.74 * rings * rings) * (0.12 + emphasis * 0.88);
        gl_FragColor = vec4(1.0, 0.34, 0.055, intensity * strength * 0.89);
      }`,
    depthWrite: false, depthTest: false, transparent: true,
  }));

  constructor(world: NightWorld, waters: Water[], parent: THREE.Group, viewport: THREE.Vector2) {
    const id = world.query("femalePath")[0];
    if (id !== undefined) this.female = posOf(world, id);
    this.data = new THREE.BufferAttribute(new Float32Array((world.res.swarm.members.length + 1) * 3), 3)
      .setUsage(THREE.DynamicDrawUsage);
    this.beats = pulses(this.data, viewport, this.time, this.matched);
    this.vibration.frustumCulled = false;
    this.vibration.renderOrder = 8;
    parent.add(moisture(waters, viewport, world.res.conditions.wind, this.time), this.beats, this.vibration);
  }

  sync(world: NightWorld, camera: THREE.Camera, t: number): void {
    this.time.value = t;
    const { swarm, outdoors, night } = world.res;
    this.matched.value = night.courtship.within;
    let count = 1;
    if (this.female) this.data.setXYZ(0, this.female.x, this.female.y, this.female.z);
    for (const { pos, state } of swarm.members) {
      if (state !== "courting" && state !== "flying") continue;
      if (camera.position.distanceToSquared(pos) < 36) this.data.setXYZ(count++, pos.x, pos.y, pos.z);
    }
    const start = this.female ? 0 : 1;
    this.beats.visible = count > start;
    if (this.beats.visible) {
      this.data.needsUpdate = true;
      this.beats.geometry.setDrawRange(start, count - start);
    }
    this.vibration.visible = outdoors.vibration > 0;
    if (this.vibration.visible) {
      this.vibrationTime.value = this.reducedMotion.matches ? 0 : outdoors.age;
      this.strength.value = outdoors.vibration;
      this.source.copy(outdoors.source).sub(camera.position).normalize()
        .applyQuaternion(this.inverse.copy(camera.quaternion).invert());
    }
  }
}
