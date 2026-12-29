import { CHAR_MAP } from './data';
import type { CharacterId, GameSettings, MusicTrackId } from './types';

/**
 * Procedural Web Audio synthesizer + original fictional Web Speech dialogue engine.
 * Zero external audio files required, works offline immediately.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;

  // Engine continuous oscillator
  private engineOsc: OscillatorNode | null = null;
  private engineSub: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineRunning = false;

  // Music scheduler
  private musicTimer: number | null = null;
  private stepIndex = 0;
  private musicActive = false;
  private currentTrack: MusicTrackId = 'dhol_dj';
  private raceSpeedRatio = 0;

  private settings: GameSettings;
  private lastVoiceTime = 0;

  constructor(settings: GameSettings) {
    this.settings = settings;
    this.currentTrack = settings.musicTrack;
  }

  public updateSettings(settings: GameSettings): void {
    const trackChanged = this.currentTrack !== settings.musicTrack;
    this.settings = settings;
    this.currentTrack = settings.musicTrack;

    if (this.masterGain && this.musicGain && this.sfxGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.setTargetAtTime(settings.masterVolume, now, 0.05);
      this.musicGain.gain.setTargetAtTime(
        settings.musicOn ? settings.musicVolume : 0,
        now,
        0.06
      );
      this.sfxGain.gain.setTargetAtTime(
        settings.sfxOn ? settings.sfxVolume : 0,
        now,
        0.05
      );
    }

    if (!settings.musicOn) {
      this.stopMusicLoop();
    } else if (this.musicActive && (trackChanged || !this.musicTimer)) {
      this.startMusicLoop();
    }

    if (!settings.voiceOn && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
  }

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();

      this.masterGain.gain.value = this.settings.masterVolume;
      this.musicGain.gain.value = this.settings.musicOn ? this.settings.musicVolume : 0;
      this.sfxGain.gain.value = this.settings.sfxOn ? this.settings.sfxVolume : 0;

      this.musicGain.connect(this.masterGain);
      this.sfxGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    if (this.settings.musicOn && !this.musicActive) {
      this.startMusic();
    }
  }

  public startMusic(): void {
    this.musicActive = true;
    if (!this.ctx || !this.settings.musicOn) return;
    this.startMusicLoop();
  }

  public stopMusic(): void {
    this.musicActive = false;
    this.stopMusicLoop();
  }

  private stopMusicLoop(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  private startMusicLoop(): void {
    this.stopMusicLoop();
    if (!this.ctx || !this.settings.musicOn) return;
    this.stepIndex = 0;

    const getIntervalMs = (): number => {
      if (this.currentTrack === 'heer_parody') return 185; // ~81 BPM romantic sway
      if (this.currentTrack === 'hawaon_parody') return 155; // ~97 BPM breezy soaring road-trip groove
      if (this.currentTrack === 'rally_drop') return 118; // ~127 BPM high energy
      return 128; // ~117 BPM bouncy Dhol DJ
    };

    const tick = () => {
      if (!this.ctx || !this.musicGain || !this.settings.musicOn) return;
      if (this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const s = this.stepIndex % 32;

      if (this.currentTrack === 'dhol_dj') {
        this.playDholDjStep(s, now);
      } else if (this.currentTrack === 'heer_parody') {
        this.playHeerParodyStep(s, now);
      } else if (this.currentTrack === 'hawaon_parody') {
        this.playHawaonParodyStep(s, now);
      } else {
        this.playRallyDropStep(s, now);
      }

      this.stepIndex++;
    };

    tick();
    this.musicTimer = window.setInterval(tick, getIntervalMs());
  }

  private playDholDjStep(s: number, t: number): void {
    // Classic punchy Dhol + Bollywood EDM groove
    const m = s % 16;
    if (m === 0 || m === 3 || m === 6 || m === 8 || m === 12) {
      this.synthDholBass(t, m === 0 || m === 8 ? 112 : 98, 0.24, 0.42);
    }
    if (m === 4 || m === 10 || m === 14 || m === 15) {
      this.synthDholHigh(t, m === 15 ? 430 : 340, 0.1, 0.22);
    }
    // Electronic kick on 4-on-floor
    if (m % 4 === 0) {
      this.synthKick(t, 130, 0.18, 0.34);
    }
    // Clap on 4 & 12
    if (m === 4 || m === 12) {
      this.synthNoiseHit(t, 0.09, 1800, 0.14);
    }

    // Driving bassline (D minor / Bhairav festive feel)
    const bassNotes = [73.42, 73.42, 87.31, 73.42, 98.0, 98.0, 87.31, 82.41];
    if (s % 2 === 0) {
      const f = bassNotes[(s / 2) % bassNotes.length];
      this.synthTone(t, 'sawtooth', f, 0.16, 0.16, 480);
    }

    // Catchy Desi synth riff
    const riff: Record<number, number> = {
      0: 293.66, 2: 349.23, 4: 392.0, 6: 440.0,
      8: 466.16, 10: 440.0, 12: 392.0, 14: 349.23,
      16: 293.66, 18: 349.23, 20: 440.0, 22: 523.25,
      24: 587.33, 26: 523.25, 28: 440.0, 30: 392.0,
    };
    const rf = riff[s];
    if (rf) {
      this.synthTone(t, 'square', rf, 0.18, 0.085, 1600);
    }
  }

  private playHeerParodyStep(s: number, t: number): void {
    // Original romantic Bollywood parody melody themed "Tu Meri Heer Hai, Dil Se Mana Tujhe"
    // Warm chord pad + bansuri/flute-style lead + gentle dholak sway
    const m = s % 8;
    // Gentle dholak groove
    if (m === 0 || m === 3 || m === 6) {
      this.synthDholBass(t, m === 0 ? 102 : 90, 0.2, 0.24);
    }
    if (m === 2 || m === 4 || m === 7) {
      this.synthDholHigh(t, 360, 0.08, 0.12);
    }

    // Warm chord pads every 8 steps (Am -> F -> G -> Em)
    const chords = [
      [220.0, 261.63, 329.63],
      [174.61, 220.0, 261.63],
      [196.0, 246.94, 293.66],
      [164.81, 196.0, 246.94],
    ];
    if (s % 8 === 0) {
      const ch = chords[Math.floor(s / 8) % chords.length];
      for (const freq of ch) {
        this.synthTone(t, 'triangle', freq, 1.35, 0.06, 900);
      }
      this.synthTone(t, 'sine', ch[0] / 2, 1.2, 0.15, 320);
    }

    // Original expressive romantic melody (bansuri-like vibrato synth)
    const melody: Record<number, [number, number]> = {
      0: [329.63, 0.34], 2: [392.0, 0.34], 4: [440.0, 0.5], 7: [392.0, 0.2],
      8: [349.23, 0.34], 10: [392.0, 0.34], 12: [440.0, 0.5], 15: [523.25, 0.2],
      16: [493.88, 0.34], 18: [440.0, 0.34], 20: [392.0, 0.45], 23: [349.23, 0.2],
      24: [329.63, 0.34], 26: [392.0, 0.34], 28: [329.63, 0.6],
    };
    const note = melody[s];
    if (note) {
      this.synthFlute(t, note[0], note[1], 0.14);
    }
  }

  private playHawaonParodyStep(s: number, t: number): void {
    // Original uplifting breezy highway parody groove (G major -> Em -> C -> D)
    const m = s % 8;
    // Light acoustic-style dholak + shaker pulse
    if (m === 0 || m === 4) {
      this.synthKick(t, 118, 0.16, 0.24);
    }
    if (m === 2 || m === 6) {
      this.synthNoiseHit(t, 0.06, 4200, 0.09);
    }
    if (m === 3 || m === 7) {
      this.synthDholHigh(t, 380, 0.08, 0.11);
    }

    // Airy soaring chords
    const chords = [
      [196.0, 246.94, 293.66], // G
      [164.81, 196.0, 246.94], // Em
      [130.81, 164.81, 196.0], // C
      [146.83, 185.0, 220.0],  // D
    ];
    if (s % 8 === 0) {
      const ch = chords[Math.floor(s / 8) % chords.length];
      for (const freq of ch) {
        this.synthTone(t, 'triangle', freq, 1.15, 0.055, 1100);
      }
      this.synthTone(t, 'sine', ch[0] / 2, 1.05, 0.13, 360);
    }

    // Arpeggiated breezy pluck
    const arpCh = chords[Math.floor(s / 8) % chords.length];
    if (s % 2 === 1) {
      const f = arpCh[(s % 3)] * 2;
      this.synthTone(t, 'triangle', f, 0.14, 0.045, 2200);
    }

    // Original soaring whistle/flute lead
    const lead: Record<number, [number, number]> = {
      0: [392.0, 0.3], 2: [493.88, 0.28], 4: [587.33, 0.45], 7: [493.88, 0.2],
      8: [493.88, 0.3], 10: [440.0, 0.28], 12: [392.0, 0.45], 15: [440.0, 0.2],
      16: [523.25, 0.3], 18: [587.33, 0.28], 20: [659.25, 0.48], 23: [587.33, 0.2],
      24: [587.33, 0.3], 26: [493.88, 0.28], 28: [440.0, 0.5],
    };
    const note = lead[s];
    if (note) {
      this.synthFlute(t, note[0], note[1], 0.13);
    }
  }

  private playRallyDropStep(s: number, t: number): void {
    const m = s % 16;
    if (m % 4 === 0) this.synthKick(t, 150, 0.2, 0.42);
    if (m === 2 || m === 6 || m === 10 || m === 14) this.synthDholHigh(t, 390, 0.08, 0.18);
    if (m === 4 || m === 12) this.synthNoiseHit(t, 0.11, 2200, 0.2);

    // Big brassy rally stabs
    if (m === 0 || m === 6 || m === 12) {
      const f = s < 16 ? 196.0 : 220.0;
      this.synthTone(t, 'sawtooth', f, 0.22, 0.12, 1300);
      this.synthTone(t, 'sawtooth', f * 1.5, 0.22, 0.09, 1300);
    }
    const lead: Record<number, number> = {
      0: 392, 3: 440, 4: 493.88, 6: 587.33,
      8: 493.88, 10: 440, 12: 392, 14: 440,
      16: 440, 19: 493.88, 20: 523.25, 22: 659.25,
      24: 587.33, 26: 523.25, 28: 493.88, 30: 392,
    };
    if (lead[s]) {
      this.synthTone(t, 'square', lead[s], 0.16, 0.075, 2000);
    }
  }

  private synthDholBass(t: number, f: number, dur: number, vol: number): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(f * 1.45, t);
    osc.frequency.exponentialRampToValueAtTime(f * 0.55, t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private synthDholHigh(t: number, f: number, dur: number, vol: number): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f * 1.2, t);
    osc.frequency.exponentialRampToValueAtTime(f * 0.7, t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private synthKick(t: number, f: number, dur: number, vol: number): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private synthNoiseHit(t: number, dur: number, freq: number, vol: number): void {
    if (!this.ctx || !this.musicGain) return;
    const bufferSize = Math.floor(this.ctx.sampleRate * dur);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);
    src.start(t);
  }

  private synthTone(
    t: number,
    type: OscillatorType,
    freq: number,
    dur: number,
    vol: number,
    cutoff: number
  ): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, t);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(vol, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private synthFlute(t: number, freq: number, dur: number, vol: number): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t);
    lfo.frequency.setValueAtTime(5.5, t);
    lfoGain.gain.setValueAtTime(4.5, t);
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(vol, t + 0.05);
    gain.gain.setValueAtTime(vol * 0.85, t + Math.max(0.06, dur * 0.7));
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(t);
    lfo.start(t);
    osc.stop(t + dur + 0.03);
    lfo.stop(t + dur + 0.03);
  }

  // ---- Bike Engine Loop ----
  public setEngineState(active: boolean, speedRatio = 0, nitro = false): void {
    this.raceSpeedRatio = speedRatio;
    if (!this.ctx || !this.sfxGain) return;
    if (!active || !this.settings.sfxOn) {
      if (this.engineGain) {
        this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.06);
      }
      return;
    }

    if (!this.engineRunning) {
      this.engineRunning = true;
      this.engineOsc = this.ctx.createOscillator();
      this.engineSub = this.ctx.createOscillator();
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineGain = this.ctx.createGain();

      this.engineOsc.type = 'sawtooth';
      this.engineSub.type = 'triangle';
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 380;
      this.engineGain.gain.value = 0;

      this.engineOsc.connect(this.engineFilter);
      this.engineSub.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.sfxGain);

      this.engineOsc.start();
      this.engineSub.start();
    }

    const now = this.ctx.currentTime;
    const clamped = Math.max(0, Math.min(1.4, speedRatio));
    const baseFreq = 58 + clamped * 110 + (nitro ? 34 : 0);
    this.engineOsc?.frequency.setTargetAtTime(baseFreq, now, 0.06);
    this.engineSub?.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.06);
    this.engineFilter?.frequency.setTargetAtTime(280 + clamped * 680 + (nitro ? 400 : 0), now, 0.06);
    this.engineGain?.gain.setTargetAtTime(0.055 + clamped * 0.045 + (nitro ? 0.03 : 0), now, 0.06);
  }

  // ---- Sound Effects ----
  private playSfxTone(
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    dur: number,
    vol = 0.25
  ): void {
    if (!this.ctx || !this.sfxGain || !this.settings.sfxOn) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + dur);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  public playClick(): void {
    this.playSfxTone('triangle', 520, 740, 0.065, 0.14);
  }

  public playCountdown(isGo: boolean): void {
    if (isGo) {
      this.playSfxTone('square', 660, 880, 0.34, 0.22);
      setTimeout(() => this.playSfxTone('triangle', 880, 1175, 0.25, 0.18), 60);
    } else {
      this.playSfxTone('sine', 440, 400, 0.18, 0.2);
    }
  }

  public playKickSwing(): void {
    this.playSfxTone('sawtooth', 320, 110, 0.16, 0.16);
  }

  public playKickHit(): void {
    // Hilarious slap + cartoon boing!
    this.playSfxTone('square', 240, 62, 0.14, 0.34);
    if (this.ctx && this.sfxGain && this.settings.sfxOn) {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(190, now + 0.05);
      osc.frequency.exponentialRampToValueAtTime(640, now + 0.16);
      osc.frequency.exponentialRampToValueAtTime(150, now + 0.32);
      gain.gain.setValueAtTime(0.28, now + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now + 0.05);
      osc.stop(now + 0.35);
    }
  }

  public playCrash(): void {
    this.playSfxTone('sawtooth', 140, 38, 0.28, 0.36);
    if (!this.ctx || !this.sfxGain || !this.settings.sfxOn) return;
    const now = this.ctx.currentTime;
    const dur = 0.26;
    const size = Math.floor(this.ctx.sampleRate * dur);
    const buffer = this.ctx.createBuffer(1, size, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < size; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / size);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.3;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
  }

  public playNitro(): void {
    this.playSfxTone('sawtooth', 160, 560, 0.36, 0.2);
    this.playSfxTone('triangle', 320, 920, 0.28, 0.15);
  }

  public playNearMiss(): void {
    this.playSfxTone('sine', 780, 1240, 0.14, 0.16);
  }

  public playCoin(): void {
    this.playSfxTone('sine', 988, 1318, 0.12, 0.14);
  }

  public playHorn(): void {
    // Classic Indian dual-tone bike/auto horn
    this.playSfxTone('square', 380, 376, 0.18, 0.18);
    this.playSfxTone('square', 485, 480, 0.18, 0.15);
    setTimeout(() => {
      this.playSfxTone('square', 380, 376, 0.2, 0.18);
      this.playSfxTone('square', 485, 480, 0.2, 0.15);
    }, 170);
  }

  public playBoostPad(): void {
    this.playSfxTone('triangle', 440, 1180, 0.26, 0.22);
  }

  public playVictory(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      setTimeout(() => this.playSfxTone('triangle', f, f * 1.02, 0.3, 0.22), i * 115);
    });
  }

  public playDefeat(): void {
    // Funny sad trombone descend
    const notes = [392, 370, 349.23, 311.13];
    notes.forEach((f, i) => {
      setTimeout(
        () => this.playSfxTone('sawtooth', f, f * 0.94, i === 3 ? 0.55 : 0.24, 0.15),
        i * 220
      );
    });
  }

  // ---- Original Fictional Character Voice Dialogues (Web Speech API) ----
  public speakCharacterLine(charId: CharacterId, text: string, force = false): void {
    if (!this.settings.voiceOn) return;
    const now = performance.now();
    if (!force && now - this.lastVoiceTime < 1500) return;
    this.lastVoiceTime = now;

    if (!('speechSynthesis' in window)) {
      this.playSfxTone('triangle', 320, 480, 0.12, 0.12);
      return;
    }

    try {
      const char = CHAR_MAP[charId];
      const synth = window.speechSynthesis;
      synth.cancel();

      const utter = new SpeechSynthesisUtterance(text.replace(/♪/g, ''));
      const voices = synth.getVoices();
      const hindiVoice =
        voices.find((v) => v.lang.toLowerCase().startsWith('hi')) ||
        voices.find((v) => v.lang.toLowerCase().includes('en-in')) ||
        voices[0];
      if (hindiVoice) utter.voice = hindiVoice;
      utter.lang = hindiVoice?.lang || 'en-IN';
      // Original fictional deep baritone narrator profile when popupVoiceAll is on
      utter.pitch = this.settings.popupVoiceAll
        ? 0.86
        : char
          ? char.voicePitch
          : 1.0;
      utter.rate = this.settings.popupVoiceAll
        ? 0.98
        : char
          ? char.voiceRate
          : 1.05;
      utter.volume = Math.min(1, this.settings.masterVolume * 0.95);
      synth.speak(utter);
    } catch {
      // Fallback cute cartoon chirp
      this.playSfxTone('triangle', 340, 520, 0.14, 0.12);
    }
  }

  /**
   * Speaks on-screen race event popups (crashes, near misses, boosts, kicks, checkpoints)
   * using the original fictional deep voice without cutting off a simultaneous dialogue line.
   */
  public speakPopupText(mainText: string, subtext?: string): void {
    if (!this.settings.voiceOn || !this.settings.popupVoiceAll) return;
    const now = performance.now();
    // Avoid overwriting a richer character dialogue triggered in the same frame!
    if (now - this.lastVoiceTime < 900) return;

    const cleanMain = mainText.replace(/[♪!•]+/g, ' ').trim();
    if (!cleanMain) return;
    const shortLine =
      subtext && /crash|watch|shield|kicked|start|checkpoint/i.test(subtext)
        ? `${cleanMain}! ${subtext.replace(/[•]+/g, ' ')}`
        : cleanMain;
    this.speakCharacterLine('modi', shortLine, true);
  }

  public getSpeedRatio(): number {
    return this.raceSpeedRatio;
  }

  public dispose(): void {
    this.stopMusic();
    try {
      this.engineOsc?.stop();
      this.engineSub?.stop();
      this.ctx?.close();
    } catch {
      // Ignore
    }
  }
}
