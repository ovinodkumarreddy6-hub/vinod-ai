import type { MusicPresetId } from "../types/editor";

interface PresetDefinition {
  id: Exclude<MusicPresetId, "none">;
  label: string;
  mood: string;
  bpm: number;
  chords: number[][];
  waveform: "sine" | "triangle" | "sawtooth";
  cutoffHz: number;
}

export const MUSIC_PRESETS: PresetDefinition[] = [
  {
    id: "lofi",
    label: "Lo-fi Chill",
    mood: "Warm Rhodes chords & mellow groove",
    bpm: 76,
    chords: [
      [261.63, 329.63, 392.0, 493.88], // Cmaj7
      [220.0, 261.63, 329.63, 392.0], // Am7
      [174.61, 220.0, 261.63, 329.63], // Fmaj7
      [196.0, 246.94, 293.66, 349.23], // G7
    ],
    waveform: "triangle",
    cutoffHz: 1100,
  },
  {
    id: "corporate",
    label: "Corporate Clean",
    mood: "Crisp uplifting plucks & steady pulse",
    bpm: 112,
    chords: [
      [293.66, 369.99, 440.0], // D
      [246.94, 293.66, 369.99], // Bm
      [196.0, 246.94, 293.66], // G
      [220.0, 277.18, 329.63], // A
    ],
    waveform: "sine",
    cutoffHz: 2200,
  },
  {
    id: "epic",
    label: "Epic Cinema",
    mood: "Deep sub brass pads & dramatic tension",
    bpm: 84,
    chords: [
      [130.81, 196.0, 261.63, 311.13], // Cm
      [103.83, 155.56, 207.65, 261.63], // Ab
      [116.54, 174.61, 233.08, 293.66], // Bb
      [98.0, 146.83, 196.0, 246.94], // G
    ],
    waveform: "sawtooth",
    cutoffHz: 750,
  },
  {
    id: "upbeat",
    label: "Upbeat Drive",
    mood: "Energetic synth chords for reels & shorts",
    bpm: 124,
    chords: [
      [329.63, 415.3, 493.88], // E
      [246.94, 311.13, 369.99], // B
      [277.18, 329.63, 415.3], // C#m
      [220.0, 277.18, 329.63], // A
    ],
    waveform: "triangle",
    cutoffHz: 2600,
  },
];

class StudioAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseFilter: BiquadFilterNode | null = null;
  private streamDest: MediaStreamAudioDestinationNode | null = null;
  private loopTimer: number | null = null;
  private activePreset: MusicPresetId = "none";
  private chordStep = 0;

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.noiseFilter = this.ctx.createBiquadFilter();
      this.noiseFilter.type = "lowpass";
      this.noiseFilter.frequency.value = 18000;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.8;

      this.streamDest = this.ctx.createMediaStreamDestination();
      this.noiseFilter.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
      this.masterGain.connect(this.streamDest);
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public getExportAudioStream(): MediaStream | null {
    this.ensureContext();
    return this.streamDest?.stream ?? null;
  }

  public setMasterVolume(volume: number, muted: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    this.masterGain.gain.setTargetAtTime(muted ? 0 : Math.max(0, Math.min(1, volume)), ctx.currentTime, 0.03);
  }

  public setNoiseReduction(enabled: boolean, strength: number): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseFilter) return;
    // Map strength (0-100) to high-frequency hiss & hum cut
    const cutoff = enabled ? Math.max(1800, 14000 - strength * 115) : 18000;
    this.noiseFilter.frequency.setTargetAtTime(cutoff, ctx.currentTime, 0.04);
  }

  public startMusic(presetId: MusicPresetId, volume = 0.35): void {
    if (presetId === "none") {
      this.stopMusic();
      return;
    }
    if (this.activePreset === presetId && this.loopTimer !== null) {
      return;
    }
    this.stopMusic();
    const preset = MUSIC_PRESETS.find((p) => p.id === presetId);
    const ctx = this.ensureContext();
    if (!preset || !ctx || !this.noiseFilter) return;

    this.activePreset = presetId;
    this.chordStep = 0;

    const beatMs = (60 / preset.bpm) * 1000 * 2; // 2 beats per chord
    const playChord = () => {
      if (!this.ctx || !this.noiseFilter || this.activePreset !== presetId) return;
      const now = this.ctx.currentTime;
      const chord = preset.chords[this.chordStep % preset.chords.length];
      this.chordStep += 1;

      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = preset.cutoffHz;
      filter.connect(this.noiseFilter);

      chord.forEach((freq, idx) => {
        if (!this.ctx) return;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = preset.waveform;
        osc.frequency.setValueAtTime(freq, now + idx * 0.025);

        const peak = (volume * 0.14) / chord.length;
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(peak, now + 0.08);
        gain.gain.exponentialRampToValueAtTime(0.0005, now + beatMs / 1000 - 0.05);

        osc.connect(gain);
        gain.connect(filter);
        osc.start(now + idx * 0.025);
        osc.stop(now + beatMs / 1000);
      });
    };

    playChord();
    this.loopTimer = window.setInterval(playChord, beatMs);
  }

  public stopMusic(): void {
    if (this.loopTimer !== null) {
      window.clearInterval(this.loopTimer);
      this.loopTimer = null;
    }
    this.activePreset = "none";
  }

  public playSfx(kind: "whoosh" | "chime" | "snap", volume = 0.6): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseFilter) return;
    const now = ctx.currentTime;

    if (kind === "chime") {
      [587.33, 880, 1174.66].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + i * 0.06);
        g.gain.setValueAtTime(0.001, now + i * 0.06);
        g.gain.linearRampToValueAtTime(volume * 0.18, now + i * 0.06 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.06 + 0.55);
        osc.connect(g);
        g.connect(this.noiseFilter!);
        osc.start(now + i * 0.06);
        osc.stop(now + i * 0.06 + 0.6);
      });
    } else if (kind === "snap") {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(920, now);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.07);
      g.gain.setValueAtTime(volume * 0.3, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
      osc.connect(g);
      g.connect(this.noiseFilter!);
      osc.start(now);
      osc.stop(now + 0.09);
    } else {
      // Whoosh via filtered noise buffer
      const bufferSize = Math.floor(ctx.sampleRate * 0.45);
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(250, now);
      filter.frequency.exponentialRampToValueAtTime(2400, now + 0.2);
      filter.frequency.exponentialRampToValueAtTime(300, now + 0.45);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(volume * 0.28, now + 0.18);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);

      noise.connect(filter);
      filter.connect(g);
      g.connect(this.noiseFilter!);
      noise.start(now);
      noise.stop(now + 0.46);
    }
  }
}

export const audioEngine = new StudioAudioEngine();

export function speakText(params: {
  text: string;
  voiceURI?: string;
  lang?: string;
  pitch?: number;
  rate?: number;
  volume?: number;
  onEnd?: () => void;
}): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  if (!params.text.trim()) return;

  const utterance = new SpeechSynthesisUtterance(params.text);
  const voices = window.speechSynthesis.getVoices();
  if (params.voiceURI) {
    const match = voices.find((v) => v.voiceURI === params.voiceURI);
    if (match) utterance.voice = match;
  }
  if (params.lang) utterance.lang = params.lang;
  utterance.pitch = params.pitch ?? 1;
  utterance.rate = params.rate ?? 1;
  utterance.volume = params.volume ?? 1;
  if (params.onEnd) utterance.onend = params.onEnd;
  window.speechSynthesis.speak(utterance);
}

export function stopSpeech(): void {
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}
