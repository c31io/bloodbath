import { hasMutation } from "../domain/dynasty.js";
import { SWAT_DELAY, type HostKind, type HostStage } from "../domain/suspicion.js";
import { indoors } from "../domain/territory.js";
import type { Life } from "../game/life.js";
import { hostOfKind, hostStateOf, playerState, posOf, type NightWorld, type PlayerRef } from "../game/night.js";
import type { Swarm } from "../game/swarm.js";

// Keep just the current transition, even when frames arrive faster than audio renders.
function glide(param: AudioParam, value: number, now: number, seconds = 0.035): void {
  const current = param.value;
  param.cancelScheduledValues(0);
  param.setValueAtTime(current, now);
  param.setTargetAtTime(value, now, seconds);
}

function silentGain(ctx: AudioContext, output: AudioNode): GainNode {
  const gain = ctx.createGain();
  gain.gain.value = 0;
  gain.connect(output);
  return gain;
}

function loop(ctx: AudioContext, buffer: AudioBuffer, output: AudioNode): AudioBufferSourceNode {
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  source.connect(output);
  source.start(0, Math.random() * buffer.duration);
  return source;
}

function filteredNoise(ctx: AudioContext, buffer: AudioBuffer, output: AudioNode, hz: number, q: number) {
  const gain = silentGain(ctx, output);
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = hz;
  filter.Q.value = q;
  filter.connect(gain);
  loop(ctx, buffer, filter);
  return { volume: gain.gain, frequency: filter.frequency };
}

// One lub-dub per second at playbackRate 1. The audio clock carries both
// transients so a slow frame can't swallow the second beat.
function heartbeat(ctx: AudioContext): AudioBuffer {
  const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (const start of [0, 0.22]) {
    const hz = start === 0 ? 74 : 89;
    const volume = start === 0 ? 1 : 0.6;
    const offset = Math.round(start * ctx.sampleRate);
    for (let i = 0; i < ctx.sampleRate * 0.2; i++) {
      const t = i / ctx.sampleRate;
      const phase = 2 * Math.PI * hz * t;
      const envelope = (1 - Math.exp(-t * 350)) * Math.exp(-t * 35);
      data[offset + i] = volume * envelope * (Math.sin(phase) + 0.24 * Math.sin(phase * 2));
    }
  }
  return buffer;
}

class HostVoice {
  private readonly pan: AudioParam;
  private readonly air;
  private readonly fabric;
  private readonly pulse: AudioParam;
  private readonly rate: AudioParam;
  private id = -1;
  private visit?: Swarm["visits"][number];
  private stage: HostStage = "asleep";
  private cycle = 0;
  private rustle = 0;

  constructor(ctx: AudioContext, output: AudioNode, noise: AudioBuffer, beat: AudioBuffer,
    private readonly resident?: Extract<HostKind, "human" | "cat">) {
    const stereo = ctx.createStereoPanner();
    stereo.connect(output);
    this.pan = stereo.pan;
    this.air = filteredNoise(ctx, noise, stereo, 650, 1.2);
    this.fabric = filteredNoise(ctx, noise, stereo, 1800, 0.8);
    const heart = silentGain(ctx, stereo);
    this.pulse = heart.gain;
    this.rate = loop(ctx, beat, heart).playbackRate;
  }

  bind(world: NightWorld, id = this.resident ? hostOfKind(world, this.resident) : -1): void {
    this.id = id;
    this.visit = world.res.swarm.visits.find(v => v.id === id);
    if (id !== -1) this.stage = hostStateOf(world, id).stage;
    this.cycle = this.resident === "cat" ? 0.65 : 0.12;
    this.rustle = 0;
  }

  quiet(now: number): void {
    glide(this.air.volume, 0, now, 0.012);
    glide(this.pulse, 0, now, 0.012);
    glide(this.fabric.volume, 0, now, 0.012);
  }

