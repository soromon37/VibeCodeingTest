/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

class SoundSystem {
  private ctx: AudioContext | null = null;
  private masterVolume: GainNode | null = null;
  private bgmVolume: GainNode | null = null;
  private sfxVolume: GainNode | null = null;
  private isMuted: boolean = false;
  private bpm: number = 120;
  private bgmTimer: number | null = null;
  private bgmSequenceStep: number = 0;
  private noiseBuffer: AudioBuffer | null = null;
  private isBossMode: boolean = false;

  constructor() {
    // AudioContext will be initialized on first user interaction
  }

  private init() {
    if (this.ctx) return;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      this.ctx = new AudioCtx();
      
      // Master Gain
      this.masterVolume = this.ctx.createGain();
      this.masterVolume.gain.value = 0.4;
      this.masterVolume.connect(this.ctx.destination);

      // BGM Gain
      this.bgmVolume = this.ctx.createGain();
      this.bgmVolume.gain.value = 0.35;
      this.bgmVolume.connect(this.masterVolume);

      // SFX Gain
      this.sfxVolume = this.ctx.createGain();
      this.sfxVolume.gain.value = 0.6;
      this.sfxVolume.connect(this.masterVolume);

      // Generate White Noise Buffer for explosions/hits
      const bufferSize = this.ctx.sampleRate * 1.5;
      this.noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
    } catch (e) {
      console.warn("Web Audio API is not supported in this browser:", e);
    }
  }

  public toggleMute(): boolean {
    this.init();
    this.isMuted = !this.isMuted;
    if (this.masterVolume && this.ctx) {
      this.masterVolume.gain.setValueAtTime(this.isMuted ? 0 : 0.4, this.ctx.currentTime);
    }
    return this.isMuted;
  }

  public getMuted(): boolean {
    return this.isMuted;
  }

  public playLaser(pitchScale: number = 1) {
    this.init();
    if (!this.ctx || this.isMuted) return;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(800 * pitchScale, this.ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(120 * pitchScale, this.ctx.currentTime + 0.12);

    gain.gain.setValueAtTime(0.15, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 0.12);

    osc.connect(gain);
    gain.connect(this.sfxVolume!);

    osc.start();
    osc.stop(this.ctx.currentTime + 0.12);
  }

  public playEnemyLaser() {
    this.init();
    if (!this.ctx || this.isMuted) return;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(300, this.ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(50, this.ctx.currentTime + 0.2);

    gain.gain.setValueAtTime(0.05, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 0.2);

    osc.connect(gain);
    gain.connect(this.sfxVolume!);

    osc.start();
    osc.stop(this.ctx.currentTime + 0.2);
  }

  public playExplosion(intensity: 'small' | 'large' | 'boss' = 'small') {
    this.init();
    if (!this.ctx || !this.noiseBuffer || this.isMuted) return;

    const noiseSource = this.ctx.createBufferSource();
    noiseSource.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    noiseSource.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxVolume!);

    const now = this.ctx.currentTime;

    if (intensity === 'small') {
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(400, now);
      filter.frequency.exponentialRampToValueAtTime(10, now + 0.25);
      
      gain.gain.setValueAtTime(0.3, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.25);
      
      noiseSource.start(now);
      noiseSource.stop(now + 0.25);
    } else if (intensity === 'large') {
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(600, now);
      filter.frequency.exponentialRampToValueAtTime(10, now + 0.5);
      
      gain.gain.setValueAtTime(0.5, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.5);
      
      noiseSource.start(now);
      noiseSource.stop(now + 0.5);
    } else {
      // Boss explosion - multi-stage sub bass and white noise rumblings
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(800, now);
      filter.frequency.exponentialRampToValueAtTime(10, now + 1.2);
      
      gain.gain.setValueAtTime(0.8, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 1.2);

      // Low frequency rumble oscillator
      const osc = this.ctx.createOscillator();
      const oscGain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(100, now);
      osc.frequency.linearRampToValueAtTime(30, now + 1.0);
      oscGain.gain.setValueAtTime(0.4, now);
      oscGain.gain.exponentialRampToValueAtTime(0.01, now + 1.2);
      
      osc.connect(oscGain);
      oscGain.connect(this.sfxVolume!);
      
      osc.start(now);
      osc.stop(now + 1.2);

      noiseSource.start(now);
      noiseSource.stop(now + 1.2);
    }
  }

  public playUpgrade() {
    this.init();
    if (!this.ctx || this.isMuted) return;

    const now = this.ctx.currentTime;
    const notes = [261.63, 329.63, 392.00, 523.25, 659.25]; // C E G C E arpeggio
    
    notes.forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.08);
      
      gain.gain.setValueAtTime(0, now + idx * 0.08);
      gain.gain.linearRampToValueAtTime(0.12, now + idx * 0.08 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.01, now + idx * 0.08 + 0.35);

      osc.connect(gain);
      gain.connect(this.sfxVolume!);

      osc.start(now + idx * 0.08);
      osc.stop(now + idx * 0.08 + 0.4);
    });
  }

  public playPlayerHit() {
    this.init();
    if (!this.ctx || this.isMuted) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(150, now);
    osc.frequency.linearRampToValueAtTime(40, now + 0.25);

    gain.gain.setValueAtTime(0.25, now);
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.25);

    osc.connect(gain);
    gain.connect(this.sfxVolume!);

    osc.start(now);
    osc.stop(now + 0.25);
    
    // Slight noise crunch
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const f = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(300, now);
      g.gain.setValueAtTime(0.2, now);
      g.gain.exponentialRampToValueAtTime(0.01, now + 0.2);
      src.connect(f);
      f.connect(g);
      g.connect(this.sfxVolume!);
      src.start(now);
      src.stop(now + 0.2);
    }
  }

  public playWarning() {
    this.init();
    if (!this.ctx || this.isMuted) return;

    const now = this.ctx.currentTime;
    
    // Play two siren beats
    for (let i = 0; i < 2; i++) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const startTime = now + i * 0.5;

      osc.type = 'sine';
      osc.frequency.setValueAtTime(180, startTime);
      osc.frequency.linearRampToValueAtTime(360, startTime + 0.25);
      osc.frequency.linearRampToValueAtTime(180, startTime + 0.5);

      gain.gain.setValueAtTime(0, startTime);
      gain.gain.linearRampToValueAtTime(0.2, startTime + 0.1);
      gain.gain.linearRampToValueAtTime(0.2, startTime + 0.35);
      gain.gain.linearRampToValueAtTime(0, startTime + 0.5);

      osc.connect(gain);
      gain.connect(this.sfxVolume!);

      osc.start(startTime);
      osc.stop(startTime + 0.5);
    }
  }

  public playTimeSlow() {
    this.init();
    if (!this.ctx || this.isMuted) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(500, now);
    osc.frequency.exponentialRampToValueAtTime(80, now + 0.6);

    gain.gain.setValueAtTime(0.3, now);
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.6);

    osc.connect(gain);
    gain.connect(this.sfxVolume!);

    osc.start(now);
    osc.stop(now + 0.6);
  }

  public playShieldAbsorb() {
    this.init();
    if (!this.ctx || this.isMuted) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(200, now);
    osc.frequency.exponentialRampToValueAtTime(1000, now + 0.15);

    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.15);

    osc.connect(gain);
    gain.connect(this.sfxVolume!);

    osc.start(now);
    osc.stop(now + 0.15);
  }

  public setBossMode(active: boolean) {
    this.isBossMode = active;
  }

  private playBgmHiHat(time: number) {
    if (!this.ctx || !this.noiseBuffer || this.isMuted) return;
    const source = this.ctx.createBufferSource();
    source.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(7500, time);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.025, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.04);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.bgmVolume!);

    source.start(time);
    source.stop(time + 0.04);
  }

  // Purely dynamic synthesized background music tracking!
  public startBGM() {
    this.init();
    if (!this.ctx || this.isMuted) return;
    if (this.bgmTimer) return;

    this.ctx.resume();
    this.bgmSequenceStep = 0;
    
    let nextNoteTime = this.ctx.currentTime;

    const scheduler = () => {
      if (!this.ctx) return;
      
      const currentBpm = this.isBossMode ? 146 : 120;
      const stepDuration = 60 / currentBpm / 4; 

      if (nextNoteTime < this.ctx.currentTime) {
        nextNoteTime = this.ctx.currentTime;
      }

      while (nextNoteTime < this.ctx.currentTime + 0.1) {
        this.scheduleBeat(this.bgmSequenceStep, nextNoteTime);
        nextNoteTime += stepDuration;
        this.bgmSequenceStep = (this.bgmSequenceStep + 1) % 32; // 32 steps = 2 bars of 4/4
      }
      this.bgmTimer = window.setTimeout(scheduler, 50);
    };

    scheduler();
  }

  public stopBGM() {
    if (this.bgmTimer) {
      clearTimeout(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  private scheduleBeat(step: number, time: number) {
    if (!this.ctx || this.isMuted) return;

    // Progression of 4 chords:
    // Normal: Am -> F -> C -> G
    // Boss Mode (dramatic half-step transitions & intense tone): Am -> Bb -> Gm -> E
    const rootNotes = this.isBossMode ? [
      55.00,  // A1 (Am)
      58.27,  // Bb1 (Bb)
      49.00,  // G1 (Gm)
      41.20,  // E1 (E Major)
    ] : [
      55.00,  // A1 (Am)
      43.65,  // F1 (F)
      65.41,  // C2 (C)
      49.00,  // G1 (G)
    ];

    const chords = this.isBossMode ? [
      [220.00, 261.63, 329.63], // Am
      [233.08, 293.66, 349.23], // Bb
      [196.00, 233.08, 293.66], // Gm
      [164.81, 207.65, 246.94], // E Major
    ] : [
      [220.00, 261.63, 329.63], // Am: A3, C4, E4
      [174.61, 220.00, 261.63], // F:  F3, A3, C4
      [261.63, 329.63, 392.00], // C:  C4, E4, G4
      [196.00, 246.94, 293.66], // G:  G3, B3, D4
    ];
    
    const currentChordIdx = Math.floor(step / 8);
    const rootFreq = rootNotes[currentChordIdx];

    // 1. Kick Drum (Step 0, 4, 8, 12, 16, 20, 24, 28)
    if (step % 4 === 0) {
      const kickOsc = this.ctx.createOscillator();
      const kickGain = this.ctx.createGain();
      kickOsc.frequency.setValueAtTime(150, time);
      kickOsc.frequency.exponentialRampToValueAtTime(0.01, time + 0.12);
      kickGain.gain.setValueAtTime(0.28, time);
      kickGain.gain.exponentialRampToValueAtTime(0.01, time + 0.12);
      kickOsc.connect(kickGain);
      kickGain.connect(this.bgmVolume!);
      kickOsc.start(time);
      kickOsc.stop(time + 0.12);
    }

    // 1.5 Hi-Hats (Intense ts-ts-ts-ts on offbeats)
    if (this.isBossMode) {
      if (step % 2 === 1) {
        this.playBgmHiHat(time);
      }
    } else {
      if (step % 4 === 2) {
        this.playBgmHiHat(time);
      }
    }

    // 2. Snare Drum (Step 4, 12, 20, 28 on backbeats)
    if ((step - 4) % 8 === 0 && this.noiseBuffer) {
      const snareSource = this.ctx.createBufferSource();
      snareSource.buffer = this.noiseBuffer;
      const snareFilter = this.ctx.createBiquadFilter();
      snareFilter.type = 'bandpass';
      snareFilter.frequency.setValueAtTime(1000, time);
      const snareGain = this.ctx.createGain();
      snareGain.gain.setValueAtTime(0.12, time);
      snareGain.gain.exponentialRampToValueAtTime(0.01, time + 0.15);
      snareSource.connect(snareFilter);
      snareFilter.connect(snareGain);
      snareGain.connect(this.bgmVolume!);
      snareSource.start(time);
      snareSource.stop(time + 0.15);
    }

    // 3. Synth Bass (driving constant 8th notes normal, 16th notes galloping boss)
    const baseTrigger = this.isBossMode ? (step % 1 === 0) : (step % 2 === 0);
    if (baseTrigger) {
      const bassOsc = this.ctx.createOscillator();
      const bassGain = this.ctx.createGain();
      bassOsc.type = 'sawtooth';
      
      let freqValue = rootFreq;
      if (this.isBossMode) {
        // Dynamic galloping techno bass pattern
        if (step % 4 === 1) freqValue *= 1.25; // third shift
        if (step % 4 === 2) freqValue *= 1.5;  // fifth shift
        if (step % 4 === 3) freqValue *= 2.0;  // octave hop
      } else {
        if (step % 8 === 2) freqValue *= 1.5; // fifth
        if (step % 8 === 6) freqValue *= 1.25; // third
      }

      bassOsc.frequency.setValueAtTime(freqValue, time);

      // Low-pass filter for beefy bass sound
      const bassFilter = this.ctx.createBiquadFilter();
      bassFilter.type = 'lowpass';
      bassFilter.frequency.setValueAtTime(this.isBossMode ? 450 : 350, time);

      bassGain.gain.setValueAtTime(this.isBossMode ? 0.08 : 0.12, time);
      bassGain.gain.exponentialRampToValueAtTime(0.001, time + (this.isBossMode ? 0.08 : 0.15));

      bassOsc.connect(bassFilter);
      bassFilter.connect(bassGain);
      bassGain.connect(this.bgmVolume!);

      bassOsc.start(time);
      bassOsc.stop(time + (this.isBossMode ? 0.08 : 0.15));
    }

    // 4. Synth Melody Lead (Melodic arpeggio rolls, acid sawtooth with filter on boss)
    const chordNotes = chords[currentChordIdx];
    let noteSelected = chordNotes[step % 3]; // Arpeggiate chord notes
    if (step % 8 === 7) noteSelected *= 2; // Jump up octave at end of subphrase
    
    // Play melody on specific steps
    const activeSteps = this.isBossMode 
      ? [0, 1, 2, 4, 5, 6, 8, 9, 10, 12, 13, 14, 16, 17, 18, 20, 21, 22, 24, 25, 26, 28, 29, 30]
      : [0, 2, 3, 5, 8, 10, 11, 13, 16, 18, 19, 21, 24, 26, 27, 29, 31];
    
    if (activeSteps.includes(step)) {
      const leadOsc = this.ctx.createOscillator();
      const leadGain = this.ctx.createGain();
      leadOsc.type = this.isBossMode ? 'sawtooth' : 'triangle';
      
      // High pitched sweet melodies
      leadOsc.frequency.setValueAtTime(noteSelected * 2, time);
      
      let finalConnect: AudioNode = leadGain;
      if (this.isBossMode) {
        // Awesome laser sweep acid peaking filter
        const leadFilter = this.ctx.createBiquadFilter();
        leadFilter.type = 'peaking';
        leadFilter.frequency.setValueAtTime(1100 + Math.sin(step * 0.8) * 600, time);
        leadOsc.connect(leadFilter);
        leadFilter.connect(leadGain);
        finalConnect = leadGain;
      } else {
        leadOsc.connect(leadGain);
      }

      leadGain.gain.setValueAtTime(0, time);
      leadGain.gain.linearRampToValueAtTime(this.isBossMode ? 0.035 : 0.07, time + 0.02);
      leadGain.gain.exponentialRampToValueAtTime(0.001, time + (this.isBossMode ? 0.12 : 0.18));

      finalConnect.connect(this.bgmVolume!);

      leadOsc.start(time);
      leadOsc.stop(time + (this.isBossMode ? 0.12 : 0.18));
    }
  }
}

export const sfx = new SoundSystem();
export default sfx;
