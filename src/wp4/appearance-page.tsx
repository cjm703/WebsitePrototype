import { useEffect, useState, type CSSProperties } from "react";
import { Link } from "react-router";
import { ArrowRight, Check, Moon, Plus, RotateCcw, Sun, X } from "lucide-react";
import { buildThemeGradient, contrastText, DEFAULT_COLORS, firstThemeColor, GRADIENT_DIRECTIONS, initialThemeGradient, MAX_GRADIENT_COLORS, resetThemeColor,
  solidColor, supportsGradient, THEME_GROUPS, THEME_LABELS, themeDefaults, themeGradient, type Appearance, type DisplayMode, type ModeColors, type ThemeColor,
} from "./appearance";
import { MAX_SAVED_COLORS } from "./customization-model";
import { PROFILE_SUBTITLE_LIMIT, profileSubtitle } from "./model";
import { Action, EditorDialog, Panel, type PageProps } from "./ui";
import { FilterSelect, SubTabs } from "./workspace";

type Palette = { name: string; colors: Record<DisplayMode, ModeColors> };
const presets: Palette[] = [
  { name: "Blackthorn", colors: DEFAULT_COLORS },
  { name: "Indigo", colors: {
    light: { accent: "#604c79", background: "#28384e", panel: "#f2e9d5", text: "#273747" },
    dark: { accent: "#e4c99a", background: "#161e32", panel: "#252e3c", text: "#f1ead9" },
  } },
  { name: "Oxblood", colors: {
    light: { accent: "#853e39", background: "#5a302e", panel: "#f4ead3", text: "#382c25" },
    dark: { accent: "#f1b4a7", background: "#251a1d", panel: "#322823", text: "#f0e4d0" },
  } },
];

const swatches = [
  ["Ink", "#34382b"], ["Parchment", "#ece1c5"], ["Moss", "#53634b"], ["Sage", "#a9b392"],
  ["Indigo", "#28384e"], ["Oxblood", "#853e39"], ["Brass", "#b8955e"], ["Plum", "#604c79"],
];

export function ProfileSubtitleSettings({ campaign, update, profileId }: PageProps & { profileId: string }) {
  const [editing, setEditing] = useState(false);
  const isDM = profileId === "dm";
  const character = campaign.characters.find(row => row.id === profileId);
  if (!isDM && !character) return null;
  const subtitle = isDM ? campaign.dmProfileSubtitle : character?.profileSubtitle;

  return <>
    <Panel title="Profile" actions={<Action secondary onClick={() => setEditing(true)}>Edit login subtitle</Action>}>
      <p className="wp-preserve-text">{profileSubtitle(campaign, profileId)}</p>
    </Panel>
    {editing && <EditorDialog title="Edit login subtitle" record={{ subtitle }} fields={[
      { key: "subtitle", label: "Login subtitle", maxLength: PROFILE_SUBTITLE_LIMIT, help: "Leave blank to use the default." },
    ]} close={() => setEditing(false)} save={({ subtitle }) => {
      const value = subtitle || undefined;
      update(state => isDM ? { ...state, dmProfileSubtitle: value } : {
        ...state, characters: state.characters.map(row => row.id === profileId ? { ...row, profileSubtitle: value } : row),
      });
    }}/>}
  </>;
}