  sync(world: NightWorld, player: PlayerRef, now: number, dt: number): void {
    // One shared voice follows the nearest neighbour, never switching away
    // from a meal just because two guests pass one another.
    let pet = this.resident === "cat";
    if (!this.resident) {
      let distance2 = Infinity;
      let nearest = -1;
      for (const r of world.res.roamers) {
        const d = (r.pos.x - player.pos.x) ** 2 + (r.pos.y - player.pos.y) ** 2 + (r.pos.z - player.pos.z) ** 2;
        const landed = player.mosquito.landedOn === r.id;
        if (landed || d < distance2) {
          distance2 = d;
          nearest = r.id;
          pet = r.host.kind === "dog";
          if (landed) break;
        }
      }
      if (nearest !== this.id) this.bind(world, nearest);
    }
    const pos = posOf(world, this.id);
    const state = hostStateOf(world, this.id);
    const dx = pos.x - player.pos.x;
    const dz = pos.z - player.pos.z;
    const distance = Math.hypot(dx, pos.y - player.pos.y, dz);
    const yaw = player.mosquito.yaw;
    const right = dx * Math.cos(yaw) - dz * Math.sin(yaw);
    glide(this.pan, right / Math.max(0.55, distance), now);

    const stress = state.suspicion / 100;
    const proximity = 1 / (1 + 0.32 * distance * distance);
    this.cycle = (this.cycle + dt * (pet ? 0.48 : 0.3) * (1 + stress * 0.6)) % 1;
    const airflow = Math.sin(this.cycle * 2 * Math.PI);
    glide(this.air.frequency, (pet ? 920 : 580) + airflow * 230, now);
    glide(this.air.volume, proximity * (0.012 + airflow ** 2 * (airflow > 0 ? 0.14 : 0.085)), now);

    const near = Math.max(0, Math.min(1, (2.2 - distance) / 1.5));
    glide(this.rate, (pet ? 1.23 : 0.94) + stress * 0.72, now, 0.1);
    glide(this.pulse, near * (0.10 + stress * 0.12), now);

    // Only rustle on the way up the Suspicion ladder. During the Swat,
    // sweep the fabric sound up to contact in Mosquito Time.
    this.rustle *= Math.exp(-dt * 12);
    if (this.stage === "asleep" && state.stage === "stirring") this.rustle = 0.42;
    if (state.stage === "awake" && (this.stage === "asleep" || this.stage === "stirring")) this.rustle = 0.7;
    this.stage = state.stage;
    const incoming = state.swatIn ?? this.visit?.alert.swatIn ?? null;
    const sweep = incoming === null ? 0 : 1 - incoming / SWAT_DELAY;
    const movement = state.swatIn === null ? this.rustle + sweep * 0.5 : 0.6 + sweep;
    glide(this.fabric.frequency, 900 + this.rustle * 1300 + sweep * 2600, now);
    glide(this.fabric.volume, proximity * movement * 0.23, now, 0.018);
  }
}

/** A fixed-size chorus, panned to the acoustic centre of the airborne swarm. */
class SwarmVoice {
  private readonly volume: AudioParam;
  private readonly pan: AudioParam;
  private readonly low: AudioParam;
  private readonly high: AudioParam;

  constructor(ctx: AudioContext, output: AudioNode) {
    const stereo = ctx.createStereoPanner();
    stereo.connect(output);
    this.pan = stereo.pan;
    const gain = silentGain(ctx, stereo);
    this.volume = gain.gain;
    const wing = () => {
      const osc = ctx.createOscillator();
      osc.type = "triangle";
      osc.connect(gain);
      osc.start();
      return osc.frequency;
    };
    this.low = wing();
    this.high = wing();
  }

  quiet(now: number): void {
    glide(this.volume, 0, now, 0.012);
  }

  sync(world: NightWorld, player: PlayerRef, now: number): void {
    const { swarm } = world.res;
    if (!swarm.members.length) return;
    const cos = Math.cos(player.mosquito.yaw), sin = Math.sin(player.mosquito.yaw);
    let weight = 0, pan = 0;
    for (const member of swarm.members) {
      if (member.state !== "flying" && member.state !== "courting") continue;
      const dx = member.pos.x - player.pos.x;
      const dy = member.pos.y - player.pos.y;
      const dz = member.pos.z - player.pos.z;
      const distance2 = dx * dx + dy * dy + dz * dz;
      const level = (hasMutation(member.card, "wings") ? 1.25 : 1) / (1 + distance2 * 0.75);
      weight += level;
      pan += level * (dx * cos - dz * sin) / Math.sqrt(0.16 + distance2);
    }
    const density = weight / (3 + weight);
    glide(this.volume, density * 0.043, now, 0.065);
    if (!weight) return;
    glide(this.pan, pan / weight, now, 0.09);
    glide(this.low, 354 + 42 * density + 5 * Math.sin(now * 5), now, 0.08);
    glide(this.high, 361 + 63 * density + 7 * Math.sin(now * 3.7), now, 0.08);
  }
}

