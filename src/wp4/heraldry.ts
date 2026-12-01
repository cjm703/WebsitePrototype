export const heraldicMarks = [
  ["blossom", "Blackthorn blossom"],
  ["leaf", "Leaf"],
  ["feather", "Feather"],
  ["key", "Key"],
  ["star", "Star"],
  ["lantern", "Lantern"],
] as const;

export const arcadeMarks = [["moth", "Moth"], ["moon", "Crescent moon"], ["crown", "Crown"], ["laurels", "Laurels"]] as const;

export type HeraldicMarkId = (typeof heraldicMarks)[number][0] | (typeof arcadeMarks)[number][0];

export function isHeraldicMark(value: unknown): value is HeraldicMarkId {
  return [...heraldicMarks, ...arcadeMarks].some(([id]) => id === value);
}
