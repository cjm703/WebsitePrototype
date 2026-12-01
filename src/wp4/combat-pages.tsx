import { useState } from "react";
import { Link } from "react-router";
import { healthTone } from "./appearance";
import { armorClass, changeHealth, endEffectTurn, putRecord, webAssetUrl, type BattleEntry, type MusicTrack } from "./campaign-model";
import { useWP4Cloud } from "./cloud-context";
import { SETTING } from "./cloud-model";
import { playWP4Sound } from "./customization-sounds";
import { id, initiativeOrder, nextTurn, type Campaign, type Character, type Combatant } from "./model";
import { Action, EditorDialog, EmptyState, Metric, Notice, PageActions, Panel, type PageProps } from "./ui";
import { FilterSelect, IndexButton, Workspace, optionList, type Role } from "./workspace";

const dicePattern = /^(\d{0,2})d(\d{1,4})([+-]\d{1,5})?$/i;
function diceResult(expression: string) {
  const match = dicePattern.exec(expression.replace(/\s/g, ""));
  if (!match) throw new Error("Enter dice in a form such as 2d6+1.");
  const count = Number(match[1] || 1);
  const sides = Number(match[2]);
  const modifier = Number(match[3] || 0);
  if (count < 1 || count > 50 || sides < 2 || sides > 1000) throw new Error("Use 1–50 dice with 2–1,000 sides each.");
  const rolls = Array.from(crypto.getRandomValues(new Uint32Array(count)), value => value % sides + 1);
  const total = rolls.reduce((sum, value) => sum + value, modifier);
  const breakdown = [...rolls, ...(modifier ? [modifier] : [])].map((value, index) => index === 0 ? String(value) : value < 0 ? `− ${Math.abs(value)}` : `+ ${value}`).join(" ");
  return { count, text: `${count}d${sides}${modifier > 0 ? "+" : ""}${modifier || ""} = ${total} (${breakdown})` };
}
export function rollDice(expression: string) { return diceResult(expression).text; }

function addBattleEntry(state: Campaign, kind: BattleEntry["kind"], author: string, body: string): Campaign {
  const record = { id: id(), round: state.encounter.round, kind, author, body };
  return { ...state, battle: { ...state.battle, log: [record, ...state.battle.log].slice(0, 500) } };
}

type CombatProps = PageProps & Role & { editCombatant: (row?: Combatant) => void };
export function CombatTable(props: CombatProps) {
  const { campaign, update, isDM, profileId, editCombatant } = props;
  const [selected, setSelected] = useState("");
  const encounter = campaign.encounter;
  const character = campaign.characters.find(row => row.id === (selected || profileId)) ?? campaign.characters[0];
  const actor = encounter.combatants.find(row => row.id === encounter.activeId);
  const canEdit = (row: Character) => Boolean(isDM || row.id === profileId);
  const currentName = isDM ? "DM" : campaign.characters.find(row => row.id === profileId)?.name ?? "Player";
  const addCompany = () => update(state => {
    const existing = new Set(state.encounter.combatants.map(row => row.characterId));
    const additions = state.characters.filter(row => !existing.has(row.id)).map(row => ({
      id: id(), characterId: row.id, name: row.name, hp: row.hp, maxHp: row.maxHp, initiative: 10,
    }));
    return { ...state, encounter: { ...state.encounter, combatants: [...state.encounter.combatants, ...additions] } };
  });
  const advanceTurn = () => update(state => {
    const previous = state.encounter.combatants.find(row => row.id === state.encounter.activeId);
    const encounter = nextTurn(state.encounter);
    const next = encounter.combatants.find(row => row.id === encounter.activeId);
    if (!next) return state;
    const initial = previous?.characterId ? endEffectTurn(state, previous.characterId) : state;
    return addBattleEntry({ ...initial, encounter }, "Turn", currentName, `${next.name} takes a turn.`);
  });
  return <>
    <Workspace sidebar={<Panel title="Player roster">
      {campaign.characters.length ? <div className="wp-index-list">{campaign.characters.map(row => <IndexButton key={row.id} selected={character?.id === row.id} onClick={() => setSelected(row.id)}
        note={`${row.hp}/${row.maxHp} HP · ${row.wounds ?? 0}${row.maxWounds ? `/${row.maxWounds}` : ""} wounds`}>{row.name}</IndexButton>)}</div> :
        <p className="wp-help">No players have been added.</p>}
    </Panel>}>
      <Scene {...props} actor={actor} advanceTurn={advanceTurn}/>
      {character && <Vitals key={character.id} {...props} character={character} canEdit={canEdit(character)} author={currentName}/>}
    </Workspace>
    <Panel title="Initiative" actions={isDM && <div className="wp-compact-actions">
      <Action secondary disabled={campaign.characters.every(row => encounter.combatants.some(other => other.characterId === row.id))} onClick={addCompany}>Add characters</Action>
      <Action secondary onClick={() => editCombatant()}>Add combatant</Action>
    </div>}>
      {encounter.combatants.length ? <InitiativeList {...props} author={currentName}/> : <p className="wp-help">No combatants have joined this encounter.</p>}
    </Panel>
    <TableFeed key={character?.id || "table"} {...props} character={character && canEdit(character) ? character : undefined} author={currentName}/>
  </>;
}

