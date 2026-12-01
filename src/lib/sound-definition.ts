export type SoundSlot = "navClick" | "tabClick" | "diceRoll" | "successChime";

export type DecayCurve = "exponential" | "linear" | "sharp";
export type FilterKind = "none" | "lowpass" | "highpass" | "bandpass";
export type PitchSweep = "none" | "up" | "down" | "wobble";
export type NoteDirection = "ascending" | "descending" | "random" | "alternating";
type SoundWaveform = "sine" | "triangle" | "square" | "sawtooth" | "custom";

export interface CustomSoundParams {
  id: string;
  slot: SoundSlot;
  name: string;
  waveform: SoundWaveform;
  startFreq: number;
  endFreq: number;
  duration: number;
  volume: number;
  noteCount: number;
  noteSpacing: number;
  attack: number;
  decay: DecayCurve;
  filterType: FilterKind;
  filterFreq: number;
  filterQ: number;
  noiseAmount: number;
  noiseFilterFreq: number;
  pitchSweep: PitchSweep;
  sweepAmount: number;
  detune: number;
  echo: boolean;
  echoDelay: number;
  echoDecay: number;
  noteDirection: NoteDirection;
  secondWaveform: "none" | SoundWaveform;
  secondFreqOffset: number;
  limiter: boolean;
}

export function defaultCustomParams(slot: SoundSlot): Omit<CustomSoundParams, "id" | "name"> {
  return {
    slot,
    waveform: "sine",
    startFreq: 440,
    endFreq: 880,
    duration: 0.12,
    volume: 60,
    noteCount: 1,
    noteSpacing: 0.06,
    attack: 0,
    decay: "exponential",
    filterType: "none",
    filterFreq: 2000,
    filterQ: 1,
    noiseAmount: 0,
    noiseFilterFreq: 4000,
    pitchSweep: "none",
    sweepAmount: 200,
    detune: 0,
    echo: false,
    echoDelay: 0.12,
    echoDecay: 0.35,
    noteDirection: "ascending",
    secondWaveform: "none",
    secondFreqOffset: 0,
    limiter: true,
  };
}

export const CUSTOM_PRESETS: { label: string; emoji: string; apply: Partial<CustomSoundParams> }[] = [
  { label: "Blip", emoji: "\u25CF", apply: { waveform: "sine", startFreq: 1200, endFreq: 1600, duration: 0.04, noteCount: 1, decay: "exponential", volume: 70 } },
  { label: "Chime", emoji: "\u2727", apply: { waveform: "sine", startFreq: 523, endFreq: 1047, duration: 0.18, noteCount: 3, noteSpacing: 0.08, noteDirection: "ascending", volume: 55 } },
  { label: "Click", emoji: "\u25AA", apply: { waveform: "square", startFreq: 300, endFreq: 80, duration: 0.03, noteCount: 1, decay: "sharp", volume: 75 } },
  { label: "Whoosh", emoji: "~", apply: { waveform: "sawtooth", startFreq: 200, endFreq: 2000, duration: 0.15, noteCount: 1, filterType: "bandpass", filterFreq: 1500, filterQ: 3, noiseAmount: 60, volume: 50 } },
  { label: "Crunch", emoji: "\u26A1", apply: { waveform: "square", startFreq: 100, endFreq: 50, duration: 0.05, noteCount: 2, noteSpacing: 0.02, noiseAmount: 45, noiseFilterFreq: 6000, decay: "sharp", volume: 70 } },
  { label: "Bell", emoji: "\uD83D\uDD14", apply: { waveform: "sine", startFreq: 880, endFreq: 860, duration: 0.3, noteCount: 1, detune: 12, secondWaveform: "sine", secondFreqOffset: 5, volume: 50 } },
  { label: "Zap", emoji: "\u21AF", apply: { waveform: "sawtooth", startFreq: 3000, endFreq: 100, duration: 0.08, noteCount: 1, decay: "exponential", volume: 65 } },
  { label: "Sparkle", emoji: "\u2726", apply: { waveform: "sine", startFreq: 2000, endFreq: 4000, duration: 0.12, noteCount: 5, noteSpacing: 0.04, noteDirection: "random", detune: 20, volume: 45 } },
  { label: "Drum", emoji: "\u25C9", apply: { waveform: "sine", startFreq: 180, endFreq: 40, duration: 0.08, noteCount: 1, noiseAmount: 50, noiseFilterFreq: 3000, decay: "exponential", volume: 80 } },
  { label: "Echo Ping", emoji: "\u25CC", apply: { waveform: "sine", startFreq: 1000, endFreq: 1200, duration: 0.1, noteCount: 1, echo: true, echoDelay: 0.1, echoDecay: 0.4, volume: 55 } },
  { label: "Warble", emoji: "\u2248", apply: { waveform: "triangle", startFreq: 600, endFreq: 800, duration: 0.2, noteCount: 1, pitchSweep: "wobble", sweepAmount: 150, volume: 55 } },
  { label: "Siren", emoji: "\u26A0", apply: { waveform: "square", startFreq: 400, endFreq: 1200, duration: 0.25, noteCount: 2, noteSpacing: 0.06, pitchSweep: "up", sweepAmount: 400, noteDirection: "alternating", volume: 50, filterType: "lowpass", filterFreq: 3000, filterQ: 1 } },
];
