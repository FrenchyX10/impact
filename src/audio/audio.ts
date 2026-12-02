import type { Vec3 } from '../core/math';

export type SoundId =
  | 'blaster'
  | 'scatter'
  | 'rail'
  | 'blade'
  | 'pulse'
  | 'throw'
  | 'impact'
  | 'spark'
  | 'explosion'
  | 'glass'
  | 'servo'
  | 'ui'
  | 'alarm'
  | 'door'
  | 'wind'
  | 'equip';

type Ambient = 'warehouse' | 'city' | 'lab' | 'desert' | 'roof' | 'grounds' | 'menu';

export class AudioBus {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfx: GainNode | null = null;
  private amb: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private ambientNodes: AudioNode[] = [];
  private lastAt = new Map<string, number>();
  volume = 0.8;
  sfxVolume = 0.9;
  ambientVolume = 0.55;
  private current: Ambient | null = null;

  unlock(): void {
    const ctx = this.ensure();
    if (ctx.state === 'suspended') void ctx.resume();
  }

  setVolumes(master: number, sfx: number, ambient: number): void {
    this.volume = master;
    this.sfxVolume = sfx;
    this.ambientVolume = ambient;
    if (this.master) this.master.gain.value = master;
    if (this.sfx) this.sfx.gain.value = sfx;
    if (this.amb) this.amb.gain.value = ambient;
  }

  follow(position: Vec3, forward: Vec3, up: Vec3): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const listener = ctx.listener;
    if (listener.positionX) {
      listener.positionX.value = position.x;
      listener.positionY.value = position.y;
      listener.positionZ.value = position.z;
      listener.forwardX.value = forward.x;
      listener.forwardY.value = forward.y;
      listener.forwardZ.value = forward.z;
      listener.upX.value = up.x;
      listener.upY.value = up.y;
      listener.upZ.value = up.z;
    }
  }

  play(id: SoundId, position?: Vec3, gain = 1): void {
    const ctx = this.ensure();
    if (ctx.state === 'suspended') return;
    const now = ctx.currentTime;
    const key = position ? `${id}:${Math.round(position.x)}:${Math.round(position.z)}` : id;
    const last = this.lastAt.get(key) ?? 0;
    if (now - last < 0.03 && id === 'impact') return;
    this.lastAt.set(key, now);
    const amp = ctx.createGain();
    amp.gain.value = gain;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 4200;
    const dest = position ? this.panner(position) : this.sfx!;
    amp.connect(filter);
    filter.connect(dest);

    if (id === 'impact' || id === 'scatter' || id === 'explosion' || id === 'glass' || id === 'spark' || id === 'wind') {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer();
      src.connect(amp);
      const dur = id === 'explosion' ? 0.55 : id === 'glass' ? 0.28 : 0.16;
      filter.frequency.setValueAtTime(id === 'explosion' ? 400 : 2400, now);
      filter.frequency.exponentialRampToValueAtTime(180, now + dur);
      amp.gain.setValueAtTime(id === 'explosion' ? 0.7 : 0.28, now);
      amp.gain.exponentialRampToValueAtTime(0.001, now + dur);
      src.start(now);
      src.stop(now + dur + 0.02);
    }

    if (id !== 'impact' && id !== 'wind') {
      const osc = ctx.createOscillator();
      const tone = ctx.createGain();
      tone.connect(filter);
      osc.connect(tone);
      osc.type = id === 'blade' || id === 'rail' ? 'sawtooth' : id === 'pulse' || id === 'explosion' ? 'sine' : 'triangle';
      const start = id === 'blaster' ? 920 : id === 'scatter' ? 180 : id === 'rail' ? 240 : id === 'blade' ? 1400 : id === 'pulse' ? 90 : id === 'explosion' ? 120 : id === 'ui' ? 880 : id === 'equip' ? 520 : id === 'alarm' ? 740 : id === 'servo' ? 220 : id === 'door' ? 160 : id === 'glass' ? 1800 : 300;
      osc.frequency.setValueAtTime(start, now);
      if (id === 'blaster' || id === 'rail' || id === 'scatter') osc.frequency.exponentialRampToValueAtTime(Math.max(40, start * 0.15), now + 0.12);
      if (id === 'pulse' || id === 'explosion') osc.frequency.exponentialRampToValueAtTime(40, now + 0.35);
      if (id === 'blade') osc.frequency.linearRampToValueAtTime(400, now + 0.18);
      const peak = id === 'ui' ? 0.08 : id === 'servo' ? 0.05 : 0.18 * gain;
      tone.gain.setValueAtTime(peak, now);
      tone.gain.exponentialRampToValueAtTime(0.001, now + (id === 'explosion' ? 0.5 : 0.18));
      osc.start(now);
      osc.stop(now + 0.55);
    }
  }

  setAmbient(kind: Ambient): void {
    if (this.current === kind && this.ambientNodes.length) return;
    this.current = kind;
    const ctx = this.ensure();
    for (const node of this.ambientNodes) {
      try {
        node.disconnect();
      } catch {
        /* already stopped */
      }
    }
    this.ambientNodes = [];
    if (ctx.state === 'suspended') return;
    const profile = {
      menu: [55, 0.03],
      warehouse: [70, 0.045],
      city: [48, 0.05],
      lab: [90, 0.04],
      desert: [40, 0.035],
      roof: [62, 0.04],
      grounds: [52, 0.03],
    }[kind];
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = profile[0];
    const gain = ctx.createGain();
    gain.gain.value = profile[1];
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer();
    src.loop = true;
    const noiseGain = ctx.createGain();
    noiseGain.gain.value = kind === 'desert' || kind === 'roof' || kind === 'city' ? 0.03 : 0.015;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = kind === 'lab' ? 500 : 800;
    osc.connect(gain);
    gain.connect(this.amb!);
    src.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(this.amb!);
    osc.start();
    src.start();
    this.ambientNodes.push(osc, src, gain, noiseGain, filter);
  }

  private panner(position: Vec3): PannerNode {
    const ctx = this.ctx!;
    const panner = ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 2;
    panner.maxDistance = 80;
    panner.rolloffFactor = 1.2;
    panner.positionX.value = position.x;
    panner.positionY.value = position.y;
    panner.positionZ.value = position.z;
    panner.connect(this.sfx!);
    return panner;
  }

  private ensure(): AudioContext {
    if (this.ctx) return this.ctx;
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.sfx = ctx.createGain();
    this.amb = ctx.createGain();
    this.master.gain.value = this.volume;
    this.sfx.gain.value = this.sfxVolume;
    this.amb.gain.value = this.ambientVolume;
    this.sfx.connect(this.master);
    this.amb.connect(this.master);
    this.master.connect(ctx.destination);
    return ctx;
  }

  private noiseBuffer(): AudioBuffer {
    if (this.noise && this.ctx) return this.noise;
    const ctx = this.ensure();
    const length = Math.floor(ctx.sampleRate * 0.6);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let value = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      value = value * 0.94 + white * 0.06;
      data[i] = value * 2 + white * 0.25;
    }
    this.noise = buffer;
    return buffer;
  }
}