export function AppearanceSettings({ appearance, change, profileName, profileLink = true, collection = [], saveColor,
  arcadeColors = [], arcadePalettes = [],
}: {
  appearance: Appearance; change: (value: Appearance) => void; profileName: string; profileLink?: boolean;
  collection?: string[]; saveColor?: (color: string) => void;
  arcadeColors?: [string, string][]; arcadePalettes?: Palette[];
}) {
  const [groupIndex, setGroupIndex] = useState(0);
  const [element, setElement] = useState<ThemeColor>("accent");
  const [stop, setStop] = useState(0);
  const mode = appearance.mode;
  const colors = appearance[mode];
  const group = THEME_GROUPS[groupIndex];
  const value = colors[element] ?? themeDefaults(colors, mode)[element];
  const gradient = themeGradient(value);
  const activeStop = gradient ? Math.min(stop, gradient.colors.length - 1) : 0;
  const solid = gradient?.colors[activeStop] ?? value;
  const setColors = (next: ModeColors) => change({ ...appearance, [mode]: next });
  const setColor = (paint: string) => setColors({ ...colors, [element]: paint });
  const saved = collection.includes(solid);
  return <div className="wp-appearance-settings">
    <div className="wp-appearance-profile">
      <p>Display settings for <strong>{profileName}</strong>.</p>
      {profileLink && <Link className="wp-inline-link" to="/">Change profile <ArrowRight size={14}/></Link>}
    </div>
    <div className="wp-mode-buttons" role="group" aria-label="Display mode">
      {(["light", "dark"] as const).map(option => <button type="button" key={option} aria-pressed={mode === option} onClick={() => { if (mode !== option) change({ ...appearance, mode: option }); }}>
        {option === "light" ? <Sun size={18} aria-hidden="true"/> : <Moon size={18} aria-hidden="true"/>}
        <span>{option === "light" ? "Light" : "Dark"}</span>{mode === option && <Check size={15} aria-hidden="true"/>}
      </button>)}
    </div>
    <p className="wp-help">Each mode saves its own colors.</p>
    <div className="wp-theme-layout">
      <div>
        <Panel title="Palettes">
          <div className="wp-theme-presets">{[...presets, ...arcadePalettes].map(preset => {
            const palette = preset.colors[mode];
            const selected = Object.entries(colors).length === 4 && Object.entries(palette).every(([key, color]) => colors[key as ThemeColor] === color);
            return <button type="button" key={preset.name} className="wp-button secondary wp-theme-preset" aria-pressed={selected}
              onClick={() => setColors({ ...palette })}>
              <span className="wp-palette-sample" aria-hidden="true">{[palette.background, palette.panel, palette.accent].map((color, index) =>
                <span key={index} style={{ background: color }}/>)}</span>{preset.name}
            </button>;
          })}</div>
        </Panel>
        <Panel title="Theme colors">
          <SubTabs label="Color categories" options={THEME_GROUPS.map(entry => entry.label)} value={group.label} onChange={label => {
            const index = THEME_GROUPS.findIndex(entry => entry.label === label);
            setGroupIndex(index);
            setElement(THEME_GROUPS[index].keys[0]);
            setStop(0);
          }}/>
          <FilterSelect label="Element" value={element} onChange={key => { setElement(key as ThemeColor); setStop(0); }}
            options={group.keys.map(key => ({ value: key, label: THEME_LABELS[key] }))}/>
          <ColorEditor key={element} element={element} mode={mode} value={value} change={setColor} activeStop={activeStop} selectStop={setStop}/>
          <ColorSwatches choices={[...swatches, ...arcadeColors, ...collection.map(color => [color.toUpperCase(), color])]} active={solid} choose={color => {
            setColor(gradient ? buildThemeGradient(gradient.direction, gradient.colors.map((stop, index) => index === activeStop ? color : stop)) : color);
          }}/>
          <div className="wp-compact-actions wp-theme-color-actions">
            <Action secondary onClick={() => setColors(resetThemeColor(colors, mode, element))}><RotateCcw size={14} aria-hidden="true"/>Reset color</Action>
            {saveColor && <Action secondary disabled={saved || collection.length >= MAX_SAVED_COLORS} onClick={() => saveColor(solid)}>{saved ? "Color saved" : "Save color"}</Action>}
          </div>
          <div className="wp-theme-reset"><Action secondary onClick={() => setColors({ ...DEFAULT_COLORS[mode] })}>Reset {mode} colors</Action></div>
        </Panel>
      </div>
      <Panel title="Preview" className="wp-theme-preview-panel"><ThemePreview mode={mode} colors={colors}/></Panel>
    </div>
  </div>;
}

