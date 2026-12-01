export type DisplayMode = "light" | "dark";
export const THEME_LABELS = {
  accent: "Accent", heading: "Headings", "button-text": "Button text", button: "Button background", background: "Page background",
  text: "Body text", label: "Label text",
  panel: "Panel background", border: "Panel borders", toolbar: "Toolbar background", input: "Input background",
  card: "Card background", divider: "Dividers", tag: "Tag background", "tag-text": "Tag text",
  healthy: "Healthy HP", warning: "Low HP", critical: "Critical HP", common: "Common rarity", uncommon: "Uncommon rarity", rare: "Rare rarity",
} as const;
export type ThemeColor = keyof typeof THEME_LABELS;
type BaseColor = "accent" | "background" | "panel" | "text";
export type ModeColors = Record<BaseColor, string> & Partial<Record<Exclude<ThemeColor, BaseColor>, string>>;
export type Appearance = { mode: DisplayMode; light: ModeColors; dark: ModeColors };
export const THEME_GROUPS: { label: string; keys: ThemeColor[] }[] = [
  { label: "General", keys: ["accent", "heading", "button-text", "button", "background"] },
  { label: "Text", keys: ["text", "label"] },
  { label: "Panels and layout", keys: ["panel", "border", "toolbar", "input", "card", "divider", "tag", "tag-text"] },
  { label: "Gameplay", keys: ["healthy", "warning", "critical", "common", "uncommon", "rare"] },
];
const themeKeys = Object.keys(THEME_LABELS) as ThemeColor[];
const solidPattern = /^#[a-f\d]{6}$/i;
const gradientKeys = new Set<ThemeColor>(["background", "panel", "button", "toolbar", "input", "card", "tag"]);
export const GRADIENT_DIRECTIONS = [
  ["90deg", "Left to right"], ["180deg", "Top to bottom"], ["135deg", "Downward diagonal"],
  ["45deg", "Upward diagonal"], ["0deg", "Bottom to top"], ["270deg", "Right to left"],
] as const;
export const MAX_GRADIENT_COLORS = 5;

export const APPEARANCE_KEY = "wonderland-project-4:appearance:v1";
export const DEFAULT_COLORS: Record<DisplayMode, ModeColors> = {
  light: { accent: "#80553a", background: "#484d3f", panel: "#ece1c5", text: "#34382b" },
  dark: { accent: "#d6b08a", background: "#121711", panel: "#272b21", text: "#e8e1c9" },
};

export function solidColor(value: unknown): string | undefined {
  return typeof value === "string" && solidPattern.test(value) ? value.toLowerCase() : undefined;
}

export function themeGradient(value: string) {
  if (value.length > 100 || !value.startsWith("linear-gradient(") || !value.endsWith(")")) return null;
  const [direction, ...colors] = value.slice(16, -1).split(",").map(part => part.trim());
  return GRADIENT_DIRECTIONS.some(([angle]) => angle === direction) &&
    colors.length >= 2 && colors.length <= MAX_GRADIENT_COLORS && colors.every(solidColor) ?
    { direction, colors: colors.map(color => color.toLowerCase()) } : null;
}

export function buildThemeGradient(direction: string, colors: string[]) {
  return `linear-gradient(${direction}, ${colors.join(", ")})`;
}

export function supportsGradient(key: ThemeColor) { return gradientKeys.has(key); }

export function firstThemeColor(value: string) {
  return themeGradient(value)?.colors[0] ?? value;
}

function normalizeColors(raw: unknown, mode: DisplayMode): ModeColors {
  const colors = { ...DEFAULT_COLORS[mode] };
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return colors;
  for (const key of themeKeys) {
    const input = (raw as Record<string, unknown>)[key];
    const solid = solidColor(input);
    if (solid) colors[key] = solid;
    else if (supportsGradient(key) && typeof input === "string") {
      const gradient = themeGradient(input);
      if (gradient) colors[key] = buildThemeGradient(gradient.direction, gradient.colors);
    }
  }
  return colors;
}

