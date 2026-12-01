import { useState } from "react";
import { healthTone, rarityTone } from "./appearance";
import { useWP4Cloud } from "./cloud-context";
import { Navigate, useParams } from "react-router";
import { armorClass, balance, changeHealth, endEffectTurn, grantItem, putRecord, talentCardIds, type InformationRecord, type SourceRecord } from "./campaign-model";
import { getLevelCategoryEntries, MAGIC_TIER_LABELS, MAGIC_TIER_ORDER } from "../lib/card-placement";
import { RecordText } from "./record-text";
import { ATTRIBUTES, id, type Character } from "./model";
import { TREASURY } from "./navigation";
import { NodeProgress, Talents } from "./node-trees";
import { Action, EditorDialog, EmptyState, Metric, PageActions, Panel, SetupLink, dateLabel, gold, type FormField, type PageProps } from "./ui";
import { FilterInput, FilterSelect, IndexButton, MissingCharacter, PERSONAL_PATH, PersonalIdentity, SubTabs, Workspace, choicesFrom, matchesSearch, usePersonalCharacter, type Role } from "./workspace";

type PersonalPage = "character" | "progression" | "inventory" | "cards" | "information";
type CharacterPage = PageProps & Role & { character: Character };

export function PersonalBookmark({ isDM }: Role) {
  const { characterId } = useParams();
  return <Navigate replace to={isDM && characterId ? `${PERSONAL_PATH}?character=${encodeURIComponent(characterId)}` : PERSONAL_PATH}/>;
}

export function PersonalFiles(props: PageProps & Role & { page: PersonalPage; edit: (character: Character) => void }) {
  const { character, chooseCharacter } = usePersonalCharacter(props.campaign, props);
  if (!character) return <MissingCharacter isDM={props.isDM}/>;
  return <>
    <PersonalIdentity {...props} character={character} chooseCharacter={chooseCharacter}/>
    <PersonalSection key={`${props.page}-${character.id}`} {...props} character={character}/>
  </>;
}

function PersonalSection(props: CharacterPage & { page: PersonalPage }) {
  const { page, character } = props;
  const sections: Record<PersonalPage, string[]> = {
    character: ["Character Sheet", "Status Effect Tracker", "Source Tracker"],
    progression: ["Level", "Level Abilities", "Magic Lists", "Node Trees"],
    inventory: ["Equipment", "Money Tracker", "Full Inventory"],
    cards: ["Cards", "Node Trees"],
    information: [],
  };
  const [tab, setTab] = useState(sections[page][0]);
  return <>
    {sections[page].length > 0 && <SubTabs label="Personal Files tools" options={sections[page]} value={tab} onChange={setTab}/>}
    {page === "information" && <InformationFiles {...props} characterId={character.id} includeShared/>}
    {tab === "Character Sheet" && <Sheet {...props}/>}
    {tab === "Status Effect Tracker" && <StatusEffects {...props}/>}
    {tab === "Source Tracker" && <Sources {...props}/>}
    {tab === "Level" && <div className="wp-two-columns">
      <Level {...props}/>
      <NodeProgress campaign={props.campaign} characterId={character.id} open={() => setTab("Node Trees")}/>
    </div>}
    {tab === "Magic Lists" && <Cards key="magic" {...props} list="magic"/>}
    {tab === "Level Abilities" && <Cards key="levels" {...props} list="levels"/>}
    {tab === "Equipment" && <Equipment {...props}/>}
    {tab === "Money Tracker" && <PersonalMoney {...props}/>}
    {tab === "Full Inventory" && <Inventory {...props}/>}
    {tab === "Cards" && <Cards {...props}/>}
    {tab === "Node Trees" && <Talents {...props} fixedCharacterId={character.id}/>}
  </>;
}

