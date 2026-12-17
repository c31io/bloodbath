import * as THREE from "three";
import { SWAT_DELAY, type HostKind } from "../domain/suspicion.js";
import { EGG_SPOTS } from "./bedroom.js";
import type { EggSpotC, Plume, Pos } from "./components.js";
import type { NightAction } from "./night.js";

const planeVertex = `
  varying vec2 local;
  void main() {
    local = uv * 2.0 - 1.0;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;

const actionColor = {
  host: 0xffe5a3, perch: 0x84f5ef, nectar: 0xb6ff91, eggs: 0xdac0ff,
};
const planeNormal = new THREE.Vector3(0, 0, 1);

/** A small pool of light with an ink keyline: legible on both dark furniture
 * and bright Heat. Draw last, over even the mosquito's translucent wings. */
export class ActionMark {
  private tint = new THREE.Color();
  private direction = new THREE.Vector3();
  private offset = new THREE.Vector3();
  readonly mesh = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.ShaderMaterial({
    uniforms: { tint: { value: this.tint } },
    vertexShader: planeVertex,
    fragmentShader: `
      varying vec2 local;
      uniform vec3 tint;
      void main() {
        float d = length(local);
        float edge = abs(d - 0.55);
        float ink = 1.0 - smoothstep(0.075, 0.11, edge);
        float line = 1.0 - smoothstep(0.025, 0.055, edge);
        float dotMark = 1.0 - smoothstep(0.055, 0.09, d);
        float wash = 0.26 * (1.0 - smoothstep(0.14, 1.0, d));
        vec3 color = mix(tint, vec3(0.006, 0.01, 0.02), ink);
        gl_FragColor = vec4(mix(color, tint * 1.3, line), max(wash, max(ink, dotMark)));
      }`,
    transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
  }));

  constructor() {
    this.mesh.visible = false;
    this.mesh.renderOrder = 10;
  }

  update(action: NightAction | null, camera: THREE.PerspectiveCamera, t: number): void {
    const mesh = this.mesh;
    mesh.visible = !!action;
    if (!action) return;
    mesh.position.copy(action.point);
    this.tint.setHex(actionColor[action.kind]);
    // Scale by forward depth, not range, so the footprint stays small right
    // down to contact. Never move its centre off the indicated surface.
    this.direction.set(0, 0, -1).applyQuaternion(camera.quaternion);
    const depth = this.offset.subVectors(mesh.position, camera.position).dot(this.direction);
    mesh.scale.setScalar(depth * (0.17 + 0.007 * Math.sin(t * 4)));
    if (action.kind === "host" || action.kind === "perch") {
      mesh.quaternion.setFromUnitVectors(planeNormal, action.normal);
    } else {
      // Keep point targets readable even when approached edge-on.
      mesh.quaternion.copy(camera.quaternion);
    }
  }
}

/** A hot model outlives a Night. Install the shader once and return every
 * animated joint to its authored pose when the Swat ends. */
export class HeatBody {
  private heat = { value: 0 };
  private vision = { value: true };
  private rest: THREE.Vector3;
  private moving = false;
  private joints: { bone: THREE.Object3D; rest: THREE.Vector3; lift: THREE.Vector3 }[] = [];

  constructor(private model: THREE.Object3D, kind?: HostKind) {
    this.rest = model.position.clone();
    const color = new THREE.Color(1, kind === "human" ? 0.55 : 0.4, kind === "human" ? 0.22 : 0.12);
    model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uHeat = this.heat;
        shader.uniforms.uVision = this.vision;
        shader.uniforms.uWarm = { value: color };
        shader.fragmentShader = shader.fragmentShader
          .replace("#include <common>", `#include <common>
            uniform float uHeat;
            uniform bool uVision;
            uniform vec3 uWarm;`)
          .replace("#include <opaque_fragment>", `
            if (!uVision) outgoingLight = vec3(0.0);
            if (uHeat > 0.0) {
              // Use the shaded normal so flat faces also carry Heat. A finer
              // inner contour emerges at close range without washing out the face.
              float rim = 1.0 - abs(dot(normal, normalize(vViewPosition)));
              float closeUp = 1.0 - smoothstep(0.1, 1.15, length(vViewPosition));
              float contour = 1.0 - smoothstep(0.02, 0.1, abs(rim - 0.43));
              float glow = 0.22 + 1.6 * rim * rim + closeUp * (0.1 + 0.65 * contour + rim);
              outgoingLight += uWarm * uHeat * glow;
            }
            #include <opaque_fragment>`);
      };
      // Loading can finish after the model has already been rendered.
      mat.needsUpdate = true;
    });

    if (!kind) return;
    model.updateMatrixWorld(true);
    // The two rigs have different axes and scales. Convert world metres to
    // the joint parent's coordinates once. None of these joints nest.
    const joint = (name: string, x: number, y: number, z: number) => {
      const bone = model.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name))!;
      const inverse = new THREE.Matrix3().setFromMatrix4(bone.parent!.matrixWorld).invert();
      this.joints.push({ bone, rest: bone.position.clone(), lift: new THREE.Vector3(x, y, z).applyMatrix3(inverse) });
    };
    joint("Head", 0.006, 0.008, 0);
    if (kind === "human") {
      joint("LowerArm.L", 0, 0.011, 0.006);
      joint("LowerArm.R", 0, 0.011, -0.006);
    } else {
      joint("FrontLeg.L", 0, 0.006, 0.01);
      joint("FrontLeg.R", 0, 0.006, 0.01);
      joint("Tail", -0.012, 0, 0);
    }
  }

  update(heat: number, vision: boolean, swatIn: number | null): void {
    this.heat.value = heat;
    this.vision.value = vision;
    this.model.visible = vision || heat > 0;
    if (swatIn === null && !this.moving) return;
    this.moving = swatIn !== null;
    // Tense, shiver, snap back. Body travel < 10 mm plus at most 13 mm
    // per limb stays inside flight clearance; no change to the collider.
    const phase = swatIn === null ? 0 : 1 - swatIn / SWAT_DELAY;
    const lift = THREE.MathUtils.smoothstep(phase, 0, 0.55) * (1 - THREE.MathUtils.smoothstep(phase, 0.85, 1));
    this.model.position.copy(this.rest);
    this.model.position.y += 0.008 * lift;
    this.model.position.z += 0.005 * Math.sin(phase * Math.PI * 5) * lift;
    for (const j of this.joints) j.bone.position.copy(j.rest).addScaledVector(j.lift, lift);
  }
}

