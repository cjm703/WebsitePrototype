import type { ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { Search } from "lucide-react";
import type { Campaign, Character } from "./model";
import { Action, CharacterSelect, EmptyState, type Option } from "./ui";
import { ProfileAvatar } from "./ledger-ornaments";
import { useWP4Cloud } from "./cloud-context";
import { SETTING } from "./cloud-model";
import { profileDecoration } from "./customization-model";
import { playWP4Sound } from "./customization-sounds";

export type Role = { isDM?: boolean; profileId?: string };
export const PERSONAL_PATH = "/interface/personal-files";
export const choicesFrom = (rows: { id: string; name: string }[]): Option[] => rows.map(row => ({ value: row.id, label: row.name }));
export const optionList = (...values: string[]): Option[] => values.map(value => ({ value, label: value }));
export const matchesSearch = (query: string, ...fields: (string | undefined)[]) =>
  fields.some(field => field?.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));

export function SubTabs({ label, options, value, onChange }: {
  label: string; options: string[]; value: string; onChange: (value: string) => void;
}) {
  const { settings } = useWP4Cloud();
  return <div className="wp-feature-tabs wp-workspace-tabs" role="group" aria-label={label}>
    {options.map(option => <button type="button" key={option} aria-pressed={value === option} onClick={() => {
      if (value !== option) playWP4Sound(settings[SETTING.sound], "tabClick");
      onChange(option);
    }}>{option}</button>)}
  </div>;
}

export function Workspace({ sidebar, children, className = "" }: { sidebar: ReactNode; children: ReactNode; className?: string }) {
  return <div className={`wp-workspace ${className}`}><div className="wp-workspace-index">{sidebar}</div><div className="wp-workspace-detail">{children}</div></div>;
}

export function FilterInput({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <label className="wp-search wp-workspace-search"><Search size={16} aria-hidden="true"/>
    <input type="search" aria-label={label} placeholder={label} value={value} onChange={event => onChange(event.target.value)}/>
  </label>;
}

export function FilterSelect({ label, value, options, onChange }: {
  label: string; value: string; options: Option[]; onChange: (value: string) => void;
}) {
  return <label className="wp-inline-select wp-workspace-select"><span>{label}</span>
    <select aria-label={label} value={value} onChange={event => onChange(event.target.value)}>
      {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
  </label>;
}

export function IndexButton({ selected, onClick, children, note }: { selected: boolean; onClick: () => void; children: ReactNode; note?: ReactNode }) {
  return <button type="button" className="wp-index-button" aria-pressed={selected} onClick={onClick}>
    <strong>{children}</strong>{note && <small>{note}</small>}
  </button>;
}

export function usePersonalCharacter(campaign: Campaign, { isDM, profileId }: Role) {
  const [params, setParams] = useSearchParams();
  const enforce = isDM ? params.get("character") : profileId;
  const character = campaign.characters.find(row => row.id === enforce) ?? (isDM ? campaign.characters[0] : undefined);
  const chooseCharacter = (id: string) => setParams(current => {
    const next = new URLSearchParams(current);
    if (id) next.set("character", id);
    else next.delete("character");
    return next;
  }, { replace: true });
  return { character, chooseCharacter };
}

export function PersonalIdentity({ campaign, isDM, profileId, character, chooseCharacter, edit }: Role & {
  campaign: Campaign; character: Character; chooseCharacter: (id: string) => void; edit?: (character: Character) => void;
}) {
  const { settings } = useWP4Cloud();
  const decoration = profileDecoration(profileId === character.id ? settings[SETTING.profile] : undefined);
  const mark = decoration.mark === undefined ? character.heraldicMark : decoration.mark ?? undefined;
  const description = [character.calling, character.ancestry, `Level ${character.level}`].filter(Boolean).join(" · ");
  return <section className="wp-panel wp-personal-identity" aria-label="Selected character">
    <ProfileAvatar picture={decoration.picture} mark={mark} initial={character.name.slice(0, 1)}/>
    <div><h2>{character.name}</h2><p className="wp-help">{description}</p></div>
    <div className="wp-personal-controls">
      {isDM && campaign.characters.length > 1 && <CharacterSelect campaign={campaign} label="View character" value={character.id} onChange={chooseCharacter}/>}
      {edit && <Action secondary onClick={() => edit(character)}>Edit character</Action>}
    </div>
  </section>;
}

export function MissingCharacter({ isDM }: Role) {
  return <EmptyState title="No character selected">
    {isDM ? <Link className="wp-inline-link" to="/interface/dm-area/players">Create a character in DM Area</Link> : "Choose an available character from the login screen."}
  </EmptyState>;
}

export function ConnectionGraph({ title, nodes, select, thread = false }: {
  title: string; nodes: { id: string; title: string; label: string }[]; select: (id: string) => void; thread?: boolean;
}) {
  return <div className="wp-connection-graph" data-thread={thread ? "" : undefined} aria-label="Connections">
    <strong className="wp-connection-center">{title}</strong>
    {nodes.length ? <ul className="wp-connection-nodes">{nodes.map((node, index) => <li key={`${node.id}-${index}`}>
      <IndexButton selected={false} note={node.label} onClick={() => select(node.id)}>{node.title}</IndexButton>
    </li>)}</ul> : <p className="wp-help">No links from this record.</p>}
  </div>;
}