/** Stereo field cues are relative to the listener's yaw, not world axes.
 * Wind arrives from upwind; a vibration points straight to its source. */
class GardenVoice {
  private readonly wind;
  private readonly windPan: AudioParam;
  private readonly rain: AudioParam;
  private readonly tremor;
  private readonly dangerPan: AudioParam;
  private readonly call: AudioParam;
  private readonly callPan: AudioParam;
  private readonly pitch: AudioParam;
  private female?: number;
  private chirpAt = 0;

  constructor(ctx: AudioContext, output: AudioNode, noise: AudioBuffer) {
    const air = ctx.createStereoPanner();
    air.connect(output);
    this.windPan = air.pan;
    this.wind = filteredNoise(ctx, noise, air, 340, 0.8);
    this.rain = filteredNoise(ctx, noise, output, 3300, 0.6).volume;

    const danger = ctx.createStereoPanner();
    danger.connect(output);
    this.dangerPan = danger.pan;
    this.tremor = filteredNoise(ctx, noise, danger, 120, 1.5);

    const mate = ctx.createStereoPanner();
    mate.connect(output);
    this.callPan = mate.pan;
    const voice = silentGain(ctx, mate);
    this.call = voice.gain;
    const tone = ctx.createOscillator();
    tone.type = "triangle";
    tone.connect(voice);
    tone.start();
    this.pitch = tone.frequency;
  }

  bind(world: NightWorld, now: number): void {
    this.female = world.query("femalePath")[0];
    this.chirpAt = now + 0.8;
  }

  quiet(now: number): void {
    glide(this.call, 0, now, 0.012);
    glide(this.rain, 0, now, 0.012);
    glide(this.wind.volume, 0, now, 0.012);
    glide(this.tremor.volume, 0, now, 0.012);
  }

  sync(world: NightWorld, player: PlayerRef, now: number, cues: Cues): number {
    const { outdoors, night } = world.res;
    const { wind, rain, vibration, source } = outdoors;
    const { pos, mosquito } = player;
    const outside = !indoors(pos);
    const cos = Math.cos(mosquito.yaw), sin = Math.sin(mosquito.yaw);
    const gust = Math.hypot(wind.x, wind.z);
    glide(this.windPan, (wind.z * sin - wind.x * cos) / (0.6 + gust), now, 0.13);
    glide(this.wind.frequency, 240 + 380 * gust + 34 * Math.sin(now * 2), now, 0.12);
    glide(this.wind.volume, outside ? 0.065 + 0.095 * gust : 0, now, 0.16);
    glide(this.rain, rain * (0.078 + 0.01 * Math.sin(5 * now)), now, 0.12);
    if (outside && !rain && now >= this.chirpAt) {
      const hz = 3150 + 230 * Math.sin(now);
      for (let i = 0; i < 3; i++) cues.note(hz, hz * 1.07, 0.076, 0.009, i * 0.073);
      this.chirpAt = now + 2.1 + Math.sin(now * 1.33);
    }

    if (vibration > 0) {
      const x = source.x - pos.x, z = source.z - pos.z;
      glide(this.dangerPan, (x * cos - z * sin) / Math.max(0.3, Math.hypot(x, z)), now);
      glide(this.tremor.frequency, 110 + 165 * vibration, now);
    }
    const beat = 0.65 + 0.35 * Math.sin(31 * now);
    glide(this.tremor.volume, vibration * beat * 0.78, now, 0.016);

    if (this.female === undefined) return 0;
    const mate = posOf(world, this.female);
    const dx = mate.x - pos.x, dy = mate.y - pos.y, dz = mate.z - pos.z;
    const distance2 = dx * dx + dy * dy + dz * dz;
    const court = night.courtship;
    const resonance = court.resonance / 100;
    const pitch = 388 + 16 * resonance + 4 * Math.sin(now * 5);
    glide(this.callPan, (dx * cos - dz * sin) / Math.sqrt(0.04 + distance2), now);
    glide(this.pitch, pitch, now);
    glide(this.call, (outside ? 1 : 0.24) * (0.052 + resonance * 0.025) / (1 + 0.09 * distance2), now);
    // Match the male's second harmonic to her third as resonance builds.
    return court.within ? pitch * 1.5 + (1 - resonance) * 8 : 0;
  }
}

