export type SoundscapeId = 'off' | 'rain' | 'tide' | 'fireplace';

export interface SoundscapeOption {
  id: SoundscapeId;
  label: string;
  desc: string;
}

export const SOUNDSCAPE_OPTIONS: readonly SoundscapeOption[] = [
  { id: 'off', label: '静谧无声', desc: '关闭所有氛围白噪音' },
  { id: 'rain', label: '细雨打窗', desc: '柔和窗外绵雨声' },
  { id: 'tide', label: '海潮远鸣', desc: '灰海潮汐舒缓起伏' },
  { id: 'fireplace', label: '壁炉微火', desc: '雾林驿站暖炉低鸣' },
] as const;

class AmbientAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private activeNodes: AudioNode[] = [];
  private crackleTimer: ReturnType<typeof setInterval> | null = null;
  private currentMode: SoundscapeId = 'off';
  private volume = 0.35;

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      this.ctx = new AudioCtor();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private createNoiseBuffer(
    ctx: AudioContext,
    type: 'pink' | 'brown',
  ): AudioBuffer {
    const length = ctx.sampleRate * 4;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    if (type === 'brown') {
      let lastOut = 0;
      for (let i = 0; i < length; i += 1) {
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.02 * white) / 1.02;
        data[i] = lastOut * 3.2;
      }
    } else {
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      let b4 = 0;
      let b5 = 0;
      let b6 = 0;
      for (let i = 0; i < length; i += 1) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.969 * b2 + white * 0.153852;
        b3 = 0.8665 * b3 + white * 0.3104856;
        b4 = 0.55 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.016898;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.045;
        b6 = white * 0.115926;
      }
    }
    return buffer;
  }

  private teardownNodes(): void {
    if (this.crackleTimer) {
      clearInterval(this.crackleTimer);
      this.crackleTimer = null;
    }
    for (const node of this.activeNodes) {
      try {
        if ('stop' in node && typeof (node as AudioScheduledSourceNode).stop === 'function') {
          (node as AudioScheduledSourceNode).stop();
        }
        node.disconnect();
      } catch {
        // 忽略已停止节点
      }
    }
    this.activeNodes = [];
  }

  public setMode(mode: SoundscapeId): void {
    if (mode === this.currentMode) return;
    this.currentMode = mode;

    if (mode === 'off') {
      if (this.ctx && this.masterGain) {
        const now = this.ctx.currentTime;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setTargetAtTime(0, now, 0.18);
        setTimeout(() => {
          if (this.currentMode === 'off') {
            this.teardownNodes();
          }
        }, 420);
      } else {
        this.teardownNodes();
      }
      return;
    }

    const ctx = this.ensureContext();
    const master = this.masterGain!;
    this.teardownNodes();

    if (mode === 'rain') {
      const source = ctx.createBufferSource();
      source.buffer = this.createNoiseBuffer(ctx, 'pink');
      source.loop = true;

      const bandpass = ctx.createBiquadFilter();
      bandpass.type = 'bandpass';
      bandpass.frequency.value = 1150;
      bandpass.Q.value = 0.55;

      const lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.value = 3400;

      source.connect(bandpass);
      bandpass.connect(lowpass);
      lowpass.connect(master);
      source.start();

      this.activeNodes.push(source, bandpass, lowpass);
    } else if (mode === 'tide') {
      const source = ctx.createBufferSource();
      source.buffer = this.createNoiseBuffer(ctx, 'brown');
      source.loop = true;

      const lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.value = 420;

      const swellGain = ctx.createGain();
      swellGain.gain.value = 0.65;

      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 0.11;

      const lfoDepth = ctx.createGain();
      lfoDepth.gain.value = 0.3;

      lfo.connect(lfoDepth);
      lfoDepth.connect(swellGain.gain);

      source.connect(lowpass);
      lowpass.connect(swellGain);
      swellGain.connect(master);
      source.start();
      lfo.start();

      this.activeNodes.push(source, lowpass, swellGain, lfo, lfoDepth);
    } else if (mode === 'fireplace') {
      const source = ctx.createBufferSource();
      source.buffer = this.createNoiseBuffer(ctx, 'brown');
      source.loop = true;

      const lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.value = 260;

      source.connect(lowpass);
      lowpass.connect(master);
      source.start();
      this.activeNodes.push(source, lowpass);

      this.crackleTimer = setInterval(() => {
        if (this.currentMode !== 'fireplace' || !this.ctx || !this.masterGain) {
          return;
        }
        if (Math.random() > 0.42) return;
        const popOsc = this.ctx.createOscillator();
        const popGain = this.ctx.createGain();
        popOsc.type = 'triangle';
        popOsc.frequency.value = 700 + Math.random() * 1400;
        const now = this.ctx.currentTime;
        popGain.gain.setValueAtTime(0.0001, now);
        popGain.gain.exponentialRampToValueAtTime(
          0.08 * (0.4 + Math.random() * 0.6),
          now + 0.004,
        );
        popGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);
        popOsc.connect(popGain);
        popGain.connect(this.masterGain);
        popOsc.start(now);
        popOsc.stop(now + 0.036);
      }, 280);
    }

    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setTargetAtTime(this.volume, now, 0.35);
  }

  public setVolume(next: number): void {
    this.volume = Math.min(1, Math.max(0, next));
    if (this.ctx && this.masterGain && this.currentMode !== 'off') {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.volume, now, 0.12);
    }
  }

  public getMode(): SoundscapeId {
    return this.currentMode;
  }

  public getVolume(): number {
    return this.volume;
  }
}

export const ambientAudio = new AmbientAudioEngine();
