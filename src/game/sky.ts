import * as THREE from "three";
import { DAWN_SECONDS, type NightWorld } from "./night.js";

// One small repeating field for the ragged edges of cloud banks and lunar seas.
// Filtering at the sampler keeps the high-frequency octaves quiet in motion.
function cloudField(): THREE.DataTexture {
  const pixels = new Uint8Array(128 * 128);
  let seed = 735;
  for (let i = 0; i < pixels.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    pixels[i] = seed >>> 24;
  }
  const map = new THREE.DataTexture(pixels, 128, 128, THREE.RedFormat);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

const skyFragment = `
  varying vec3 ray;
  uniform sampler2D field;
  uniform vec3 horizon, zenith, ground, moon, sun;
  uniform float time, light, rain;

  void main() {
    vec3 dir = normalize(ray);
    float altitude = max(dir.y, 0.0);
    float haze = exp(-5.0 * altitude);
    vec3 color = mix(zenith, horizon, haze);
    float sunset = pow(max(dot(dir, sun), 0.0), 7.0);
    color += light * (1.0 - rain) * sunset * vec3(0.83, 0.26, 0.11);

    // Stars occupy cells on a stereographic projection, with no longitude seam.
    vec2 grid = dir.xz / (1.0 + altitude) * 125.0;
    vec2 cell = floor(grid);
    vec3 hash = fract(cell.xyx * vec3(0.1031, 0.1030, 0.0973));
    hash += dot(hash, hash.yzx + 33.33);
    hash = fract((hash.xxy + hash.yzz) * hash.zyx);
    float width = max(0.07, fwidth(grid.x));
    float star = length(fract(grid) - mix(vec2(0.16), vec2(0.84), hash.xy));
    float shine = (1.0 - smoothstep(0.012, width, star)) * smoothstep(0.965, 1.0, hash.z);
    color += vec3(0.89, 0.9, 1.0) * shine * (1.0 - haze) * (1.0 - light * 0.8)
      * (1.35 + 0.34 * sin(time * 1.6 + hash.x * 37.0));

    float dist = distance(dir, moon);
    float halo = exp(-dist * 9.0) + 0.8 * exp(-abs(dist - 0.055) * 60.0);
    float disc = 1.0 - smoothstep(0.052, 0.054, dist);
    float sea = texture2D(field, (dir.xy - moon.xy) * 0.67).r;
    color += vec3(0.42, 0.65, 1.0) * halo * 0.36;
    color = mix(color, vec3(1.36, 1.42, 1.55) - 0.45 * smoothstep(0.36, 0.75, sea), disc);

    // Perspective layers drift overhead rather than sliding with the eye.
    vec2 cloudUV = dir.xz / (altitude + 0.14) * vec2(0.026, 0.055) + time * vec2(0.0006, 0.00025);
    float f = 0.57 * texture2D(field, cloudUV).r
            + 0.29 * texture2D(field, cloudUV * 2.5).r
            + 0.14 * texture2D(field, cloudUV * 6.0).r;
    float density = smoothstep(0.52, 0.78, f + rain * 0.32);
    vec3 cloud = mix(zenith * 0.6, horizon, (0.31 + 0.4 * haze) * (1.0 - rain * 0.6));
    cloud += vec3(0.7, 0.34, 0.24) * sunset * light * (1.0 - density) * (1.0 - rain);
    color = mix(color, cloud, density * (0.56 + 0.4 * rain) * smoothstep(0.01, 0.18, altitude));
    gl_FragColor = vec4(mix(ground, color, smoothstep(-0.17, 0.035, dir.y)), 1.0);
  }`;

/** The sky, distant haze and illumination share the Night clock, including
 * the long blue interval between the two brief washes of sunlight. */
export class Sky {
  readonly fog = new THREE.Fog(0x645686, 9, 38);
  private skyLight = new THREE.HemisphereLight(0xe1dcff, 0xb98aa7, 1.45);
  private key = new THREE.DirectionalLight(0xffc58f, 2.15);
  private fill = new THREE.DirectionalLight(0x9fc4ff, 0.69);
  private dusk = new THREE.Color(0xffab84);
  private dawn = new THREE.Color(0xffd9aa);
  private overcast = new THREE.Color(0x819abc);
  private horizon = new THREE.Color();
  private zenith = new THREE.Color();
  private sun = new THREE.Vector3();
  private moon = new THREE.Vector3();
  private time = { value: 0 };
  private light = { value: 0 };
  private rain = { value: 0 };
  private dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: {
      field: { value: cloudField() }, horizon: { value: this.horizon }, zenith: { value: this.zenith },
      ground: { value: this.fog.color }, sun: { value: this.sun }, moon: { value: this.moon },
      time: this.time, light: this.light, rain: this.rain,
    },
    vertexShader: `
      varying vec3 ray;
      void main() {
        ray = position;
        vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * ray, 1.0);
        gl_Position = clip.xyww;
      }`,
    fragmentShader: skyFragment,
  }));

  constructor(scene: THREE.Scene, parent: THREE.Group) {
    this.dome.frustumCulled = false;
    this.dome.renderOrder = 100; // only shade the sky left by opaque geometry
    this.fill.position.set(4, 2, 3);
    parent.add(this.dome);
    scene.fog = this.fog;
    scene.add(this.skyLight, this.key, this.fill);
  }

  sync(world: NightWorld | null, t: number): void {
    const progress = world ? 1 - world.res.night.dawn / DAWN_SECONDS : 0.025;
    const dusk = 1 - THREE.MathUtils.smoothstep(progress, 0, 0.32);
    const dawn = THREE.MathUtils.smoothstep(progress, 0.75, 1);
    const light = dusk + dawn;
    const rain = world?.res.conditions.rain ? 1 : 0;
    this.time.value = t;
    this.light.value = light;
    this.rain.value = rain;
    this.sun.set(dawn - dusk, 0.06, -0.68).normalize();
    this.moon.set(0.45 - 1.2 * progress, 0.29 + 0.62 * Math.sin(progress * Math.PI), 0.95).normalize();
    const warm = dawn > 0 ? this.dawn : this.dusk;
    this.horizon.setHex(0x585587).lerp(warm, light * 0.71).lerp(this.overcast, rain * 0.8);
    this.zenith.setHex(0x0b1232).lerp(this.overcast, dawn * 0.42).lerp(this.overcast, rain * 0.12);
    this.fog.color.setHex(0x302f5c).lerp(this.horizon, 0.24 + light * 0.12);
    this.fog.near = 9 - rain * 4;
    this.fog.far = 38 - rain * 11;
    this.key.position.set(-1 + dawn * 2, 1.12, -0.85);
    this.key.color.setHex(0xa4baff).lerp(warm, light * 0.78).lerp(this.overcast, rain * 0.73);
    this.key.intensity = 1.45 + 0.7 * light - 0.42 * rain;
    this.skyLight.color.setHex(0xb9c3ff).lerp(this.horizon, light * 0.17);
    this.skyLight.intensity = 1.23 + 0.22 * light + 0.2 * rain;
    this.fill.intensity = 0.54 + light * 0.15;
  }
}
