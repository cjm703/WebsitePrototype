import { defaultCustomParams, type CustomSoundParams, type SoundSlot } from "../lib/sound-definition.ts";
import { arcadeProducts } from "./arcade-model.ts";
import { solidColor } from "./appearance.ts";
import { isHeraldicMark, type HeraldicMarkId } from "./heraldry.ts";

export const MAX_SAVED_COLORS = 32;
export const MAX_CUSTOM_SOUNDS = 12;

export function savedColors(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.slice(0, MAX_SAVED_COLORS).map(solidColor).filter((color): color is string => Boolean(color)))];
}

export type ProfileDecoration = { picture?: string; mark?: HeraldicMarkId | null };

export function profileDecoration(value: unknown): ProfileDecoration {
  const raw = asRecord(value);
  const decoration: ProfileDecoration = {};
  const picture = raw.picture;
  if (typeof picture === "string" && picture.length <= 65_536 && /^data:image\/jpeg;base64,\/9j\/[a-z\d+/]+={0,2}$/i.test(picture)) {
    decoration.picture = picture;
  }
  if (raw.mark === null || isHeraldicMark(raw.mark)) decoration.mark = raw.mark;
  return decoration;
}

export const SOUND_EVENTS = {
  navClick: { label: "Page navigation", options: ["nav-default", "nav-none", "nav-typewriter", "nav-crystal"] },
  tabClick: { label: "Tab switch", options: ["tab-default", "tab-none", "tab-harp", "tab-mechanical"] },
  diceRoll: { label: "Dice roll", options: ["dice-default", "dice-none", "dice-wooden", "dice-metal", "dice-arcane"] },
  successChime: { label: "Success chime", options: ["chime-default", "chime-none", "chime-fanfare", "chime-sparkle", "chime-gong"] },
} satisfies Record<SoundSlot, { label: string; options: string[] }>;
export const SOUND_SLOTS = Object.keys(SOUND_EVENTS) as SoundSlot[];

export const SOUND_NUMBERS = {
  startFreq: ["Start pitch (Hz)", 20, 8000, 1],
  endFreq: ["End pitch (Hz)", 20, 8000, 1],
  duration: ["Duration (seconds)", .02, .8, .01],
  volume: ["Level (%)", 0, 100, 1],
  noteCount: ["Notes", 1, 8, 1],
  noteSpacing: ["Note spacing (seconds)", .01, .5, .01],
  attack: ["Attack (seconds)", 0, .5, .01],
  filterFreq: ["Filter cutoff (Hz)", 20, 18000, 1],
  filterQ: ["Filter resonance", .1, 20, .1],
  noiseAmount: ["Noise (%)", 0, 100, 1],
  noiseFilterFreq: ["Noise cutoff (Hz)", 20, 18000, 1],
  sweepAmount: ["Pitch sweep (Hz)", 0, 4000, 1],
  detune: ["Detune (cents)", -1200, 1200, 1],
  echoDelay: ["Echo delay (seconds)", .01, .5, .01],
  echoDecay: ["Echo feedback", 0, .8, .01],
  secondFreqOffset: ["Second voice (semitones)", -12, 12, 1],
} as const;
export type SoundNumber = keyof typeof SOUND_NUMBERS;
export const SOUND_CHOICES = {
  waveform: ["Waveform", ["sine", "triangle", "square", "sawtooth"]],
  decay: ["Decay", ["exponential", "linear", "sharp"]],
  filterType: ["Filter", ["none", "lowpass", "highpass", "bandpass"]],
  pitchSweep: ["Pitch movement", ["none", "up", "down", "wobble"]],
  noteDirection: ["Note order", ["ascending", "descending", "random", "alternating"]],
  secondWaveform: ["Second waveform", ["none", "sine", "triangle", "square", "sawtooth"]],
} as const;
export type SoundChoice = keyof typeof SOUND_CHOICES;

export type SoundSettings = {
  enabled: boolean;
  volume: number;
  selected: Record<SoundSlot, string>;
  custom: CustomSoundParams[];
};

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function bounded(value: unknown, min: number, max: number, fallback: number) {
  return typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

function choice<T extends string>(options: readonly T[], value: unknown, fallback: T): T {
  return options.find(option => option === value) ?? fallback;
}

export function normalizeCustomSound(value: unknown): CustomSoundParams | null {
  const raw = asRecord(value);
  const slot = SOUND_SLOTS.find(slot => slot === raw.slot);
  const name = typeof raw.name === "string" ? raw.name.trim().slice(0, 60) : "";
  if (!slot || !name || typeof raw.id !== "string" || !/^wp4-sound-[\da-f-]{36}$/.test(raw.id)) return null;
  const defaults = defaultCustomParams(slot);
  const sound: CustomSoundParams = {
    ...defaults, id: raw.id, name,
    waveform: choice(SOUND_CHOICES.waveform[1], raw.waveform, "sine"),
    decay: choice(SOUND_CHOICES.decay[1], raw.decay, defaults.decay),
    filterType: choice(SOUND_CHOICES.filterType[1], raw.filterType, defaults.filterType),
    pitchSweep: choice(SOUND_CHOICES.pitchSweep[1], raw.pitchSweep, defaults.pitchSweep),
    noteDirection: choice(SOUND_CHOICES.noteDirection[1], raw.noteDirection, defaults.noteDirection),
    secondWaveform: choice(SOUND_CHOICES.secondWaveform[1], raw.secondWaveform, "none"),
    echo: raw.echo === true,
    limiter: raw.limiter !== false,
  };
  for (const key of Object.keys(SOUND_NUMBERS) as SoundNumber[]) {
    const [, min, max] = SOUND_NUMBERS[key];
    sound[key] = bounded(raw[key], min, max, defaults[key]);
  }
  sound.noteCount = Math.round(sound.noteCount);
  return sound;
}

export function normalizeSoundSettings(value: unknown): SoundSettings {
  const raw = asRecord(value);
  const selectedInput = asRecord(raw.selected);
  const ids = new Set<string>();
  const custom = Array.isArray(raw.custom) ? raw.custom.slice(0, MAX_CUSTOM_SOUNDS).flatMap(value => {
    const sound = normalizeCustomSound(value);
    if (!sound || ids.has(sound.id)) return [];
    ids.add(sound.id);
    return [sound];
  }) : [];
  const selected = Object.fromEntries(SOUND_SLOTS.map(slot => {
    const id = selectedInput[slot];
    const options = SOUND_EVENTS[slot].options;
    const fromShop = arcadeProducts.some(item => item.type === "Sounds" && item.slot === slot && item.sound === id);
    return [slot, (typeof id === "string" && (options.includes(id) || fromShop || custom.some(sound => sound.id === id && sound.slot === slot))) ?
      id : options[0]];
  })) as Record<SoundSlot, string>;
  return { enabled: raw.enabled === true, volume: bounded(raw.volume, 0, 1, .18), selected, custom };
}