interface NightLoops {
  volume: AudioParam;
  wingA: AudioParam;
  wingB: AudioParam;
  cutoff: AudioParam;
  wings: AudioParam;
  feeding: AudioParam;
  hosts: HostVoice[];
  swarm: SwarmVoice;
  garden: GardenVoice;
}

function nightLoops(ctx: AudioContext, master: GainNode, noise: AudioBuffer, beat: AudioBuffer): NightLoops {
  const bus = silentGain(ctx, master);
  // Emergence opens just this pair of oscillators, not the adult bus.
  const wings = silentGain(ctx, master);
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 900;
  filter.connect(wings);
  const wing = () => {
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.value = 420;
    osc.connect(filter);
    osc.start();
    return osc.frequency;
  };

  const ambient = ctx.createBiquadFilter();
  ambient.type = "lowpass";
  ambient.frequency.value = 240;
  const tone = silentGain(ctx, bus);
  tone.gain.value = 0.03;
  ambient.connect(tone);
  loop(ctx, noise, ambient);

  return {
    volume: bus.gain,
    wingA: wing(),
    wingB: wing(),
    cutoff: filter.frequency,
    wings: wings.gain,
    feeding: filteredNoise(ctx, noise, bus, 2100, 1.5).volume,
    swarm: new SwarmVoice(ctx, bus),
    garden: new GardenVoice(ctx, bus, noise),
    hosts: [
      new HostVoice(ctx, bus, noise, beat, "human"),
      new HostVoice(ctx, bus, noise, beat, "cat"),
      new HostVoice(ctx, bus, noise, beat),
    ],
  };
}

// A short-lived bus owns all the transients of one uninterrupted session.
// Fading and retiring it also silences notes scheduled after a pause.
class Cues {
  readonly bus: GainNode;

  constructor(private readonly ctx: AudioContext, output: AudioNode) {
    this.bus = ctx.createGain();
    this.bus.connect(output);
  }

  note(from: number, to: number, duration: number, volume: number, delay = 0): void {
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + duration);
    const g = silentGain(this.ctx, this.bus);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(volume, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(g);
    osc.start(t);
    osc.stop(t + duration);
  }
}

class WaterVoice {
  readonly swimmer: StereoPannerNode;
  private readonly volume: AudioParam;
  private readonly bed;
  private readonly wake;
  private readonly shadow;
  private readonly shadowPan: AudioParam;
  private readonly pulse: AudioParam;
  private readonly rate: AudioParam;

  life: Life | null = null;
  private phase: Life["phase"] = "egg";
  private eaten = 0;
  private instar = 0;
  private hurt = 0;
  private warning = Infinity;
  private submerged = false;
  private bubbleAt = 0;
  private splashAt = -Infinity;

  constructor(ctx: AudioContext, master: GainNode, noise: AudioBuffer, beat: AudioBuffer) {
    const bus = silentGain(ctx, master);
    this.volume = bus.gain;
    this.bed = filteredNoise(ctx, noise, bus, 140, 1.6);
    this.swimmer = ctx.createStereoPanner();
    this.swimmer.connect(bus);
    this.wake = filteredNoise(ctx, noise, this.swimmer, 450, 1.1);
    const heart = silentGain(ctx, this.swimmer);
    this.pulse = heart.gain;
    this.rate = loop(ctx, beat, heart).playbackRate;
    const predator = ctx.createStereoPanner();
    predator.connect(bus);
    this.shadowPan = predator.pan;
    this.shadow = filteredNoise(ctx, noise, predator, 160, 3);
  }

  quiet(now: number): void {
    this.life = null;
    glide(this.volume, 0, now, 0.012);
    glide(this.shadow.volume, 0, now, 0.012);
    glide(this.wake.volume, 0, now, 0.012);
    glide(this.pulse, 0, now, 0.012);
  }