function Scene({ campaign, update, isDM, actor, advanceTurn }: PageProps & Role & { actor?: Combatant; advanceTurn: () => void }) {
  const [editing, setEditing] = useState(false);
  const [clearing, setClearing] = useState(false);
  const { encounter, battle } = campaign;
  return <Panel className={actor ? "wp-combat-current" : undefined} title={battle.title || "Current scene"} actions={isDM && <div className="wp-compact-actions">
    <Action secondary onClick={() => setEditing(true)}>Edit scene</Action>
    <Action disabled={!encounter.combatants.length} onClick={advanceTurn}>{actor ? "Next turn" : "Begin encounter"}</Action>
  </div>}>
    <div className="wp-feature-metrics">
      <Metric label="Round" value={encounter.round}/><Metric label="Current turn" value={actor?.name ?? "—"}/>
    </div>
    <p className="wp-preserve-text">{battle.notes}</p>
    {isDM && Boolean(encounter.combatants.length || battle.log.length) && <button type="button" className="wp-text-button danger" onClick={() => setClearing(true)}>Clear encounter</button>}
    {editing && <EditorDialog title="Edit scene" fields={[{ key: "title", label: "Scene name" }, { key: "notes", label: "Scene notes", type: "textarea" }]}
      record={battle} close={() => setEditing(false)} save={value => update(state => ({ ...state, battle: { ...state.battle, title: value.title, notes: value.notes } }))}/>}
    {clearing && <EditorDialog title="Clear encounter" fields={[]} submitLabel="Clear encounter" close={() => setClearing(false)} save={() => update(state => ({
      ...state, encounter: { round: 1, activeId: null, combatants: [] }, battle: { title: "", notes: "", log: [] },
    }))}><p className="wp-preserve-text wide">Clear the scene, initiative, and table log.</p></EditorDialog>}
  </Panel>;
}

function Vitals({ campaign, update, character, canEdit, author }: PageProps & { character: Character; canEdit: boolean; author: string }) {
  const [editing, setEditing] = useState(false);
  const adjust = (delta: number) => update(state => {
    if (!state.characters.some(row => row.id === character.id)) return state;
    const next = changeHealth(state, character.id, delta, true);
    const row = next.characters.find(row => row.id === character.id)!;
    return addBattleEntry(next, "Health", author, `${row.name} has ${row.hp}/${row.maxHp} HP.`);
  });
  const status = () => update(state => addBattleEntry(state, "Status", author,
    `${character.name} · ${character.hp}/${character.maxHp} HP · ${character.wounds ?? 0} wounds · ${character.tempHp ?? 0} temporary HP · ${armorClass(state, character)} defense`));
  return <Panel title={character.name} actions={canEdit && <Action secondary onClick={() => setEditing(true)}>Edit vitals</Action>}>
    <div className="wp-feature-metrics wp-combat-vitals">
      <Metric label="Hit points" value={<span data-wp-health={healthTone(character.hp, character.maxHp)}>{character.hp} / {character.maxHp}</span>}/>
      <Metric label="Wounds" value={character.maxWounds ? `${character.wounds ?? 0} / ${character.maxWounds}` : character.wounds ?? 0}/>
      <Metric label="Temporary HP" value={character.tempHp ?? 0}/>
      <Metric label="Defense" value={armorClass(campaign, character)} detail={character.reduction ? `${character.reduction} reduction` : undefined}/>
    </div>
    {canEdit && <PageActions>
      <Action secondary disabled={!character.hp} onClick={() => adjust(-1)}>Damage 1</Action>
      <Action secondary disabled={character.hp >= character.maxHp} onClick={() => adjust(1)}>Heal 1</Action>
      <Action secondary onClick={status}>Share status</Action>
    </PageActions>}
    {editing && <EditorDialog title="Edit vitals" fields={[
      { key: "hp", label: "Current HP", type: "number", max: 9999, required: true },
      { key: "maxHp", label: "Maximum HP", type: "number", min: 1, max: 9999, required: true },
      { key: "wounds", label: "Current wounds", type: "number", max: 9999 },
      { key: "maxWounds", label: "Maximum wounds", type: "number", max: 9999 },
      { key: "tempHp", label: "Temporary HP", type: "number", max: 9999 },
      { key: "armor", label: "Base defense", type: "number", max: 999 },
      { key: "reduction", label: "Damage reduction", type: "number", max: 999 },
    ]} record={character} close={() => setEditing(false)} save={value => update(state => {
      if (value.hp > value.maxHp || value.wounds > value.maxWounds) throw new Error("Current values must fit within their maximums.");
      return { ...state, characters: putRecord(state.characters, value as Character) };
    })}/>}
  </Panel>;
}