function Sheet({ campaign, update, character }: CharacterPage) {
  const armor = armorClass(campaign, character);
  const change = (amount: number) => update(current => changeHealth(current, character.id, amount, true));
  return <>
    <div className="wp-feature-metrics">
      <Metric label="Hit points" value={<span data-wp-health={healthTone(character.hp, character.maxHp)}>{character.hp} / {character.maxHp}</span>}/>
      <Metric label="Defense" value={armor} detail={`${character.armor} base · ${armor - character.armor} equipment`}/>
      <Metric label="Level" value={character.level}/>
    </div>
    <Panel title="Attributes" actions={<div className="wp-compact-actions">
      <Action secondary disabled={!character.hp} onClick={() => change(-1)}>Damage 1</Action>
      <Action secondary disabled={character.hp === character.maxHp} onClick={() => change(1)}>Heal 1</Action>
      <Action secondary disabled={character.hp === character.maxHp} onClick={() => change(character.maxHp)}>Restore HP</Action>
    </div>}>
      <div className="wp-sheet-stats">{ATTRIBUTES.map(attribute => <Metric key={attribute} label={attribute} value={character.stats[attribute]}/>)}</div>
    </Panel>
    <Panel title="Character notes"><p className="wp-preserve-text">{character.notes || "No notes yet."}</p></Panel>
  </>;
}

function StatusEffects({ campaign, update, character, isDM }: CharacterPage) {
  const [adding, setAdding] = useState(false);
  const effects = campaign.assignments.filter(row => row.kind === "effect" && row.characterId === character.id);
  return <Panel title="Status Effect Tracker" actions={<div className="wp-compact-actions">
    <Action secondary disabled={!effects.some(row => row.remainingTurns !== undefined)} onClick={() => update(current => endEffectTurn(current, character.id))}>Turn End</Action>
    <Action disabled={!campaign.effects.length} onClick={() => setAdding(true)}>Apply effect</Action>
  </div>}>
    {effects.length ? <ul className="wp-workspace-card-list">{effects.map(assignment => {
      const effect = campaign.effects.find(row => row.id === assignment.recordId);
      return <li key={assignment.id}>
        <h3>{effect?.name ?? "Effect unavailable"}</h3>
        <p className="wp-help">{assignment.remainingTurns === undefined ? effect?.duration || "Until removed" :
          `${assignment.remainingTurns} turn${assignment.remainingTurns === 1 ? "" : "s"} remaining`}</p>
        <p className="wp-preserve-text">{effect?.description}</p>
        <button type="button" className="wp-text-button" onClick={() => update(current => ({ ...current, assignments: current.assignments.filter(row => row.id !== assignment.id) }))}>Remove effect</button>
      </li>;
    })}</ul> : <p className="wp-help">No active effects.</p>}
    {isDM && !campaign.effects.length && <SetupLink to="/interface/dm-area/library?tab=effects">Manage effects</SetupLink>}
    {adding && <EditorDialog title="Apply status effect" fields={[
      { key: "effect", label: "Effect", type: "select", options: choicesFrom(campaign.effects), required: true },
      { key: "turns", label: "Turns", type: "number", max: 9999, help: "Use 0 to keep the effect until it is removed." },
    ]} close={() => setAdding(false)} save={value => update(current => {
      if (!current.effects.some(row => row.id === value.effect)) throw new Error("Choose an available effect.");
      const existing = current.assignments.find(row => row.kind === "effect" && row.characterId === character.id && row.recordId === value.effect);
      return { ...current, assignments: putRecord(current.assignments, { id: existing?.id ?? id(), characterId: character.id, kind: "effect", recordId: value.effect, remainingTurns: value.turns || undefined }) };
    })}/>}
  </Panel>;
}

function Sources({ campaign, update, character }: CharacterPage) {
  const [editing, setEditing] = useState<SourceRecord | "new" | null>(null);
  const records = campaign.sources.filter(row => row.characterId === character.id);
  const change = (entry: SourceRecord, delta: number) => update(current => ({
    ...current,
    sources: current.sources.map(row => row.id === entry.id ? { ...row, current: Math.max(0, Math.min(row.maximum, row.current + delta)) } : row),
  }));
  return <Panel title="Source Tracker" actions={<Action onClick={() => setEditing("new")}>New source</Action>}>
    {records.length ? <div className="wp-feature-metrics">{records.map(row => <div className="wp-feature-metric" key={row.id}>
      <span>{row.name}</span><strong>{row.current} / {row.maximum}</strong>
      {row.note && <p className="wp-preserve-text">{row.note}</p>}
      <div className="wp-compact-actions">
        <Action secondary aria-label={`Spend 1 ${row.name}`} disabled={row.current === 0} onClick={() => change(row, -1)}>−1</Action>
        <Action secondary aria-label={`Restore 1 ${row.name}`} disabled={row.current === row.maximum} onClick={() => change(row, 1)}>+1</Action>
        <Action secondary onClick={() => setEditing(row)}>Edit</Action>
      </div>
    </div>)}</div> : <p className="wp-help">Add a source to track a limited resource.</p>}
    {editing && <EditorDialog title={editing === "new" ? "New source" : "Edit source"} record={editing === "new" ? {} : editing} fields={[
      { key: "name", label: "Name", required: true },
      { key: "current", label: "Current", type: "number", max: 1000000 },
      { key: "maximum", label: "Maximum", type: "number", min: 1, max: 1000000, default: 1 },
      { key: "note", label: "Notes", type: "textarea" },
    ]} close={() => setEditing(null)} save={value => {
      if (value.current > value.maximum) throw new Error("Current amount must fit within the maximum.");
      const row = { ...value, id: editing === "new" ? id() : editing.id, characterId: character.id } as SourceRecord;
      update(current => ({ ...current, sources: putRecord(current.sources, row) }));
    }} remove={editing === "new" ? undefined : () => update(current => ({ ...current, sources: current.sources.filter(row => row.id !== editing.id) }))}/>}
  </Panel>;
}