  sync(life: Life, cues: Cues, wings: NightLoops, now: number): void {
    const { phase, age, progress, predator } = life;
    const egg = phase === "egg";
    const pupa = phase === "pupa";
    const emerging = phase === "emergence";
    const swimming = phase === "larva" || pupa;
    const submerged = life.y > 0.6;
    const speed = swimming ? Math.min(1, Math.hypot(life.vx, life.vy) / 4) : 0;

    if (life !== this.life) {
      // Bind silently, including on resume in the middle of a molt or injury.
      this.life = life;
      this.bubbleAt = age + 0.4;
      this.splashAt = -Infinity;
      glide(this.volume, 1, now, 0.045);
    } else if (phase !== this.phase) {
      this.splashAt = age;
      this.bubbleAt = age + 0.45;
      if (phase === "larva") {
        cues.note(3200, 620, 0.045, 0.14);
        cues.note(250, 570, 0.23, 0.11, 0.025);
      } else if (pupa) {
        cues.note(460, 130, 0.45, 0.12);
        cues.note(230, 345, 0.36, 0.08, 0.16);
      } else if (emerging) {
        cues.note(110, 430, 0.38, 0.16);
        cues.note(680, 1100, 0.22, 0.055, 0.095);
        cues.note(910, 1450, 0.18, 0.045, 0.23);
      }
    } else if (swimming) {
      if (life.eaten > this.eaten) cues.note(530, 1040, 0.15, 0.09);
      if (life.instar > this.instar) {
        this.splashAt = age;
        cues.note(360, 540, 0.32, 0.09, 0.06);
        cues.note(540, 810, 0.38, 0.08, 0.18);
      }
      if (life.hurt > this.hurt || (this.warning < Infinity && life.warning > this.warning)) {
        this.splashAt = age;
        cues.note(185, 48, 0.42, 0.22);
      }
      if (!submerged && this.submerged) {
        cues.note(410, 960, 0.24, 0.085);
        this.splashAt = age;
      } else if (submerged && age >= this.bubbleAt) {
        const hz = (pupa ? 270 : 410) + Math.random() * 260;
        cues.note(hz, hz * 1.65, 0.12, 0.025 + speed * 0.025);
        this.bubbleAt = age + (0.75 + Math.random()) / (1 + speed * 3);
      }
    }
    this.phase = phase;
    this.instar = life.instar;
    this.eaten = life.eaten;
    this.warning = life.warning;
    this.hurt = life.hurt;
    this.submerged = submerged;

    // Depth closes off the high frequencies. A disturbance swells overhead
    // even if the swimmer has already dived out of reach.
    const surface = 1 / (1 + life.y);
    const danger = swimming ? 1 / (1 + life.warning) : 0;
    const breath = swimming ? Math.max(0, 1 - life.air * 3) : 0;
    const flow = swimming ? Math.min(1, Math.abs(life.current)) : 0;
    const splash = Math.exp((this.splashAt - age) * (emerging ? 3 : 7));
    const surge = 0.75 + 0.25 * Math.sin(age * (pupa ? 12 : 22));
    glide(this.swimmer.pan, (life.x - 8) / 10, now);
    glide(this.bed.frequency, egg ? 90 + progress * 90 : 140 + surface * 180 + danger * 500, now);
    glide(this.bed.volume, emerging ? 0.08 * (1 - progress) : 0.13 + flow * 0.08 + danger * 0.28, now);
    glide(this.wake.frequency, 240 + surface * 600 + speed * 420 + splash * 1450, now);
    glide(this.wake.volume, speed * surge * 0.1 + splash * 0.23, now, 0.012);
    glide(this.rate, egg ? 0.55 + progress * 0.4 : 0.95 + breath * 1.4 + danger, now);
    glide(this.pulse, egg ? 0.11 : (pupa ? 0.04 : 0) + breath * 0.2 + danger * 0.09, now);

    if (predator && swimming) {
      const distance = Math.hypot(predator.x - life.x, predator.y - life.y);
      const near = 1 / (1 + distance * distance * 0.3);
      glide(this.shadowPan, (predator.x - 8) / 8, now);
      glide(this.shadow.frequency, 120 + near * 300 + Math.sin(age * 9) * 45, now);
      glide(this.shadow.volume, near * (0.39 + 0.15 * Math.sin(age * 13)), now);
    } else {
      glide(this.shadow.volume, 0, now);
    }

    if (emerging && progress > 0.55) {
      // Uneven test beats settle into the exact idle pitch of free flight.
      const lift = (progress - 0.55) / 0.45;
      const flutter = (1 - lift) * Math.sin(age * 16);
      const hz = 210 + 200 * lift + flutter * 65;
      glide(wings.wingA, hz, now);
      glide(wings.wingB, hz * 1.012, now);
      glide(wings.cutoff, 340 + lift * 460, now);
      glide(wings.wings, 0.017 * lift * (1 + flutter), now);
    }
  }
}

