import { getVariantById, playCustomSound } from "../lib/sound-synth";
import type { CustomSoundParams, SoundSlot } from "../lib/sound-definition";
import { normalizeSoundSettings, type SoundSettings } from "./customization-model";

export function previewSoundChoice(settings: SoundSettings, slot: SoundSlot, diceCount = 3) {
  const id = settings.selected[slot];
  const sound = settings.custom.find(sound => sound.id === id && sound.slot === slot);
  if (sound) return previewCustomSound(sound, settings.volume);
  const variant = getVariantById(id);
  if (variant?.slot !== slot || typeof AudioContext === "undefined") return false;
  try {
    variant.play(settings.volume, diceCount);
    return true;
  } catch { return false; }
}

export function previewCustomSound(sound: CustomSoundParams, volume: number) {
  if (typeof AudioContext === "undefined") return false;
  try {
    playCustomSound(sound, volume);
    return true;
  } catch { return false; }
}

export function playWP4Sound(raw: unknown, slot: SoundSlot, diceCount = 1) {
  const settings = normalizeSoundSettings(raw);
  if (settings.enabled && settings.volume > 0) previewSoundChoice(settings, slot, diceCount);
}