function Level({ campaign, update, character }: CharacterPage) {
  const [editing, setEditing] = useState(false);
  const progress = campaign.progress.find(row => row.id === character.id);
  const experience = progress?.experience ?? 0;
  const target = progress?.target ?? 0;
  return <Panel title="Level" actions={<Action secondary onClick={() => setEditing(true)}>Edit progression</Action>}>
    <div className="wp-feature-metrics">
      <Metric label="Level" value={character.level}/>
      <Metric label="Experience" value={experience}/>
      <Metric label="Next level at" value={target || "—"}/>
    </div>
    {target > 0 && <progress className="wp-progress-bar" aria-label="Experience toward next level" value={Math.min(experience, target)} max={target}/>}
    <p className="wp-preserve-text">{progress?.milestone || "No milestone recorded."}</p>
    {editing && <EditorDialog title="Edit progression" record={{ ...progress, level: character.level }} fields={[
      { key: "level", label: "Level", type: "number", min: 1, max: 100, required: true },
      { key: "experience", label: "Experience", type: "number", max: 1000000 },
      { key: "target", label: "Next level at", type: "number", max: 1000000 },
      { key: "milestone", label: "Milestone", type: "textarea" },
    ]} close={() => setEditing(false)} save={value => update(current => ({
      ...current,
      characters: current.characters.map(row => row.id === character.id ? { ...row, level: value.level } : row),
      progress: putRecord(current.progress, { id: character.id, experience: value.experience, target: value.target, milestone: value.milestone }),
    }))}/>}
  </Panel>;
}