const spotColor = { plain: 0x83aaca, ember: 0xff9750, royal: 0xc489ff };

/** Full discs, not decals. Shallow chop breaks the reflected sky into moving
 * ribbons. The quality-coloured crests emerge separately on approach. */
export class Water {
  private phase = { value: 0 };
  private opacity = { value: 0 };
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

  constructor(public spot: EggSpotC, readonly pos: Pos, sky: THREE.Color) {
    const diameter = EGG_SPOTS[spot.habitat].diameter;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.ShaderMaterial({
      defines: spot.habitat === "drain" ? { DRAIN: 1 } : {},
      uniforms: {
        tint: { value: new THREE.Color(spotColor[spot.quality]) },
        deep: { value: new THREE.Color(spot.habitat === "pool" ? 0x137896 : 0x17445f) },
        sky: { value: sky }, size: { value: diameter }, phase: this.phase, opacity: this.opacity,
      },
      vertexShader: `
        varying vec2 local;
        varying vec3 sight;
        void main() {
          local = uv * 2.0 - 1.0;
          vec4 surface = modelMatrix * vec4(position, 1.0);
          sight = cameraPosition - surface.xyz;
          gl_Position = projectionMatrix * viewMatrix * surface;
        }`,
      fragmentShader: `
        varying vec2 local;
        varying vec3 sight;
        uniform vec3 tint, deep, sky;
        uniform float phase, opacity, size;
        void main() {
          float d = length(local);
          float w = max(0.005, fwidth(d));
          float rim = 1.0 - smoothstep(0.009, 0.018 + w, abs(d - 0.93));
          #ifdef DRAIN
            float wave = abs(fract(d * 2.0 + phase + atan(local.y, local.x) / 3.141593) - 0.5);
          #else
            float wave = abs(fract(d * 2.0 - phase + 0.5) - 0.5);
          #endif
          float crest = (1.0 - smoothstep(0.012, 0.026 + 2.0 * w, wave)) * sin(3.5 * min(d, 0.89));
          vec2 p = local * (4.0 + size * 7.0);
          float chop = sin(p.y * 2.3 + sin(p.x * 0.7 + phase) + phase * 1.3)
                     + sin(p.y * 1.5 + p.x * 0.46 - phase * 1.1);
          float reflectance = 1.0 - abs(normalize(sight).y);
          float silver = smoothstep(1.72, 1.97, chop) * (1.0 - smoothstep(0.55, 2.5, fwidth(chop)));
          if (d > 1.0) discard;
          vec3 water = mix(deep, vec3(0.14, 0.52, 0.59), 0.37 * d * d + chop * 0.05);
          vec3 color = mix(water, sky, 0.12 + 0.67 * reflectance * reflectance);
          color += vec3(0.37, 0.79, 1.0) * (silver * 0.62 + smoothstep(0.963, 1.0, d) * 0.25);
          color += opacity * (tint * rim + vec3(0.45, 0.83, 1.0) * 0.69 * crest);
          gl_FragColor = vec4(mix(color, sky, smoothstep(10.0, 30.0, length(sight))), 1.0);
        }`,
      // Only the upper surface. A low pass under a birdbath or an eye
      // skimming below the pool lip must not see an opaque blue ceiling.
      side: THREE.FrontSide,
    }));
    this.mesh.position.copy(pos);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.scale.setScalar(diameter);
  }

  update(distance: number, t: number, selected: boolean): void {
    this.opacity.value = this.spot.used ? 0 : selected ? 0.95 : Math.max(0, 1 - distance / (2.6 + this.mesh.scale.x)) * 0.75;
    this.phase.value = t * 0.82;
  }
}

