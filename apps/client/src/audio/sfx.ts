import type { PieceType } from '@chesu/engine';

const PIECE_BODY_HZ: Record<PieceType, number> = {
  P: 310,
  N: 285,
  B: 275,
  R: 245,
  Q: 235,
  K: 220,
};

/**
 * Warm acoustic wood-on-felt chess percussion synthesizer.
 * Uses pre-baked Paul Kellet pink noise -> low-Q modal bandpass resonators
 * -> 3.8 kHz felt warmth lowpass -> DynamicsCompressor limiter.
 * Zero harsh white-noise static, zero synth laser sweeps, zero idle audio.
 */
class ChesuSfx {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private pinkBuffer: AudioBuffer | null = null;
  private enabled = true;
  private volume = 0.75;
  private lastPrismSelectMs = 0;

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx) {
      try {
        this.masterGain.gain.setValueAtTime(this.volume, this.ctx.currentTime);
      } catch {
        // Ignore audio context edge errors
      }
    }
  }

  private ensureGraph(): {
    ctx: AudioContext;
    dest: AudioNode;
    pink: AudioBuffer;
  } | null {
    if (!this.enabled || this.volume <= 0.01 || typeof window === 'undefined') {
      return null;
    }

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;

      if (!this.ctx) {
        const ctx = new AudioCtx();
        const master = ctx.createGain();
        master.gain.value = this.volume;

        const warmthLp = ctx.createBiquadFilter();
        warmthLp.type = 'lowpass';
        warmthLp.frequency.value = 3800;
        warmthLp.Q.value = 0.65;

        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -8;
        limiter.knee.value = 12;
        limiter.ratio.value = 4;
        limiter.attack.value = 0.002;
        limiter.release.value = 0.06;

        master.connect(warmthLp).connect(limiter).connect(ctx.destination);

        // Pre-bake 0.4s Paul Kellet pink noise buffer once
        const len = Math.floor(ctx.sampleRate * 0.4);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const out = buf.getChannelData(0);
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
        for (let i = 0; i < len; i++) {
          const white = Math.random() * 2 - 1;
          b0 = 0.99886 * b0 + white * 0.0555179;
          b1 = 0.99332 * b1 + white * 0.0750759;
          b2 = 0.96900 * b2 + white * 0.1538520;
          b3 = 0.86650 * b3 + white * 0.3104856;
          b4 = 0.55000 * b4 + white * 0.5329522;
          b5 = -0.7616 * b5 - white * 0.0168980;
          out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
          b6 = white * 0.115926;
        }

        this.ctx = ctx;
        this.masterGain = master;
        this.pinkBuffer = buf;
      }

      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }

      if (!this.masterGain || !this.pinkBuffer) return null;
      return { ctx: this.ctx, dest: this.masterGain, pink: this.pinkBuffer };
    } catch {
      return null;
    }
  }

  private emitWoodStrike(
    graph: { ctx: AudioContext; dest: AudioNode; pink: AudioBuffer },
    startTime: number,
    baseHz: number,
    gainScale: number,
    thumpGain: number
  ): void {
    const { ctx, dest, pink } = graph;
    const pitchJitter = 0.965 + Math.random() * 0.07;
    const gainJitter = 0.94 + Math.random() * 0.12;
    const f1 = baseHz * pitchJitter;
    const gScale = gainScale * gainJitter;

    // 1. Short pink noise exciter into 3 parallel modal bandpass filters
    const src = ctx.createBufferSource();
    src.buffer = pink;
    const offset = Math.random() * 0.32;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(0.95 * gScale, startTime + 0.0014);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.036);

    src.connect(env);

    const modes: [number, number, number][] = [
      [f1, 4.8, 0.85],
      [f1 * 2.42, 5.2, 0.52],
      [1480 * pitchJitter, 2.2, 0.24],
    ];

    for (const [freq, q, w] of modes) {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(freq, startTime);
      bp.frequency.exponentialRampToValueAtTime(freq * 0.9, startTime + 0.022);
      bp.Q.value = q;

      const mg = ctx.createGain();
      mg.gain.value = w;
      env.connect(bp).connect(mg).connect(dest);
    }

    src.start(startTime, offset, 0.045);

    // 2. Short felt-damped tabletop thump
    if (thumpGain > 0.01) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(175 * pitchJitter, startTime);
      osc.frequency.exponentialRampToValueAtTime(125 * pitchJitter, startTime + 0.028);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 300;

      const tg = ctx.createGain();
      tg.gain.setValueAtTime(0.0001, startTime);
      tg.gain.linearRampToValueAtTime(thumpGain * gScale, startTime + 0.0015);
      tg.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.032);

      osc.connect(lp).connect(tg).connect(dest);
      osc.start(startTime);
      osc.stop(startTime + 0.036);
    }
  }

  /** Silent pickup matching Lichess/Chess.com so landing owns tactile punctuation. */
  playPickup(): void {
    // Intentionally silent
  }

  playMove(pieceType: PieceType, isSelf = true): void {
    try {
      const graph = this.ensureGraph();
      if (!graph) return;
      const base = (PIECE_BODY_HZ[pieceType] ?? 265) * (isSelf ? 1 : 1.07);
      const gainScale = isSelf ? 0.9 : 0.74;
      const thump = isSelf ? 0.22 : 0.16;
      this.emitWoodStrike(graph, graph.ctx.currentTime, base, gainScale, thump);
    } catch {
      // Never break animation loop
    }
  }

  playCapture(isKing = false): void {
    try {
      const graph = this.ensureGraph();
      if (!graph) return;
      const t = graph.ctx.currentTime;
      const j = 0.965 + Math.random() * 0.07;

      // 1. Crisp piece-on-piece wood clack
      const src = graph.ctx.createBufferSource();
      src.buffer = graph.pink;
      const env = graph.ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(0.8, t + 0.0012);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.028);

      const bp1 = graph.ctx.createBiquadFilter();
      bp1.type = 'bandpass';
      bp1.frequency.value = 960 * j;
      bp1.Q.value = 4.5;

      const bp2 = graph.ctx.createBiquadFilter();
      bp2.type = 'bandpass';
      bp2.frequency.value = 1850 * j;
      bp2.Q.value = 3.2;

      const g1 = graph.ctx.createGain();
      g1.gain.value = 0.65;
      const g2 = graph.ctx.createGain();
      g2.gain.value = 0.48;

      src.connect(env);
      env.connect(bp1).connect(g1).connect(graph.dest);
      env.connect(bp2).connect(g2).connect(graph.dest);
      src.start(t, Math.random() * 0.3, 0.034);

      // 2. Firm board plant 22ms later
      this.emitWoodStrike(
        graph,
        t + 0.022,
        isKing ? 185 : 235,
        isKing ? 1.05 : 0.95,
        isKing ? 0.34 : 0.28
      );

      // 3. Restrained warm fifth on King Capture match end
      if (isKing) {
        const lp = graph.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 1200;
        const cg = graph.ctx.createGain();
        cg.gain.setValueAtTime(0.0001, t + 0.025);
        cg.gain.linearRampToValueAtTime(0.11, t + 0.029);
        cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.44);
        lp.connect(cg).connect(graph.dest);

        for (const freq of [146.83, 220.0, 369.99]) {
          const osc = graph.ctx.createOscillator();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, t + 0.025);
          osc.connect(lp);
          osc.start(t + 0.025);
          osc.stop(t + 0.46);
        }
      }
    } catch {
      // Never break animation loop
    }
  }

  playCastle(): void {
    try {
      const graph = this.ensureGraph();
      if (!graph) return;
      const t = graph.ctx.currentTime;
      this.emitWoodStrike(graph, t, 225, 0.88, 0.22);
      this.emitWoodStrike(graph, t + 0.068, 255, 0.86, 0.2);
    } catch {
      // Never break animation loop
    }
  }

  playAdvisoryCheck(): void {
    try {
      const graph = this.ensureGraph();
      if (!graph) return;
      const t = graph.ctx.currentTime;

      const lp = graph.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1600;
      lp.connect(graph.dest);

      const g1 = graph.ctx.createGain();
      g1.gain.setValueAtTime(0.0001, t);
      g1.gain.linearRampToValueAtTime(0.085, t + 0.0018);
      g1.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);

      const o1 = graph.ctx.createOscillator();
      o1.type = 'sine';
      o1.frequency.setValueAtTime(392.0, t);
      o1.connect(g1).connect(lp);
      o1.start(t);
      o1.stop(t + 0.16);

      const g2 = graph.ctx.createGain();
      g2.gain.setValueAtTime(0.0001, t + 0.025);
      g2.gain.linearRampToValueAtTime(0.04, t + 0.027);
      g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);

      const o2 = graph.ctx.createOscillator();
      o2.type = 'sine';
      o2.frequency.setValueAtTime(587.33, t + 0.025);
      o2.connect(g2).connect(lp);
      o2.start(t + 0.025);
      o2.stop(t + 0.13);
    } catch {
      // Never break animation loop
    }
  }

  playCardDeal(index = 0): void {
    try {
      const graph = this.ensureGraph();
      if (!graph) return;
      const t = graph.ctx.currentTime;

      // Crisp dry cardstock slide / flick via sweeping bandpass on pre-baked pink noise
      const src = graph.ctx.createBufferSource();
      src.buffer = graph.pink;

      const env = graph.ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(0.24, t + 0.004);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.036);

      const bp = graph.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 2.4;
      const startFreq = 1150 + index * 140;
      const endFreq = 2200 + index * 160;
      bp.frequency.setValueAtTime(startFreq, t);
      bp.frequency.exponentialRampToValueAtTime(endFreq, t + 0.032);

      src.connect(env).connect(bp).connect(graph.dest);
      src.start(t, Math.random() * 0.25, 0.042);

      // Delicate 18ms cardstock snap transient
      const snapSrc = graph.ctx.createBufferSource();
      snapSrc.buffer = graph.pink;
      const snapEnv = graph.ctx.createGain();
      snapEnv.gain.setValueAtTime(0.0001, t + 0.012);
      snapEnv.gain.linearRampToValueAtTime(0.14, t + 0.014);
      snapEnv.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);

      const snapBp = graph.ctx.createBiquadFilter();
      snapBp.type = 'bandpass';
      snapBp.frequency.value = 2600 + index * 120;
      snapBp.Q.value = 3.2;

      snapSrc.connect(snapEnv).connect(snapBp).connect(graph.dest);
      snapSrc.start(t + 0.012, Math.random() * 0.25, 0.024);
    } catch {
      // Never break animation loop
    }
  }

  playCardSelect(): void {
    try {
      const graph = this.ensureGraph();
      if (!graph) return;
      const t = graph.ctx.currentTime;
      this.emitWoodStrike(graph, t, 365, 0.44, 0.08);
    } catch {
      // Never break animation loop
    }
  }

  playAugmentApply(): void {
    try {
      const graph = this.ensureGraph();
      if (!graph) return;
      const t = graph.ctx.currentTime;
      this.emitWoodStrike(graph, t, 310, 0.72, 0.18);

      const lp = graph.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1800;
      lp.connect(graph.dest);

      const g = graph.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t + 0.015);
      g.gain.linearRampToValueAtTime(0.075, t + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);

      for (const freq of [293.66, 440.0]) {
        const osc = graph.ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t + 0.015);
        osc.connect(g).connect(lp);
        osc.start(t + 0.015);
        osc.stop(t + 0.22);
      }
    } catch {
      // Never break animation loop
    }
  }

  playBoardMount(): void {
    try {
      const graph = this.ensureGraph();
      if (!graph) return;
      const t = graph.ctx.currentTime;
      this.emitWoodStrike(graph, t, 330, 0.68, 0.14);
      this.emitWoodStrike(graph, t + 0.052, 415, 0.62, 0.12);
    } catch {
      // Never break animation loop
    }
  }

  playExpressKnockback(): void {
    try {
      const graph = this.ensureGraph();
      if (!graph) return;
      const t = graph.ctx.currentTime;
      this.emitWoodStrike(graph, t, 220, 0.95, 0.3);
      this.emitWoodStrike(graph, t + 0.055, 295, 0.85, 0.2);
    } catch {
      // Never break animation loop
    }
  }

  playBigfootStomp(): void {
    try {
      const graph = this.ensureGraph();
      if (!graph) return;
      const t = graph.ctx.currentTime;
      this.emitWoodStrike(graph, t, 170, 1.05, 0.36);
      this.emitWoodStrike(graph, t + 0.048, 130, 0.98, 0.34);
    } catch {
      // Never break animation loop
    }
  }

  playGazeExecute(): void {
    try {
      const graph = this.ensureGraph();
      if (!graph) return;
      const t = graph.ctx.currentTime;
      this.emitWoodStrike(graph, t, 195, 0.95, 0.28);

      const lp = graph.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 950;
      lp.connect(graph.dest);

      const g = graph.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.095, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);

      const osc = graph.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(246.94, t);
      osc.frequency.exponentialRampToValueAtTime(146.83, t + 0.22);
      osc.connect(g).connect(lp);
      osc.start(t);
      osc.stop(t + 0.25);
    } catch {
      // Never break animation loop
    }
  }

  playSwitch(): void {
    try {
      const graph = this.ensureGraph();
      if (!graph) return;
      const t = graph.ctx.currentTime;
      this.emitWoodStrike(graph, t, 275, 0.78, 0.18);
      this.emitWoodStrike(graph, t + 0.05, 320, 0.78, 0.18);
    } catch {
      // Never break animation loop
    }
  }

  playProduceQueue(): void {
    try {
      const graph = this.ensureGraph();
      if (!graph) return;
      const t = graph.ctx.currentTime;
      this.emitWoodStrike(graph, t, 260, 0.7, 0.16);

      const lp = graph.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1500;
      lp.connect(graph.dest);

      const g = graph.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t + 0.014);
      g.gain.linearRampToValueAtTime(0.065, t + 0.022);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);

      const osc = graph.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(349.23, t + 0.014);
      osc.frequency.exponentialRampToValueAtTime(440, t + 0.14);
      osc.connect(g).connect(lp);
      osc.start(t + 0.014);
      osc.stop(t + 0.19);
    } catch {
      // Never break animation loop
    }
  }

  playPawnSpawn(): void {
    try {
      const graph = this.ensureGraph();
      if (!graph) return;
      const t = graph.ctx.currentTime;
      this.emitWoodStrike(graph, t, 340, 0.75, 0.16);
    } catch {
      // Never break animation loop
    }
  }

  playCharge(): void {
    try {
      const graph = this.ensureGraph();
      if (!graph) return;
      const t = graph.ctx.currentTime;
      this.emitWoodStrike(graph, t, 355, 0.7, 0.14);
      const g = graph.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t + 0.01);
      g.gain.linearRampToValueAtTime(0.07, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      const osc = graph.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(392, t + 0.01);
      osc.frequency.exponentialRampToValueAtTime(523.25, t + 0.18);
      osc.connect(g).connect(graph.dest);
      osc.start(t + 0.01);
      osc.stop(t + 0.23);
    } catch {}
  }

  playIgnite(): void {
    try {
      const graph = this.ensureGraph();
      if (!graph) return;
      const t = graph.ctx.currentTime;
      this.emitWoodStrike(graph, t, 230, 0.8, 0.24);
      const src = graph.ctx.createBufferSource();
      src.buffer = graph.pink;
      const env = graph.ctx.createGain();
      env.gain.setValueAtTime(0.0001, t + 0.01);
      env.gain.linearRampToValueAtTime(0.22, t + 0.025);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
      const bp = graph.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2200, t + 0.01);
      bp.Q.value = 1.8;
      src.connect(env).connect(bp).connect(graph.dest);
      src.start(t + 0.01, Math.random() * 0.2, 0.15);
    } catch {}
  }

  playExplosion(): void {
    try {
      const graph = this.ensureGraph();
      if (!graph) return;
      const t = graph.ctx.currentTime;
      this.emitWoodStrike(graph, t, 125, 1.15, 0.45);
      const src = graph.ctx.createBufferSource();
      src.buffer = graph.pink;
      const lp = graph.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(680, t);
      lp.frequency.exponentialRampToValueAtTime(140, t + 0.28);
      const env = graph.ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(0.75, t + 0.01);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
      src.connect(lp).connect(env).connect(graph.dest);
      src.start(t, 0, 0.34);
    } catch {}
  }

  playBounce(): void {
    try {
      const graph = this.ensureGraph();
      if (!graph) return;
      const t = graph.ctx.currentTime;
      this.emitWoodStrike(graph, t, 315, 0.78, 0.16);
      this.emitWoodStrike(graph, t + 0.075, 365, 0.85, 0.2);
    } catch {}
  }

  playHorizonWrap(): void {
    try {
      const graph = this.ensureGraph();
      if (!graph) return;
      const t = graph.ctx.currentTime;
      const g = graph.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.085, t + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      const osc = graph.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(240, t);
      osc.frequency.exponentialRampToValueAtTime(540, t + 0.11);
      osc.frequency.exponentialRampToValueAtTime(320, t + 0.21);
      osc.connect(g).connect(graph.dest);
      osc.start(t);
      osc.stop(t + 0.23);
    } catch {}
  }

  playReload(): void {
    try {
      const graph = this.ensureGraph();
      if (!graph) return;
      const t = graph.ctx.currentTime;
      this.emitWoodStrike(graph, t, 490, 0.7, 0.12);
      this.emitWoodStrike(graph, t + 0.055, 620, 0.75, 0.14);
    } catch {}
  }

  playTransform(): void {
    try {
      const graph = this.ensureGraph();
      if (!graph) return;
      const t = graph.ctx.currentTime;
      this.emitWoodStrike(graph, t, 320, 0.8, 0.16);
      const g = graph.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t + 0.01);
      g.gain.linearRampToValueAtTime(0.08, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
      const osc = graph.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(440, t + 0.01);
      osc.frequency.exponentialRampToValueAtTime(659.25, t + 0.22);
      osc.connect(g).connect(graph.dest);
      osc.start(t + 0.01);
      osc.stop(t + 0.29);
    } catch {}
  }

  playDismount(): void {
    try {
      const graph = this.ensureGraph();
      if (!graph) return;
      const t = graph.ctx.currentTime;
      this.emitWoodStrike(graph, t, 280, 0.65, 0.14);
      this.emitWoodStrike(graph, t + 0.045, 340, 0.55, 0.12);
    } catch {}
  }

  playCharm(): void {
    try {
      const graph = this.ensureGraph();
      if (!graph) return;
      const t = graph.ctx.currentTime;
      this.emitWoodStrike(graph, t, 260, 0.65, 0.14);
      const g = graph.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t + 0.01);
      g.gain.linearRampToValueAtTime(0.075, t + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
      const osc = graph.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(493.88, t + 0.01);
      osc.frequency.exponentialRampToValueAtTime(349.23, t + 0.22);
      osc.connect(g).connect(graph.dest);
      osc.start(t + 0.01);
      osc.stop(t + 0.25);
    } catch {}
  }

  playNecromance(): void {
    try {
      const graph = this.ensureGraph();
      if (!graph) return;
      const t = graph.ctx.currentTime;
      this.emitWoodStrike(graph, t, 195, 0.9, 0.28);
      this.emitWoodStrike(graph, t + 0.07, 290, 0.85, 0.22);
    } catch {}
  }

  playCowboyShot(): void {
    try {
      const graph = this.ensureGraph();
      if (!graph) return;
      const t = graph.ctx.currentTime;
      // Sharp gunshot crack + pink snap + brass ring
      this.emitWoodStrike(graph, t, 540, 1.1, 0.26);
      this.emitWoodStrike(graph, t + 0.02, 230, 0.88, 0.24);
      const src = graph.ctx.createBufferSource();
      src.buffer = graph.pink;
      const bp = graph.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2400, t);
      bp.Q.value = 1.4;
      const env = graph.ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(0.55, t + 0.005);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
      src.connect(bp).connect(env).connect(graph.dest);
      src.start(t, 0, 0.12);
    } catch {}
  }

  playShotgun(): void {
    try {
      const graph = this.ensureGraph();
      if (!graph) return;
      const t = graph.ctx.currentTime;
      this.emitWoodStrike(graph, t, 145, 1.2, 0.44);
      this.emitWoodStrike(graph, t + 0.025, 320, 0.95, 0.28);
      const src = graph.ctx.createBufferSource();
      src.buffer = graph.pink;
      const lp = graph.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1600, t);
      lp.frequency.exponentialRampToValueAtTime(240, t + 0.22);
      const env = graph.ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(0.7, t + 0.008);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
      src.connect(lp).connect(env).connect(graph.dest);
      src.start(t, 0, 0.25);
    } catch {}
  }

  playCrownKing(): void {
    try {
      const graph = this.ensureGraph();
      if (!graph) return;
      const t = graph.ctx.currentTime;
      this.emitWoodStrike(graph, t, 240, 0.95, 0.25);
      const g = graph.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t + 0.02);
      g.gain.linearRampToValueAtTime(0.09, t + 0.035);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);
      for (const freq of [220, 329.63, 440]) {
        const osc = graph.ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t + 0.02);
        osc.connect(g).connect(graph.dest);
        osc.start(t + 0.02);
        osc.stop(t + 0.38);
      }
    } catch {}
  }

  playShuffle(): void {
    try {
      const graph = this.ensureGraph();
      if (!graph) return;
      const t = graph.ctx.currentTime;
      this.emitWoodStrike(graph, t, 260, 0.72, 0.16);
      this.emitWoodStrike(graph, t + 0.055, 310, 0.72, 0.16);
      this.emitWoodStrike(graph, t + 0.11, 285, 0.72, 0.16);
    } catch {}
  }

  /** Tactile physical sound signature when selecting a Prism-tier augmented piece */
  playPrismSelect(
    augmentId: string,
    opts?: { onCooldown?: boolean; chambered?: boolean }
  ): void {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - this.lastPrismSelectMs < 120) return;
    this.lastPrismSelectMs = nowMs;

    try {
      const graph = this.ensureGraph();
      if (!graph) return;
      const { ctx, dest, pink } = graph;
      const t = ctx.currentTime;

      const emitMechClick = (at: number, freq: number, gainPeak: number, dur = 0.045) => {
        const src = ctx.createBufferSource();
        src.buffer = pink;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(freq, at);
        bp.Q.value = 3.2;
        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, at);
        env.gain.linearRampToValueAtTime(gainPeak, at + 0.004);
        env.gain.exponentialRampToValueAtTime(0.0001, at + dur);
        src.connect(bp).connect(env).connect(dest);
        src.start(at, 0, dur + 0.01);
      };

      if (augmentId === 'king-shotgun') {
        if (opts?.onCooldown) {
          // Muted dry latch click when pump action is still on reload cooldown
          emitMechClick(t, 1250, 0.22, 0.036);
          this.emitWoodStrike(graph, t, 265, 0.35, 0.08);
          return;
        }
        // Two-beat pump-action shotgun rack (slide back + bolt lock forward)
        const s1 = ctx.createBufferSource();
        s1.buffer = pink;
        const bp1 = ctx.createBiquadFilter();
        bp1.type = 'bandpass';
        bp1.frequency.setValueAtTime(1650, t);
        bp1.frequency.exponentialRampToValueAtTime(2400, t + 0.048);
        bp1.Q.value = 2.4;
        const g1 = ctx.createGain();
        g1.gain.setValueAtTime(0.0001, t);
        g1.gain.linearRampToValueAtTime(0.36, t + 0.006);
        g1.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);
        s1.connect(bp1).connect(g1).connect(dest);
        s1.start(t, 0, 0.065);
        this.emitWoodStrike(graph, t + 0.005, 420, 0.42, 0.12);

        const t2 = t + 0.088;
        const s2 = ctx.createBufferSource();
        s2.buffer = pink;
        const bp2 = ctx.createBiquadFilter();
        bp2.type = 'bandpass';
        bp2.frequency.setValueAtTime(1900, t2);
        bp2.frequency.exponentialRampToValueAtTime(1320, t2 + 0.058);
        bp2.Q.value = 2.1;
        const g2 = ctx.createGain();
        g2.gain.setValueAtTime(0.0001, t2);
        g2.gain.linearRampToValueAtTime(0.44, t2 + 0.005);
        g2.gain.exponentialRampToValueAtTime(0.0001, t2 + 0.068);
        s2.connect(bp2).connect(g2).connect(dest);
        s2.start(t2, 0, 0.075);
        this.emitWoodStrike(graph, t2 + 0.006, 310, 0.56, 0.18);
      } else if (augmentId === 'knight-cowboy') {
        if (opts?.chambered) {
          // Single-action hammer cock ready for stationary shot
          emitMechClick(t, 2600, 0.34, 0.032);
          emitMechClick(t + 0.042, 3100, 0.42, 0.038);
          this.emitWoodStrike(graph, t + 0.042, 510, 0.35, 0.08);
          return;
        }
        // 4 rapid ascending metallic cylinder ratchet ticks + brass hammer cock
        [0, 0.028, 0.056, 0.086].forEach((offset, idx) => {
          emitMechClick(t + offset, 2100 + idx * 180, 0.22 + idx * 0.025, 0.024);
        });
        emitMechClick(t + 0.125, 2950, 0.36, 0.04);
        this.emitWoodStrike(graph, t + 0.125, 480, 0.32, 0.08);
      } else if (augmentId === 'knight-bigfoot') {
        // Deep seismic low-end thud + warm low-pass earth body rumble
        this.emitWoodStrike(graph, t, 125, 0.85, 0.36);
        const sub = ctx.createOscillator();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(68, t);
        sub.frequency.exponentialRampToValueAtTime(40, t + 0.18);
        const sg = ctx.createGain();
        sg.gain.setValueAtTime(0.0001, t);
        sg.gain.linearRampToValueAtTime(0.26, t + 0.012);
        sg.gain.exponentialRampToValueAtTime(0.0001, t + 0.21);
        sub.connect(sg).connect(dest);
        sub.start(t);
        sub.stop(t + 0.22);

        const s = ctx.createBufferSource();
        s.buffer = pink;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(420, t);
        lp.frequency.exponentialRampToValueAtTime(140, t + 0.18);
        const rg = ctx.createGain();
        rg.gain.setValueAtTime(0.0001, t);
        rg.gain.linearRampToValueAtTime(0.32, t + 0.014);
        rg.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
        s.connect(lp).connect(rg).connect(dest);
        s.start(t, 0, 0.21);
      } else if (augmentId === 'queen-regent') {
        // Restrained sovereign chime: brief acoustic fifth (D5 + A5) + light wood tap
        this.emitWoodStrike(graph, t, 285, 0.42, 0.1);
        const cg = ctx.createGain();
        cg.gain.setValueAtTime(0.0001, t + 0.008);
        cg.gain.linearRampToValueAtTime(0.068, t + 0.02);
        cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
        for (const freq of [587.33, 880]) {
          const osc = ctx.createOscillator();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, t + 0.008);
          osc.connect(cg).connect(dest);
          osc.start(t + 0.008);
          osc.stop(t + 0.3);
        }
      } else if (augmentId === 'king-leadership') {
        // Crisp commander double-tap + brief warm fifth shimmer
        this.emitWoodStrike(graph, t, 310, 0.56, 0.15);
        this.emitWoodStrike(graph, t + 0.065, 390, 0.58, 0.16);
        const lg = ctx.createGain();
        lg.gain.setValueAtTime(0.0001, t + 0.068);
        lg.gain.linearRampToValueAtTime(0.055, t + 0.08);
        lg.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
        for (const freq of [392, 587.33]) {
          const osc = ctx.createOscillator();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, t + 0.068);
          osc.connect(lg).connect(dest);
          osc.start(t + 0.068);
          osc.stop(t + 0.26);
        }
      } else if (augmentId === 'king-necromancer') {
        // Low bone-on-wood strike + eerie low bronze bell resonance
        this.emitWoodStrike(graph, t, 185, 0.78, 0.22);
        emitMechClick(t + 0.025, 1750, 0.24, 0.042);
        const bg = ctx.createGain();
        bg.gain.setValueAtTime(0.0001, t + 0.01);
        bg.gain.linearRampToValueAtTime(0.08, t + 0.025);
        bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
        for (const freq of [196.0, 293.66]) {
          const osc = ctx.createOscillator();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, t + 0.01);
          osc.connect(bg).connect(dest);
          osc.start(t + 0.01);
          osc.stop(t + 0.36);
        }
      }
    } catch {}
  }

  playBootHum(): void {
    try {
      const graph = this.ensureGraph();
      if (!graph) return;
      const { ctx, dest } = graph;
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(58, t);
      osc.frequency.linearRampToValueAtTime(72, t + 0.55);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.045, t + 0.2);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.72);
      osc.connect(g).connect(dest);
      osc.start(t);
      osc.stop(t + 0.75);
    } catch {}
  }

  playLampSwitch(on: boolean): void {
    try {
      const graph = this.ensureGraph();
      if (!graph) return;
      const { ctx, dest, pink } = graph;
      const t = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = pink;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(on ? 1950 : 1450, t);
      bp.Q.value = 3.2;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.32, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.048);
      src.connect(bp).connect(g).connect(dest);
      src.start(t, 0, 0.06);
      this.emitWoodStrike(graph, t, on ? 320 : 210, 0.42, 0.14);
    } catch {}
  }

  playVoteTick(urgent: boolean): void {
    try {
      const graph = this.ensureGraph();
      if (!graph) return;
      const { ctx, dest } = graph;
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(urgent ? 720 : 520, t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(urgent ? 0.075 : 0.04, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
      osc.connect(g).connect(dest);
      osc.start(t);
      osc.stop(t + 0.09);
    } catch {}
  }

  playGlobalConsent(): void {
    try {
      const graph = this.ensureGraph();
      if (!graph) return;
      const { ctx, dest } = graph;
      const t = ctx.currentTime;
      this.emitWoodStrike(graph, t, 280, 0.65, 0.22);
      const freqs = [293.66, 440, 587.33];
      freqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, t + idx * 0.055);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t + idx * 0.055);
        g.gain.linearRampToValueAtTime(0.075, t + idx * 0.055 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + idx * 0.055 + 0.42);
        osc.connect(g).connect(dest);
        osc.start(t + idx * 0.055);
        osc.stop(t + idx * 0.055 + 0.45);
      });
    } catch {}
  }

  playCardSnap(index = 0): void {
    try {
      const graph = this.ensureGraph();
      if (!graph) return;
      const { ctx, dest, pink } = graph;
      const t = ctx.currentTime;
      this.emitWoodStrike(graph, t, 310 + index * 32, 0.56, 0.14);
      const src = ctx.createBufferSource();
      src.buffer = pink;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1450 + index * 160, t);
      bp.Q.value = 1.9;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.24, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);
      src.connect(bp).connect(g).connect(dest);
      src.start(t, 0, 0.065);
    } catch {}
  }

  playVictoryMuffledShot(): void {
    try {
      const graph = this.ensureGraph();
      if (!graph) return;
      const { ctx, dest, pink } = graph;
      const t = ctx.currentTime;

      // Muffled distant gunshot in blackout
      const shot = ctx.createBufferSource();
      shot.buffer = pink;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(620, t);
      lp.frequency.exponentialRampToValueAtTime(110, t + 0.24);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.8, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
      shot.connect(lp).connect(g).connect(dest);
      shot.start(t, 0, 0.28);

      // Slump thud onto tabletop
      this.emitWoodStrike(graph, t + 0.28, 120, 0.72, 0.36);

      // Brief wet splash noise
      const spl = ctx.createBufferSource();
      spl.buffer = pink;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1100, t + 0.38);
      bp.Q.value = 1.1;
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(0.0001, t + 0.38);
      sg.gain.linearRampToValueAtTime(0.26, t + 0.4);
      sg.gain.exponentialRampToValueAtTime(0.0001, t + 0.56);
      spl.connect(bp).connect(sg).connect(dest);
      spl.start(t + 0.38, 0, 0.2);
    } catch {}
  }

  playDefeatTensionAndCutShot(): void {
    try {
      const graph = this.ensureGraph();
      if (!graph) return;
      const { ctx, dest, pink } = graph;
      const t = ctx.currentTime;

      // 0..0.92s rising tremor tension
      const sub = ctx.createOscillator();
      sub.type = 'sawtooth';
      sub.frequency.setValueAtTime(48, t);
      sub.frequency.exponentialRampToValueAtTime(92, t + 0.92);
      const subLp = ctx.createBiquadFilter();
      subLp.type = 'lowpass';
      subLp.frequency.setValueAtTime(160, t);
      subLp.frequency.linearRampToValueAtTime(520, t + 0.92);
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(0.0001, t);
      sg.gain.linearRampToValueAtTime(0.16, t + 0.9);
      sg.gain.setValueAtTime(0.0001, t + 0.93);
      sub.connect(subLp).connect(sg).connect(dest);
      sub.start(t);
      sub.stop(t + 0.94);

      // Half-cut loud gunshot at +0.92s severed cleanly at +1.13s (exact blackout frame)
      const cutAt = t + 0.92;
      const shot = ctx.createBufferSource();
      shot.buffer = pink;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(3400, cutAt);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, cutAt);
      g.gain.linearRampToValueAtTime(1.05, cutAt + 0.004);
      g.gain.setValueAtTime(0.88, cutAt + 0.2);
      g.gain.linearRampToValueAtTime(0.0001, cutAt + 0.212);
      shot.connect(lp).connect(g).connect(dest);
      shot.start(cutAt, 0, 0.22);

      const punch = ctx.createOscillator();
      punch.type = 'triangle';
      punch.frequency.setValueAtTime(160, cutAt);
      punch.frequency.exponentialRampToValueAtTime(44, cutAt + 0.19);
      const pg = ctx.createGain();
      pg.gain.setValueAtTime(0.82, cutAt);
      pg.gain.setValueAtTime(0.0001, cutAt + 0.21);
      punch.connect(pg).connect(dest);
      punch.start(cutAt);
      punch.stop(cutAt + 0.22);
    } catch {}
  }

  playRatingTick(up: boolean): void {
    try {
      const graph = this.ensureGraph();
      if (!graph) return;
      const { ctx, dest } = graph;
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(up ? 640 : 280, t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.032, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.038);
      osc.connect(g).connect(dest);
      osc.start(t);
      osc.stop(t + 0.042);
    } catch {}
  }
}

export const sfx = new ChesuSfx();