function Cards({ campaign, update, character, isDM, list = "cards" }: CharacterPage & { list?: "cards" | "magic" | "levels" }) {
  const [search, setSearch] = useState("");
  const [type, setType] = useState("");
  const [adding, setAdding] = useState(false);
  const [selection, setSelection] = useState("");
  const assigned = campaign.assignments.filter(row => row.characterId === character.id && row.kind === "ability");
  const placements = campaign.editorLibrary?.placements?.[character.id];
  const unlocked = new Set(campaign.unlocks.filter(row => row.characterId === character.id).map(row => row.talentId));
  const progression = campaign.talents.filter(node => unlocked.has(node.id)).flatMap(talentCardIds);
  const levels = (placements?.levels ?? []).flatMap(level => getLevelCategoryEntries(level).map(entry => ({ ...entry, placement: level.name })));
  const spells = (placements?.magic ?? []).flatMap(group => MAGIC_TIER_ORDER.flatMap(tier => group.tiers[tier].map(cardId => ({
    cardId, placement: group.name, note: `${MAGIC_TIER_LABELS[tier]}${group.learnedCardIds?.includes(cardId) ? " · Learned" : ""}`,
  }))));
  const ids = new Set([...assigned.map(row => row.recordId), ...progression, ...levels.filter(row => row.showInCards).map(row => row.cardId)]);
  const sources = list === "magic" ? spells : list === "levels" ? levels : campaign.abilities.filter(record => ids.has(record.id))
    .map(record => ({ cardId: record.id, placement: record.kind }));
  const records = sources.flatMap(source => {
    const record = campaign.abilities.find(card => card.id === source.cardId);
    return record ? [{ ...source, record, assignment: assigned.find(row => row.recordId === record.id) }] : [];
  });
  const types = [...new Set(records.map(row => row.placement).filter(Boolean))].sort();
  const filtered = records.filter(({ record, placement }) => (!type || placement === type) && matchesSearch(search, record.name, record.kind, record.description));
  const current = filtered.find(({ record }) => record.id === selection) ?? filtered[0];
  const unassigned = campaign.abilities.filter(row => !assigned.some(assignment => row.id === assignment.recordId));
  const image = current && campaign.images.find(row => row.id === current.record.imageId);
  return <>
    <Workspace sidebar={<Panel title={list === "magic" ? "Magic Lists" : list === "levels" ? "Level Abilities" : "Character cards"}>
      <FilterInput label="Search cards" value={search} onChange={setSearch}/>
      <FilterSelect label="List" value={type} onChange={setType} options={[{ value: "", label: "All lists" }, ...types.map(value => ({ value, label: value }))]}/>
      <div className="wp-index-list wp-card-folios">{filtered.map(({ record, placement, ...row }, index) => <IndexButton key={`${record.id}-${placement}-${index}`} selected={current?.record.id === record.id} onClick={() => setSelection(record.id)} note={"note" in row ? String(row.note) : placement}>{record.name}</IndexButton>)}</div>
      {isDM && list === "cards" && <Action disabled={!unassigned.length} onClick={() => setAdding(true)}>Assign card</Action>}
      {isDM && <SetupLink to="/interface/dm-area/cards">Manage cards</SetupLink>}
    </Panel>}>
      {current ? <Panel className="wp-card-folio" title={current.record.name} actions={isDM && list === "cards" && current.assignment && <Action secondary onClick={() => update(state => ({
        ...state, assignments: state.assignments.filter(row => row.id !== current.assignment?.id),
      }))}>Unassign card</Action>}>
        {image && <><img className="wp-workspace-thumbnail" src={image.source} alt={image.name}/>{image.credit && <p className="wp-help">{image.credit}</p>}</>}
        <dl className="wp-workspace-details">
          {current.record.kind && <><dt>List</dt><dd>{current.record.kind}</dd></>}
          {current.record.cost && <><dt>Cost</dt><dd>{current.record.cost}</dd></>}
          {current.record.range && <><dt>Range</dt><dd>{current.record.range}</dd></>}
          {current.record.roll && <><dt>Roll</dt><dd>{current.record.roll}</dd></>}
        </dl>
        <RecordText text={current.record.description} html={current.record.editor?.html}/>
      </Panel> : <EmptyState title={records.length ? "No matching cards" : "No cards assigned"}>{records.length ? "Try a different search or list." : "Assign cards from the campaign library."}</EmptyState>}
      {character.abilities && <Panel title="Ability notes"><p className="wp-preserve-text">{character.abilities}</p></Panel>}
    </Workspace>
    {adding && <EditorDialog title="Assign card" fields={[{ key: "card", label: "Card", type: "select", options: choicesFrom(unassigned), required: true }]} close={() => setAdding(false)} save={value => update(state => {
      if (!state.abilities.some(row => row.id === value.card)) throw new Error("Choose an available card.");
      if (state.assignments.some(row => row.kind === "ability" && row.characterId === character.id && row.recordId === value.card)) return state;
      return { ...state, assignments: [...state.assignments, { id: id(), characterId: character.id, kind: "ability", recordId: value.card }] };
    })}/>}
  </>;
}

function Equipment(props: CharacterPage) {
  const [tab, setTab] = useState("Equipped");
  const { campaign, character } = props;
  const effects = campaign.holdings.filter(row => row.characterId === character.id && row.equipped).flatMap(row => {
    const item = campaign.items.find(record => record.id === row.itemId);
    const effect = campaign.effects.find(record => record.id === item?.effectId);
    return item && effect ? [{ item, effect }] : [];
  });
  return <>
    <SubTabs label="Equipment tools" options={["Equipped", "Equipped Item Effects"]} value={tab} onChange={setTab}/>
    {tab === "Equipped" ? <Inventory {...props} equippedOnly/> : <Panel title="Equipped Item Effects">
      {effects.length ? <ul className="wp-workspace-card-list">{effects.map(({ item, effect }) => <li key={item.id}>
        <h3>{effect.name}</h3><p className="wp-help">{item.name}</p><p className="wp-preserve-text">{effect.description}</p>
      </li>)}</ul> : <p className="wp-help">No effects from equipped items.</p>}
    </Panel>}
  </>;
}