/** Synthesized sounds for the whole life cycle. No assets, one AudioContext. */
export class BuzzAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private loops: NightLoops | null = null;
  private water: WaterVoice | null = null;
  private cues: Cues | null = null;
  private world: NightWorld | null = null;
  private lastDawn = 0;
  private speed = 0;

  /** Call from a user gesture. */
  init(): void {
    if (this.ctx) return;
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(ctx.destination);

    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const beat = heartbeat(ctx);
    this.loops = nightLoops(ctx, this.master, this.noise, beat);
    this.water = new WaterVoice(ctx, this.master, this.noise, beat);
  }

  /** Null fades the whole session. Explicit results can still sound afterward. */
  sync(world: NightWorld | null): void {
    const { loops, water, ctx } = this;
    if (!ctx || !loops || !water) return;
    const now = ctx.currentTime;
    const life = world?.res.life ?? null;
    const player = world && !life ? playerState(world) : null;
    if (!life && !player) world = null;
    const changed = world !== this.world || life !== water.life;
    if (changed) {
      if (this.cues) {
        glide(this.cues.bus.gain, 0, now, 0.012);
        this.cues = null;
      }
      if (water.life) water.quiet(now);
      else if (this.world) {
        glide(loops.volume, 0, now, 0.012);
        glide(loops.feeding, 0, now, 0.012);
        loops.swarm.quiet(now);
        loops.garden.quiet(now);
        for (const host of loops.hosts) host.quiet(now);
      }
      if (!player) glide(loops.wings, 0, now, 0.012);
      this.world = world;
    }
    if (life) {
      this.cues ??= new Cues(ctx, water.swimmer);
      water.sync(life, this.cues, loops, now);
      return;
    }
    if (!world || !player) return;

    const { night, input } = world.res;
    const { mosquito, vel } = player;
    const speed = Math.hypot(vel.x, vel.y, vel.z);
    if (changed) {
      this.lastDawn = night.dawn;
      this.speed = speed;
      for (const host of loops.hosts) host.bind(world);
      loops.garden.bind(world, now);
      glide(loops.volume, 1, now, 0.06);
    }
    const dt = this.lastDawn - night.dawn;
    const acceleration = dt > 0 ? Math.max(0, Math.min(1, (speed - this.speed) / (dt * 6))) : 0;
    this.lastDawn = night.dawn;
    this.speed = speed;

    const perched = mosquito.landedOn !== null;
    const thrust = !input.brake && (input.forward || input.left || input.right || input.up || input.down);
    const drive = thrust ? (input.boost ? 1 : 0.5) : 0;
    const airspeed = Math.min(speed, 4);
    this.cues ??= new Cues(ctx, this.master!);
    const duet = loops.garden.sync(world, player, now, this.cues);
    const hz = perched ? 310 : duet || 410 + airspeed * 82 + drive * 115 + acceleration * 70;
    glide(loops.wingA, hz, now, 0.055);
    glide(loops.wingB, hz * (1.012 + drive * 0.008), now, 0.055);
    glide(loops.cutoff, perched ? 450 : 800 + drive * 1100 + acceleration * 600, now);
    const volume = 0.017 + drive * 0.035 + airspeed * 0.004 + acceleration * 0.012;
    glide(loops.wings, perched ? 0.001 : volume * (hasMutation(world.res.character, "wings") ? 1.25 : 1), now);
    glide(loops.feeding, mosquito.feeding ? 0.05 : 0, now);
    loops.swarm.sync(world, player, now);
    for (const host of loops.hosts) host.sync(world, player, now, dt * night.worldScale);
  }

  sip(): void {
    if (!this.ctx || !this.master || !this.world || this.water?.life) return;
    this.cues ??= new Cues(this.ctx, this.master);
    this.cues.note(880, 880, 0.12, 0.08);
  }

  chime(): void {
    if (!this.ctx || !this.master) return;
    this.cues ??= new Cues(this.ctx, this.master);
    this.cues.note(660, 660, 0.4, 0.1);
    this.cues.note(990, 990, 0.5, 0.09, 0.13);
  }

  swat(): void {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(900, t);
    filter.frequency.exponentialRampToValueAtTime(90, t + 0.25);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.35, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    src.connect(filter);
    filter.connect(g);
    this.cues ??= new Cues(this.ctx, this.master);
    g.connect(this.cues.bus);
    src.start(t);
    src.stop(t + 0.35);
  }

  resume(): void {
    void this.ctx?.resume();
  }
}