function InitiativeList({ campaign, update, isDM, editCombatant, author }: CombatProps & { author: string }) {
  const change = (actor: Combatant, delta: number) => update(state => {
    const next = changeHealth(state, actor.id, delta);
    const row = next.encounter.combatants.find(row => row.id === actor.id);
    return row ? addBattleEntry(next, "Health", author, `${row.name} has ${row.hp}/${row.maxHp} encounter HP.`) : next;
  });
  return <ul className="wp-workspace-card-list">{initiativeOrder(campaign.encounter.combatants).map(row => {
    const active = row.id === campaign.encounter.activeId;
    return <li className="wp-combat-initiative" key={row.id} data-active={active}>
      <div><strong>{row.name}</strong><p className="wp-help">Initiative {row.initiative}{active ? " · Current turn" : ""}</p></div>
      <div className="wp-compact-actions">
        <span className="wp-help" data-wp-health={healthTone(row.hp, row.maxHp)}>{row.hp}/{row.maxHp} encounter HP</span>
        {isDM && <>
          <Action secondary disabled={!row.hp} aria-label={`Damage ${row.name} by one`} onClick={() => change(row, -1)}>−</Action>
          <Action secondary disabled={row.hp === row.maxHp} aria-label={`Heal ${row.name} by one`} onClick={() => change(row, 1)}>+</Action>
          <Action secondary onClick={() => editCombatant(row)}>Edit</Action>
        </>}
      </div>
    </li>;
  })}</ul>;
}

function TableFeed({ campaign, update, character, author }: PageProps & { character?: Character; author: string }) {
  const { settings } = useWP4Cloud();
  const [note, setNote] = useState("");
  const [formula, setFormula] = useState("");
  const [filter, setFilter] = useState("All entries");
  const [cardId, setCardId] = useState("");
  const [itemId, setItemId] = useState("");
  const [message, setMessage] = useState("");
  const entries = campaign.battle.log.filter(row => filter === "All entries" || row.kind === filter);
  const cards = campaign.abilities.filter(card => campaign.assignments.some(row => row.characterId === character?.id && row.kind === "ability" && row.recordId === card.id));
  const items = campaign.items.filter(item => campaign.holdings.some(row => row.characterId === character?.id && row.itemId === item.id));
  const post = (kind: BattleEntry["kind"], body: string) => {
    update(state => addBattleEntry(state, kind, author, body));
    setMessage("");
  };
  const roll = (expression: string) => {
    try {
      const result = diceResult(expression);
      post("Roll", result.text);
      playWP4Sound(settings[SETTING.sound], "diceRoll", result.count);
    }
    catch (error) { setMessage((error as Error).message); }
  };
  const playCard = () => {
    const card = cards.find(row => row.id === cardId);
    if (!card) return;
    try {
      post("Card", [`${character?.name} plays ${card.name}.`, card.roll ? rollDice(card.roll) : "", card.description].filter(Boolean).join("\n").slice(0, 50000));
      playWP4Sound(settings[SETTING.sound], "successChime");
    } catch (error) {
      setMessage((error as Error).message);
    }
  };
  return <Panel title="Table log">
    <div className="wp-two-columns wp-combat-log-tools">
      <form onSubmit={event => { event.preventDefault(); if (note.trim()) { post("Note", note.trim()); setNote(""); } }}>
        <label className="wp-field"><span>Table note</span><textarea rows={3} maxLength={2000} value={note} onChange={event => setNote(event.target.value)}/></label>
        <Action type="submit" disabled={!note.trim()}>Post note</Action>
      </form>
      <div>
        <form onSubmit={event => { event.preventDefault(); roll(formula); }}>
          <label className="wp-field"><span>Dice formula</span><input value={formula} onChange={event => setFormula(event.target.value)} maxLength={40} placeholder="2d6+1"/></label>
          <Action type="submit" disabled={!formula.trim()}>Roll dice</Action>
        </form>
        <div className="wp-compact-actions">{["d4", "d6", "d8", "d10", "d12", "d20", "d100"].map(die =>
          <Action key={die} secondary onClick={() => roll(die)}>{die}</Action>)}</div>
      </div>
      {cards.length > 0 && <div className="wp-compact-actions">
        <FilterSelect label="Card" value={cardId} onChange={setCardId} options={[{ value: "", label: "Choose a card" }, ...cards.map(row => ({ value: row.id, label: row.name }))]}/>
        <Action secondary disabled={!cardId} onClick={playCard}>Play card</Action>
      </div>}
      {items.length > 0 && <div className="wp-compact-actions">
        <FilterSelect label="Item" value={itemId} onChange={setItemId} options={[{ value: "", label: "Choose an item" }, ...items.map(row => ({ value: row.id, label: row.name }))]}/>
        <Action secondary disabled={!itemId} onClick={() => {
          const item = items.find(row => row.id === itemId);
          if (item) post("Item", [`${character?.name} uses ${item.name}.`, item.damage].filter(Boolean).join(" "));
        }}>Log item use</Action>
      </div>}
    </div>
    {message && <Notice>{message}</Notice>}
    <FilterSelect label="Filter log" value={filter} onChange={setFilter} options={optionList("All entries", "Note", "Roll", "Turn", "Health", "Card", "Item", "Status")}/>
    {entries.length ? <ul className="wp-workspace-card-list wp-battle-entries">{entries.map(row => <li key={row.id}>
      <p className="wp-help">{row.kind} · Round {row.round} · {row.author}</p><p className="wp-preserve-text">{row.body}</p>
    </li>)}</ul> : <p className="wp-help">No table entries to show.</p>}
  </Panel>;
}