function Inventory({ campaign, update, character, isDM, equippedOnly = false }: CharacterPage & { equippedOnly?: boolean }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [selection, setSelection] = useState("");
  const [assigning, setAssigning] = useState(false);
  const [removing, setRemoving] = useState(false);
  const holdings = campaign.holdings.filter(row => row.characterId === character.id).flatMap(holding => {
    const item = campaign.items.find(row => row.id === holding.itemId);
    return item ? [{ holding, item }] : [];
  });
  const categories = [...new Set(holdings.map(row => row.item.category).filter(Boolean))].sort();
  const filtered = holdings.filter(({ holding, item }) => (!equippedOnly || holding.equipped) &&
    (!category || item.category === category) && matchesSearch(query, item.name, item.description, item.category));
  const current = filtered.find(({ holding }) => holding.id === selection) ?? filtered[0];
  const image = campaign.images.find(row => row.id === current?.item.imageId);
  const weight = holdings.reduce((total, { item, holding }) => total + item.weight * holding.quantity, 0);
  return <>
    <Workspace sidebar={<Panel title={equippedOnly ? "Equipped" : "Full Inventory"}>
      <FilterInput label="Search inventory" value={query} onChange={setQuery}/>
      <FilterSelect label="Category" value={category} onChange={setCategory} options={[{ value: "", label: "All categories" }, ...categories.map(value => ({ value, label: value }))]}/>
      <div className="wp-index-list wp-inventory-lines">{filtered.map(({ item, holding }) => <IndexButton key={holding.id} selected={current?.holding.id === holding.id} onClick={() => setSelection(holding.id)} note={`× ${holding.quantity}${holding.equipped ? " · Equipped" : ""}`}>{item.name}</IndexButton>)}</div>
      <p className="wp-help">Carried weight {weight.toLocaleString(undefined, { maximumFractionDigits: 2 })}</p>
      {!equippedOnly && <div className="wp-compact-actions">{isDM && <Action disabled={!campaign.items.length} onClick={() => setAssigning(true)}>Assign item</Action>}<SetupLink to="/interface/commerce">Visit shops</SetupLink></div>}
    </Panel>}>
      {current ? <Panel title={current.item.name}>
        {image && <><img className="wp-workspace-thumbnail" src={image.source} alt={image.name}/>{image.credit && <p className="wp-help">{image.credit}</p>}</>}
        <dl className="wp-workspace-details wp-inventory-details">
          <dt>Quantity</dt><dd>{current.holding.quantity}</dd>
          <dt>Weight each</dt><dd>{current.item.weight}</dd>
          {current.item.category && <><dt>Category</dt><dd>{current.item.category}</dd></>}
          {current.item.rarity && <><dt>Rarity</dt><dd data-wp-rarity={rarityTone(current.item.rarity)}>{current.item.rarity}</dd></>}
          {current.item.armor > 0 && <><dt>Defense bonus</dt><dd>{current.item.armor}</dd></>}
          {current.item.damage && <><dt>Damage or effect</dt><dd>{current.item.damage}</dd></>}
        </dl>
        <RecordText text={current.item.description} html={current.item.editor?.html}/>
        <PageActions>
          <Action secondary onClick={() => update(state => ({ ...state, holdings: state.holdings.map(row => row.id === current.holding.id ? { ...row, equipped: !row.equipped } : row) }))}>{current.holding.equipped ? "Unequip" : "Equip"}</Action>
          <Action secondary onClick={() => setRemoving(true)}>Use / remove</Action>
        </PageActions>
      </Panel> : <EmptyState title={holdings.length ? "No matching items" : "No items yet"}>{equippedOnly ? "Equip an item from Full Inventory." : "Assign an item or visit the shops."}</EmptyState>}
      {character.inventory && !equippedOnly && <Panel title="Inventory notes"><p className="wp-preserve-text">{character.inventory}</p></Panel>}
    </Workspace>
    {assigning && <EditorDialog title="Assign item" fields={[
      { key: "itemId", label: "Item", type: "select", required: true, options: choicesFrom(campaign.items) },
      { key: "quantity", label: "Quantity", type: "number", min: 1, max: 1000000, default: 1, required: true },
    ]} close={() => setAssigning(false)} save={value => update(state => grantItem(state, character.id, value.itemId, value.quantity))}/>}
    {removing && current && <EditorDialog title={`Remove ${current.item.name}`} fields={[
      { key: "quantity", label: "Quantity", type: "number", min: 1, max: current.holding.quantity, default: 1, required: true },
    ]} close={() => setRemoving(false)} save={value => update(state => {
      const record = state.holdings.find(row => row.id === current.holding.id);
      if (!record || record.quantity < value.quantity) throw new Error("That quantity is no longer available.");
      return { ...state, holdings: state.holdings.map(row => row.id === record.id ? { ...row, quantity: row.quantity - value.quantity } : row).filter(row => row.quantity > 0) };
    })}/>}
  </>;
}