function ColorEditor({ element, mode, value, change, activeStop, selectStop }: {
  element: ThemeColor; mode: DisplayMode; value: string; change: (color: string) => void; activeStop: number; selectStop: (index: number) => void;
}) {
  const gradient = themeGradient(value);
  const solid = firstThemeColor(value);
  const [hex, setHex] = useState(solid);
  useEffect(() => setHex(solid), [solid]);
  return <div className="wp-color-editor">
    {supportsGradient(element) && <FilterSelect label="Fill" value={gradient ? "gradient" : "solid"} options={[
      { value: "solid", label: "Solid" }, { value: "gradient", label: "Gradient" },
    ]} onChange={fill => {
      if (fill === "solid") change(solid);
      else if (!gradient) change(initialThemeGradient(solid, mode));
    }}/>}
    {gradient ? <>
      <FilterSelect label="Direction" value={gradient.direction} onChange={direction => change(buildThemeGradient(direction, gradient.colors))}
        options={GRADIENT_DIRECTIONS.map(([value, label]) => ({ value, label }))}/>
      <div className="wp-gradient-stops">{gradient.colors.map((color, index) => <div key={index} className="wp-gradient-stop" data-active={activeStop === index}>
        <label><span>Color {index + 1}</span><input type="color" aria-label={`Gradient color ${index + 1}`} value={color} onFocus={() => selectStop(index)} onChange={event => {
          selectStop(index);
          const colors = gradient.colors.map((stop, offset) => offset === index ? event.target.value : stop);
          change(buildThemeGradient(gradient.direction, colors));
        }}/></label>
        {gradient.colors.length > 2 && <button className="wp-icon-button" type="button" aria-label={`Remove gradient color ${index + 1}`} onClick={() => {
          change(buildThemeGradient(gradient.direction, gradient.colors.filter((_, offset) => offset !== index)));
        }}><X size={16} aria-hidden="true"/></button>}
      </div>)}</div>
      {gradient.colors.length < MAX_GRADIENT_COLORS && <Action secondary onClick={() => {
        change(buildThemeGradient(gradient.direction, [...gradient.colors, gradient.colors[0]]));
        selectStop(gradient.colors.length);
      }}><Plus size={14} aria-hidden="true"/>Add color stop</Action>}
    </> : <div className="wp-solid-color">
      <label><span>Color</span><input type="color" aria-label={THEME_LABELS[element]} value={solid} onChange={event => change(event.target.value)}/></label>
      <label className="wp-field"><span>Hex color</span><input value={hex} maxLength={7} spellCheck={false}
        onChange={event => { setHex(event.target.value); const color = solidColor(event.target.value); if (color) change(color); }}
        onBlur={() => setHex(solid)}/></label>
    </div>}
  </div>;
}

function ColorSwatches({ choices, active, choose }: { choices: string[][]; active: string; choose: (color: string) => void }) {
  const unique = new Map(choices.map(([name, color]) => [color, name]));
  return <div className="wp-custom-swatches" role="group" aria-label="Color swatches">{Array.from(unique, ([color, name]) =>
    <button key={color} type="button" style={{ background: color, color: contrastText(color) }} aria-label={`${name} ${color.toUpperCase()}`}
      title={name} aria-pressed={active === color} onClick={() => choose(color)}>
      {active === color && <Check size={16} aria-hidden="true"/>}
    </button>)}
  </div>;
}

function ThemePreview({ mode, colors }: { mode: DisplayMode; colors: ModeColors }) {
  const palette = { ...themeDefaults(colors, mode), ...colors };
  const variables = Object.fromEntries(Object.entries(palette).map(([name, color]) => [`--wp-preview-${name}`, color])) as CSSProperties;
  return <div className="wp-theme-preview" style={variables}>
    <div className="wp-preview-toolbar" style={{ color: contrastText(firstThemeColor(palette.toolbar)) }}>Wonderland Project 4</div>
    <div className="wp-preview-paper">
      <h3>Session log</h3><p>Notes from the last session.</p>
      <div className="wp-preview-card"><span>Latest entry</span><strong>Market day</strong></div>
      <div className="wp-preview-actions"><span className="wp-preview-input">Search</span><span className="wp-preview-button">Open</span></div>
      <div className="wp-preview-tags"><span data-wp-rarity="common">Common</span><span data-wp-rarity="uncommon">Uncommon</span><span data-wp-rarity="rare">Rare</span></div>
      <div className="wp-preview-tags"><span data-wp-health="healthy">24 / 25 HP</span><span data-wp-health="warning">10 / 25 HP</span><span data-wp-health="critical">3 / 25 HP</span></div>
    </div>
  </div>;
}
