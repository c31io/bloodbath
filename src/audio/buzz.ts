import { SWAT_DELAY, type HostKind, type HostStage } from "../domain/suspicion.js";
import { hostOfKind, hostStateOf, playerState, posOf, type NightWorld, type PlayerRef } from "../game/night.js";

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
  private id = 0;
  private stage: HostStage = "asleep";
  private cycle = 0;
  private rustle = 0;

  constructor(ctx: AudioContext, output: AudioNode, noise: AudioBuffer, beat: AudioBuffer, private readonly kind: HostKind) {
    const stereo = ctx.createStereoPanner();
    stereo.connect(output);
    this.pan = stereo.pan;
    this.air = filteredNoise(ctx, noise, stereo, 650, 1.2);
    this.fabric = filteredNoise(ctx, noise, stereo, 1800, 0.8);
    const heart = silentGain(ctx, stereo);
    this.pulse = heart.gain;
    this.rate = loop(ctx, beat, heart).playbackRate;
  }

  bind(world: NightWorld): void {
    this.id = hostOfKind(world, this.kind);
    this.stage = hostStateOf(world, this.id).stage;
    this.cycle = this.kind === "cat" ? 0.65 : 0.12;
    this.rustle = 0;
  }

  quiet(now: number): void {
    glide(this.air.volume, 0, now, 0.012);
    glide(this.pulse, 0, now, 0.012);
    glide(this.fabric.volume, 0, now, 0.012);
  }

  sync(world: NightWorld, player: PlayerRef, now: number, dt: number): void {
    const pos = posOf(world, this.id);
    const state = hostStateOf(world, this.id);
    const dx = pos.x - player.pos.x;
    const dz = pos.z - player.pos.z;
    const distance = Math.hypot(dx, pos.y - player.pos.y, dz);
    const yaw = player.mosquito.yaw;
    const right = dx * Math.cos(yaw) - dz * Math.sin(yaw);
    glide(this.pan, right / Math.max(0.55, distance), now);

    const cat = this.kind === "cat";
    const stress = state.suspicion / 100;
    const proximity = 1 / (1 + 0.32 * distance * distance);
    this.cycle = (this.cycle + dt * (cat ? 0.48 : 0.3) * (1 + stress * 0.6)) % 1;
    const airflow = Math.sin(this.cycle * 2 * Math.PI);
    glide(this.air.frequency, (cat ? 920 : 580) + airflow * 230, now);
    glide(this.air.volume, proximity * (0.012 + airflow ** 2 * (airflow > 0 ? 0.14 : 0.085)), now);

    const near = Math.max(0, Math.min(1, (2.2 - distance) / 1.5));
    glide(this.rate, (cat ? 1.23 : 0.94) + stress * 0.72, now, 0.1);
    glide(this.pulse, near * (0.10 + stress * 0.12), now);

    // Only rustle on the way up the Suspicion ladder. During the Swat,
    // sweep the fabric sound up to contact in Mosquito Time.
    this.rustle *= Math.exp(-dt * 12);
    if (this.stage === "asleep" && state.stage === "stirring") this.rustle = 0.42;
    if (state.stage === "awake" && (this.stage === "asleep" || this.stage === "stirring")) this.rustle = 0.7;
    this.stage = state.stage;
    const sweep = state.swatIn === null ? 0 : 1 - state.swatIn / SWAT_DELAY;
    const movement = state.swatIn === null ? this.rustle : 0.6 + sweep;
    glide(this.fabric.frequency, 900 + this.rustle * 1300 + sweep * 2600, now);
    glide(this.fabric.volume, proximity * movement * 0.23, now, 0.018);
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
}

function nightLoops(ctx: AudioContext, master: GainNode, noise: AudioBuffer): NightLoops {
  const bus = silentGain(ctx, master);
  const wings = silentGain(ctx, bus);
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

  const beat = heartbeat(ctx);
  return {
    volume: bus.gain,
    wingA: wing(),
    wingB: wing(),
    cutoff: filter.frequency,
    wings: wings.gain,
    feeding: filteredNoise(ctx, noise, bus, 2100, 1.5).volume,
    hosts: [new HostVoice(ctx, bus, noise, beat, "human"), new HostVoice(ctx, bus, noise, beat, "cat")],
  };
}

/** Synthesized wing beats and Night sounds. No assets, one AudioContext. */
export class BuzzAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private loops: NightLoops | null = null;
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
    this.loops = nightLoops(ctx, this.master, this.noise);
  }

  /** Null fades only the Night loops; one-shot sounds go straight to master. */
  sync(world: NightWorld | null): void {
    const loops = this.loops;
    if (!this.ctx || !loops) return;
    const now = this.ctx.currentTime;
    const player = world && playerState(world);
    if (!world || !player) {
      if (!this.world) return;
      this.world = null;
      glide(loops.volume, 0, now, 0.012);
      // Don't carry a Swat or feeding hiss into the fade-in of the next Night.
      glide(loops.feeding, 0, now, 0.012);
      glide(loops.wings, 0, now, 0.012);
      for (const host of loops.hosts) host.quiet(now);
      return;
    }

    const { night, input } = world.res;
    const { mosquito, vel } = player;
    const speed = Math.hypot(vel.x, vel.y, vel.z);
    if (world !== this.world) {
      this.world = world;
      this.lastDawn = night.dawn;
      this.speed = speed;
      for (const host of loops.hosts) host.bind(world);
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
    const hz = perched ? 310 : 410 + airspeed * 82 + drive * 115 + acceleration * 70;
    glide(loops.wingA, hz, now, 0.055);
    glide(loops.wingB, hz * (1.012 + drive * 0.008), now, 0.055);
    glide(loops.cutoff, perched ? 450 : 800 + drive * 1100 + acceleration * 600, now);
    glide(loops.wings, perched ? 0.001 : 0.017 + drive * 0.035 + airspeed * 0.004 + acceleration * 0.012, now);
    glide(loops.feeding, mosquito.feeding ? 0.05 : 0, now);
    for (const host of loops.hosts) host.sync(world, player, now, dt * night.worldScale);
  }

  private blip(freq: number, dur: number, type: OscillatorType, vol: number): void {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + dur);
  }

  sip(): void {
    this.blip(880, 0.12, "sine", 0.08);
  }

  chime(): void {
    this.blip(660, 0.4, "sine", 0.1);
    setTimeout(() => this.blip(990, 0.5, "sine", 0.09), 130);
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
    g.connect(this.master);
    src.start(t);
    src.stop(t + 0.35);
  }

  resume(): void {
    void this.ctx?.resume();
  }
}
