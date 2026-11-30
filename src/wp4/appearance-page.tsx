import { useState } from "react";
import { Link } from "react-router";
import { ArrowRight, Check, Moon, Sun } from "lucide-react";
import { DEFAULT_COLORS, type Appearance, type ModeColors } from "./appearance";
import { PROFILE_SUBTITLE_LIMIT, profileSubtitle } from "./model";
import { Action, EditorDialog, Panel, type PageProps } from "./ui";

const labels: Record<keyof ModeColors, string> = { accent: "Accent", background: "Page background", panel: "Panel background", text: "Text" };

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

export function AppearanceSettings({ appearance, change, profileName, profileLink = true }: {
  appearance: Appearance; change: (value: Appearance) => void; profileName: string; profileLink?: boolean;
}) {
  const colors = appearance[appearance.mode];
  return <section className="wp-panel wp-appearance-panel">
    <p>Display settings for <strong>{profileName}</strong>. {profileLink && <Link className="wp-inline-link" to="/">Change profile <ArrowRight size={14}/></Link>}</p>
    <h2>Display mode</h2><p>Choose light or dark. Each mode keeps its own colors.</p>
    <div className="wp-mode-buttons" role="group" aria-label="Display mode">
      {(["light", "dark"] as const).map(mode => <button type="button" key={mode} aria-pressed={appearance.mode === mode} onClick={() => change({ ...appearance, mode })}>
        {mode === "light" ? <Sun size={20}/> : <Moon size={20}/>}<span>{mode === "light" ? "Light" : "Dark"}</span>{appearance.mode === mode && <Check size={16}/>}
      </button>)}
    </div>
    <h2>Colors</h2><p>These settings apply to {appearance.mode} mode.</p>
    <div className="wp-mode-colors">{(Object.keys(labels) as (keyof ModeColors)[]).map(key => <label className="wp-color-field" key={key}>
      <span>{labels[key]}</span><span className="wp-ink-swatch"><input type="color" aria-label={labels[key]} value={colors[key]} onChange={event => change({
        ...appearance, [appearance.mode]: { ...colors, [key]: event.target.value },
      })}/></span><span>{colors[key].toUpperCase()}</span>
    </label>)}</div>
    <Action secondary onClick={() => change({ ...appearance, [appearance.mode]: { ...DEFAULT_COLORS[appearance.mode] } })}>Reset {appearance.mode} colors</Action>
    <p className="wp-help">Display settings follow this profile across devices.</p>
  </section>;
}