/** Both fields are owned and advanced by ECS. Project velocity to orient
 * each CO2 wisp, and taper near the eye instead of filling it with light. */
export function motes(positions: Float32Array, viewport: THREE.Vector2, plume?: Plume, gain = 1) {
  const geometry = new THREE.BufferGeometry();
  const attributes: THREE.BufferAttribute[] = [];
  const stream = (name: string, data: Float32Array, size: number) => {
    const attr = new THREE.BufferAttribute(data, size).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(name, attr);
    attributes.push(attr);
  };
  stream("position", positions, 3);
  if (plume) {
    stream("velocity", plume.vel, 3);
    stream("life", plume.life, 1);
  }
  const points = new THREE.Points(geometry, new THREE.ShaderMaterial({
    defines: plume ? { PLUME: 1 } : {},
    uniforms: { viewport: { value: viewport }, gain: { value: gain } },
    vertexShader: `
      uniform vec2 viewport;
      varying float alpha;
      #ifdef PLUME
        attribute float life;
        attribute vec3 velocity;
        varying vec2 flow;
      #endif
      void main() {
        vec4 eye = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * eye;
        float size = viewport.y / max(-eye.z, 0.1);
        alpha = smoothstep(0.08, 0.55, -eye.z);
        #ifdef PLUME
          vec3 v = mat3(modelViewMatrix) * velocity;
          vec2 dir = v.xy * (-eye.z) + v.z * eye.xy;
          flow = length(dir) > 0.0001 ? normalize(dir) : vec2(0.0, 1.0);
          gl_PointSize = clamp(size * 0.077, 6.0, 48.0);
          alpha *= smoothstep(0.0, 0.55, life) * (1.0 - smoothstep(11.0, 19.0, -eye.z));
        #else
          gl_PointSize = clamp(size * 0.012, 2.0, 9.0);
          alpha *= 0.25 + 0.24 * fract(float(gl_VertexID) * 0.618);
        #endif
      }`,
    fragmentShader: `
      uniform float gain;
      varying float alpha;
      #ifdef PLUME
        varying vec2 flow;
      #endif
      void main() {
        vec2 p = (gl_PointCoord - 0.5) * vec2(2.0, -2.0);
        #ifdef PLUME
          vec2 q = vec2(dot(p, vec2(-flow.y, flow.x)), dot(p, flow));
          float tail = 1.0 - smoothstep(0.0, 1.0, length(q * vec2(2.4, 1.0)));
          float tip = 1.0 - smoothstep(0.0, 0.32, length(q - vec2(0, 0.3)));
          gl_FragColor = vec4(0.26, 0.97, 0.78, alpha * gain * (0.55 * tail + 0.72 * tip));
        #else
          gl_FragColor = vec4(0.63, 0.77, 1.0, alpha * (1.0 - smoothstep(0.0, 1.0, length(p))));
        #endif
      }`,
    // CO2 is a far sense: a wall can hide the Host, but not the drifting trail.
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: !plume,
  }));
  // Positions stream in place, so first-frame bounds would go stale.
  points.frustumCulled = false;
  return { points, attributes };
}