export function normalizeAppearance(raw?: unknown): Appearance {
  const input = raw && typeof raw === "object" ? raw as Partial<Appearance> : {};
  return { mode: input.mode === "dark" ? "dark" : "light", light: normalizeColors(input.light, "light"), dark: normalizeColors(input.dark, "dark") };
}

export function contrastText(hex: string): string {
  const channels = [1, 3, 5].map(offset => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
  });
  const luminance = channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
  return luminance > .179 ? "#152019" : "#ffffff";
}

function mixColor(front: string, back: string, weight: number) {
  const value = [1, 3, 5].map(index => {
    const channel = parseInt(front.slice(index, index + 2), 16) * weight +
      parseInt(back.slice(index, index + 2), 16) * (1 - weight);
    return Math.round(channel).toString(16).padStart(2, "0");
  });
  return `#${value.join("")}`;
}

export function initialThemeGradient(color: string, mode: DisplayMode) {
  const shade = mode === "light" ? "#152019" : "#e8e1c9";
  return buildThemeGradient("90deg", [color, mixColor(color, shade, .8)]);
}

export function themeDefaults(colors: ModeColors, mode: DisplayMode): Record<ThemeColor, string> {
  const panel = firstThemeColor(colors.panel);
  const surface = mixColor(panel, colors.text, .91);
  const label = mixColor(colors.text, panel, .75);
  const border = mixColor(colors.text, panel, .30);
  return {
    ...DEFAULT_COLORS[mode],
    heading: colors.text, "button-text": contrastText(firstThemeColor(colors.button ?? colors.accent)), button: colors.accent,
    label, border, toolbar: firstThemeColor(colors.background), input: surface, card: panel,
    divider: colors.border ?? border, tag: surface, "tag-text": colors.label ?? label,
    healthy: colors.text, warning: colors.text, critical: colors.text,
    common: colors.label ?? label, uncommon: colors.label ?? label, rare: colors.label ?? label,
  };
}

export function resetThemeColor(colors: ModeColors, mode: DisplayMode, key: ThemeColor): ModeColors {
  const next = { ...colors };
  const fallback = DEFAULT_COLORS[mode][key];
  if (fallback) next[key] = fallback;
  else delete next[key];
  return next;
}

export function healthTone(hp: number, maximum: number) {
  return hp <= maximum / 4 ? "critical" : hp <= maximum / 2 ? "warning" : "healthy";
}

export function rarityTone(label: string) {
  const value = label.toLowerCase().trim();
  if (value === "common" || value === "uncommon") return value;
  if (value === "rare" || value === "very rare" || value === "legendary") return "rare";
}

export function applyAppearance(appearance: Appearance): void {
  const root = document.documentElement;
  root.dataset.wp4Mode = appearance.mode;
  root.style.colorScheme = appearance.mode;
  const colors = appearance[appearance.mode];
  const base = { accent: colors.accent, background: colors.background, panel: colors.panel, text: colors.text };
  for (const [key, value] of Object.entries(base)) root.style.setProperty(`--wp-user-${key}`, firstThemeColor(value));
  const overrides: ThemeColor[] = [];
  for (const key of themeKeys) {
    const value = colors[key];
    if (value === undefined) {
      root.style.removeProperty(`--wp-theme-${key}`);
      if (supportsGradient(key)) root.style.removeProperty(`--wp-theme-${key}-solid`);
    } else {
      root.style.setProperty(`--wp-theme-${key}`, value);
      if (supportsGradient(key)) root.style.setProperty(`--wp-theme-${key}-solid`, firstThemeColor(value));
    }
    if (value !== undefined && !(key in base)) overrides.push(key);
  }
  root.dataset.wp4Theme = overrides.join(" ");
  root.style.setProperty("--wp-user-accent-text", contrastText(colors.accent));
  root.style.setProperty("--wp-outer-text", contrastText(firstThemeColor(colors.background)));
  root.style.setProperty("--wp-toolbar-ink", contrastText(firstThemeColor(colors.toolbar ?? colors.background)));
  const button = firstThemeColor(colors.button ?? colors.accent);
  root.style.setProperty("--wp-button-edge", button);
  root.style.setProperty("--wp-button-ink", contrastText(button));
}