export function CombatMusic({ campaign, update, isDM }: PageProps & Role) {
  const [selected, setSelected] = useState("");
  const [playing, setPlaying] = useState(false);
  const [loop, setLoop] = useState(false);
  const [editing, setEditing] = useState<MusicTrack | "new" | null>(null);
  const [error, setError] = useState(false);
  const track = campaign.music.find(row => row.id === selected) ?? campaign.music[0];
  return <>
    <Workspace sidebar={<Panel title="Playlist">
      <div className="wp-index-list">{campaign.music.map(row => <IndexButton key={row.id} selected={track?.id === row.id}
        onClick={() => { setSelected(row.id); setPlaying(false); setError(false); }}>{row.name}</IndexButton>)}</div>
      {isDM && <Action onClick={() => setEditing("new")}>Add track</Action>}
      <Link className="wp-inline-link" to="/interface/combat">Back to Players</Link>
    </Panel>}>
      {track ? <Panel title={track.name} actions={isDM && <Action secondary onClick={() => setEditing(track)}>Edit track</Action>}>
        {playing ? <><audio key={track.id} className="wp-music-player" src={track.url} controls autoPlay loop={loop} onError={() => setError(true)}/>
          {error && <Notice>The browser could not play this URL. Use a direct audio file URL.</Notice>}
          <div className="wp-compact-actions"><Action secondary onClick={() => setPlaying(false)}>Stop</Action>
            <label className="wp-workspace-toggle"><input type="checkbox" checked={loop} onChange={event => setLoop(event.target.checked)}/> Loop</label></div>
        </> : <Action onClick={() => { setError(false); setPlaying(true); }}>Play track</Action>}
      </Panel> : <EmptyState title="No tracks yet">Add a direct audio URL to build a playlist.</EmptyState>}
    </Workspace>
    {editing && <EditorDialog title={editing === "new" ? "Add track" : "Edit track"} record={editing === "new" ? {} : editing} fields={[
      { key: "name", label: "Track name", required: true },
      { key: "url", label: "Audio URL", required: true, maxLength: 2000 },
    ]} close={() => setEditing(null)} save={value => {
      if (!webAssetUrl(value.url)) throw new Error("Enter a direct HTTP or HTTPS audio URL.");
      const record = { id: editing === "new" ? id() : editing.id, name: value.name, url: value.url };
      update(state => ({ ...state, music: putRecord(state.music, record) }));
      setSelected(record.id);
      setPlaying(false);
    }} remove={editing === "new" ? undefined : () => {
      update(state => ({ ...state, music: state.music.filter(row => row.id !== editing.id) }));
      setPlaying(false);
    }}/>}
  </>;
}