function PersonalMoney({ campaign, character, isDM }: CharacterPage) {
  const { partyBalance } = useWP4Cloud();
  const ledger = campaign.ledger.filter(row => row.characterId === character.id);
  return <Panel title="Money Tracker" actions={!isDM && <SetupLink to={TREASURY}>Open treasury</SetupLink>}>
    <div className="wp-feature-metrics"><Metric label="Character balance" value={gold(balance(campaign, character.id))}/><Metric label="Party balance" value={gold(partyBalance ?? balance(campaign))}/></div>
    {ledger.length ? <ul className="wp-workspace-card-list">
      {ledger.map(row => <li key={row.id}><strong>{row.title}</strong><p className="wp-help">{dateLabel(row.date)} · {row.amount > 0 ? "+" : ""}{gold(row.amount)}</p></li>)}
    </ul> : <p className="wp-help">No entries in this character's ledger.</p>}
  </Panel>;
}

const informationFields: FormField[] = [
  { key: "title", label: "Title", required: true },
  { key: "folder", label: "Folder", maxLength: 120 },
  { key: "body", label: "Information", type: "textarea" },
];

export function InformationFiles({ campaign, update, characterId, includeShared = false, isDM }: PageProps & Role & {
  characterId: string; includeShared?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [folder, setFolder] = useState("");
  const [selection, setSelection] = useState("");
  const [editing, setEditing] = useState<InformationRecord | "new" | null>(null);
  const records = campaign.information.filter(row => row.characterId === characterId || includeShared && !row.characterId);
  const folders = [...new Set(records.map(row => row.folder).filter(Boolean))].sort();
  const filtered = records.filter(row => (!folder || row.folder === folder) && matchesSearch(query, row.title, row.folder, row.body));
  const current = filtered.find(row => row.id === selection) ?? filtered[0];
  return <>
    <Workspace sidebar={<Panel title="Information folders">
      <FilterInput label="Search files" value={query} onChange={setQuery}/>
      <FilterSelect label="Folder" value={folder} onChange={setFolder} options={[{ value: "", label: "All files" }, ...folders.map(value => ({ value, label: value }))]}/>
      <div className="wp-index-list">{filtered.map(row => <IndexButton key={row.id} selected={current?.id === row.id} onClick={() => setSelection(row.id)} note={row.folder || "Unfiled"}>{row.title}</IndexButton>)}</div>
      <Action onClick={() => setEditing("new")}>New file</Action>
    </Panel>}>
      {current ? <Panel title={current.title} actions={(isDM || current.characterId === characterId) && <Action secondary onClick={() => setEditing(current)}>Edit file</Action>}>
        <p className="wp-help">{[current.folder, !current.characterId && "Shared"].filter(Boolean).join(" · ")}</p>
        <p className="wp-preserve-text">{current.body || "This file is empty."}</p>
      </Panel> : <EmptyState title={records.length ? "No matching files" : "No files yet"}>{records.length ? "Try a different search or folder." : "Add a file for notes or reference material."}</EmptyState>}
    </Workspace>
    {editing && <EditorDialog title={editing === "new" ? "New file" : "Edit file"} record={editing === "new" ? { folder } : editing} fields={informationFields} close={() => setEditing(null)} save={value => {
      const row = { ...value, id: editing === "new" ? id() : editing.id, characterId: editing === "new" ? characterId : editing.characterId } as InformationRecord;
      update(state => ({ ...state, information: putRecord(state.information, row) }));
      setSelection(row.id);
      setFolder("");
      setQuery("");
    }} remove={editing === "new" ? undefined : () => update(state => ({ ...state, information: state.information.filter(row => row.id !== editing.id) }))}/>}
  </>;
}
