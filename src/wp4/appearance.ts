export type DisplayMode = "light" | "dark";
export type ModeColors = { accent: string; background: string; panel: string; text: string };
export type Appearance = { mode: DisplayMode; light: ModeColors; dark: ModeColors };
export const APPEARANCE_KEY = "wonderland-project-4:appearance:v1";
export const PROFILE_KEY = "wonderland-project-4:profile:v1";
function appearanceKey(profileId = "") { return profileId ? `${APPEARANCE_KEY}:${encodeURIComponent(profileId)}` : APPEARANCE_KEY; }
export function loadProfileId(): string {
  try { return window.localStorage.getItem(PROFILE_KEY) || ""; } catch { return ""; }
}
export function saveProfileId(profileId: string): string | null {
  try { window.localStorage.setItem(PROFILE_KEY,profileId); return null; }
  catch { return "Your selected profile could not be saved on this browser."; }
}
export const DEFAULT_COLORS: Record<DisplayMode, ModeColors> = {
  light: { accent: "#80553a", background: "#484d3f", panel: "#ece1c5", text: "#34382b" },
  dark: { accent: "#d6b08a", background: "#121711", panel: "#272b21", text: "#e8e1c9" },
};
export function normalizeAppearance(raw?: Partial<Appearance> | null): Appearance {
  const colors = (mode: DisplayMode) => Object.fromEntries(Object.entries(DEFAULT_COLORS[mode]).map(([key, fallback]) => {
    const value = raw?.[mode]?.[key as keyof ModeColors];
    return [key, typeof value === "string" && /^#[a-f\d]{6}$/i.test(value) ? value : fallback];
  })) as ModeColors;
  return { mode: raw?.mode === "dark" ? "dark" : "light", light: colors("light"), dark: colors("dark") };
}
export function loadAppearance(profileId = ""): Appearance {
  try { return normalizeAppearance(JSON.parse(window.localStorage.getItem(appearanceKey(profileId)) || "null")); }
  catch { return normalizeAppearance(); }
}
export function saveAppearance(appearance: Appearance, profileId = ""): string | null {
  try { window.localStorage.setItem(appearanceKey(profileId), JSON.stringify(appearance)); return null; }
  catch { return "Your display settings could not be saved. They will last until you leave this page."; }
}
export function contrastText(hex: string): string {
  const channels = [1, 3, 5].map(offset => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
  });
  const luminance = channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
  return luminance > .179 ? "#152019" : "#ffffff";
}
export function applyAppearance(appearance: Appearance): void {
  const root = document.documentElement;
  root.dataset.wp4Mode = appearance.mode;
  root.style.colorScheme = appearance.mode;
  const colors = appearance[appearance.mode];
  for (const [key, value] of Object.entries(colors)) root.style.setProperty(`--wp-user-${key}`, value);
  root.style.setProperty("--wp-user-accent-text", contrastText(colors.accent));
  root.style.setProperty("--wp-outer-text", contrastText(colors.background));
}
