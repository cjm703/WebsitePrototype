import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { ArrowDown, ArrowRight, ArrowUp, BookOpen, Boxes, CalendarDays, Cog, Folder, Users } from "lucide-react";
import { normalizeAppearance, type Appearance } from "./appearance";
import { AppearanceSettings } from "./appearance-page";
import { useWP4Cloud } from "./cloud-context";
import { SETTING } from "./cloud-model";
import { armorClass, imageSource, putRecord, type CampaignImage, type CampaignTag, type GameScore, type Notice as CampaignNotice } from "./campaign-model";
import { RecordGoldDialog } from "./economy-pages";
import { id, type Character } from "./model";
import { MANAGE_RECEIPTS, TREASURY } from "./navigation";
import { InformationFiles } from "./personal-files";
import { Action, EditorDialog, EmptyState, EntityManager, Metric, ModalFrame, Notice, PageActions, Panel, SetupLink, dateLabel, localDate, type PageProps } from "./ui";
import { FilterInput, FilterSelect, IndexButton, PERSONAL_PATH, SubTabs, Workspace, choicesFrom, matchesSearch, optionList } from "./workspace";

const dmPath = "/interface/dm-area";
export const arcadeGames = ["Rune memory", "High or low"] as const;
export type StorageStatus = "Available" | "Saving paused" | "Save failed";

const departments = [
  { title: "Players", icon: Users, tools: [["Players", "players"], ["Information", "information"], ["Customization", "customization"]] },
  { title: "Campaign content", icon: BookOpen, tools: [["Wiki Studio", "wiki"], ["News", "news"], ["Tags", "tags"], ["Investigations", "/interface/cases"]] },
  { title: "Library", icon: Folder, tools: [["Manage items", "library"], ["Manage cards", "cards"], ["Node trees", "nodes"], ["Image storage", "images"]] },
  { title: "Commerce", icon: Boxes, tools: [["Shops & stock", "/interface/commerce"], ["Treasury", TREASURY], ["Manage receipts", MANAGE_RECEIPTS]] },
  { title: "Campaign tools", icon: CalendarDays, tools: [["Calendar & Weather", "calendar"], ["Map", "/interface/intelli-maps"], ["Combat", "/interface/combat"]] },
  { title: "Administration", icon: Cog, tools: [["System status", "status"], ["Arcade manager", "arcade"]] },
];

export function CampaignTools(props: PageProps & { openSettings: () => void }) {
  const [params] = useSearchParams();
  const { campaign, openSettings } = props;
  if (params.get("tab") === "notices") return <ManageNews {...props}/>;
  return <>
    <Panel title={campaign.name === "New campaign" ? "Campaign setup" : campaign.name} actions={<Action secondary onClick={openSettings}>Campaign name & backups</Action>}>
      <div className="wp-feature-metrics">
        <Metric label="Players" value={campaign.characters.length}/>
        <Metric label="Wiki articles" value={campaign.lore.length}/>
        <Metric label="Locations" value={campaign.places.length}/>
        <Metric label="Open cases" value={campaign.investigations.filter(row => row.status === "Open").length}/>
      </div>
    </Panel>
    <div className="wp-cards wp-dm-departments">{departments.map(group => <Panel title={group.title} key={group.title}>
      <group.icon className="wp-dm-department-icon" size={20} aria-hidden="true"/>
      <ul className="wp-dm-tool-list">{group.tools.map(([label, path]) =>
        <li key={path}><Link to={path.startsWith("/") ? path : `${dmPath}/${path}`}>{label}<ArrowRight size={14} aria-hidden="true"/></Link></li>)}</ul>
    </Panel>)}</div>
  </>;
}

export function PlayersAdmin({ campaign, update, edit }: PageProps & { edit: (character?: Character) => void }) {
  const [tab, setTab] = useState("Active profiles");
  const [selected, setSelected] = useState("");
  const [query, setQuery] = useState("");
  const [archive, setArchive] = useState(false);
  const [goldAccount, setGoldAccount] = useState("");
  const [accessProfile, setAccessProfile] = useState<Character | null>(null);
  const active = tab === "Active profiles";
  const records = (active ? campaign.characters : campaign.archivedCharacters)
    .filter(row => matchesSearch(query, row.name, row.ancestry, row.calling));
  const character = records.find(row => row.id === selected) ?? records[0];
  const changeTab = (tab: string) => { setTab(tab); setSelected(""); setQuery(""); };
  const move = (delta: number) => update(state => {
    const index = state.characters.findIndex(row => row.id === character?.id);
    const destination = index + delta;
    if (index < 0 || destination < 0 || destination >= state.characters.length) return state;
    const characters = state.characters.slice();
    [characters[index], characters[destination]] = [characters[destination], characters[index]];
    return { ...state, characters };
  });
  return <>
    <SubTabs label="Profile state" options={["Active profiles", "Archived profiles"]} value={tab} onChange={changeTab}/>
    <Workspace sidebar={<Panel title="Player profiles">
      <FilterInput label="Find a profile" value={query} onChange={setQuery}/>
      <div className="wp-index-list">{records.map(row =>
        <IndexButton key={row.id} selected={character?.id === row.id} onClick={() => setSelected(row.id)} note={row.calling || `Level ${row.level}`}>{row.name}</IndexButton>)}</div>
      {active && <Action onClick={() => edit()}>New player</Action>}
    </Panel>}>
      {character ? <Panel title={character.name} actions={active && <div className="wp-compact-actions">
        <Action secondary onClick={() => setAccessProfile(character)}>Access code</Action>
        <Action secondary onClick={() => setGoldAccount(character.id)}>Record gold</Action>
        <Action secondary onClick={() => edit(character)}>Edit profile</Action>
      </div>}>
        <p className="wp-help">{[character.ancestry, character.calling, `Level ${character.level}`].filter(Boolean).join(" · ")}</p>
        <div className="wp-feature-metrics">
          <Metric label="Hit points" value={`${character.hp} / ${character.maxHp}`}/>
          <Metric label="Defense" value={armorClass(campaign, character)}/>
          <Metric label="Wounds" value={character.wounds ?? 0}/>
          {character.movement && <Metric label="Movement" value={character.movement}/>}
          {Boolean(character.maxFatigue) && <Metric label="Fatigue" value={`${character.fatigue ?? 0} / ${character.maxFatigue}`}/>}
        </div>
        {active ? <PageActions>
          <SetupLink to={`${PERSONAL_PATH}?character=${encodeURIComponent(character.id)}`}>Open Personal Files</SetupLink>
          <Action secondary aria-label="Move profile up" disabled={campaign.characters[0]?.id === character.id} onClick={() => move(-1)}><ArrowUp size={15}/></Action>
          <Action secondary aria-label="Move profile down" disabled={campaign.characters.at(-1)?.id === character.id} onClick={() => move(1)}><ArrowDown size={15}/></Action>
          <button type="button" className="wp-text-button danger" onClick={() => setArchive(true)}>Archive profile</button>
        </PageActions> : <Action onClick={() => {
          update(state => {
            const archived = state.archivedCharacters.find(row => row.id === character.id);
            return archived ? { ...state, characters: [...state.characters, archived], archivedCharacters: state.archivedCharacters.filter(row => row.id !== character.id) } : state;
          });
          changeTab("Active profiles");
          setSelected(character.id);
        }}>Restore profile</Action>}
      </Panel> : <EmptyState title={query ? "No matching profiles" : active ? "No players yet" : "No archived profiles"}>
        {query ? "Try a different search." : active ? "Create a profile to add players to the campaign." : "Archived players will appear here."}
      </EmptyState>}
    </Workspace>
    {goldAccount && <RecordGoldDialog accountId={goldAccount} update={update} close={() => setGoldAccount("")}/>}
    {accessProfile && <PlayerAccessDialog profile={accessProfile} close={() => setAccessProfile(null)}/>}
    {archive && character && <EditorDialog title="Archive profile" fields={[]} submitLabel="Archive profile" close={() => setArchive(false)} save={() => {
      update(state => {
        const current = state.characters.find(row => row.id === character.id);
        if (!current) return state;
        const combatants = state.encounter.combatants.filter(row => row.characterId !== character.id);
        const activeId = combatants.some(row => row.id === state.encounter.activeId) ? state.encounter.activeId : null;
        return {
          ...state, characters: state.characters.filter(row => row.id !== character.id),
          archivedCharacters: [...state.archivedCharacters, current], encounter: { ...state.encounter, combatants, activeId },
        };
      });
      changeTab("Archived profiles");
      setSelected(character.id);
    }}><p className="wp-preserve-text wide">{character.name} will move out of the active roster. You can restore this profile later.</p></EditorDialog>}
  </>;
}

function PlayerAccessDialog({ profile, close }: { profile: Character; close: () => void }) {
  const { connection } = useWP4Cloud();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [pending, setPending] = useState(false);
  const issue = async () => {
    if (!connection || pending) return;
    setError("");
    setPending(true);
    try { setCode(await connection.issueCode(profile.id)); }
    catch (failure) { setError((failure as Error).message); }
    finally { setPending(false); }
  };
  return <ModalFrame title={`Access code for ${profile.name}`} close={close}>
    <div className="wp-feature-modal-body">
      {code ? <>
        <label className="wp-field"><span>Player access code</span><input readOnly value={code} onFocus={event => event.target.select()}/></label>
        <Action secondary onClick={async () => {
          try { await navigator.clipboard.writeText(code); setCopied(true); }
          catch { setError("Select and copy the access code."); }
        }}>{copied ? "Copied" : "Copy code"}</Action>
        <p className="wp-help">Share this code with the player so they can sign in.</p>
      </> : <>
        <p className="wp-preserve-text">A new code replaces any earlier code and signs this player out on their devices.</p>
        <Action disabled={pending} onClick={() => { void issue(); }}>{pending ? "Generating…" : "Generate access code"}</Action>
      </>}
      {error && <p className="wp-form-error" role="alert">{error}</p>}
    </div>
  </ModalFrame>;
}

export function SystemStatus({ campaign, openSettings, status = "Available" }: PageProps & { openSettings: () => void; status?: StorageStatus }) {
  const bytes = new TextEncoder().encode(JSON.stringify(campaign)).length;
  return <>
    <Panel title="System status" actions={<Action secondary onClick={openSettings}>Open backups</Action>}>
      <div className="wp-feature-metrics">
        <Metric label="Supabase" value={status}/>
        <Metric label="Campaign size" value={bytes < 1024 ? `${bytes} bytes` : `${(bytes / 1024).toFixed(1)} KB`}/>
        <Metric label="Backup format" value={`WP4 v${campaign.version}`}/>
      </div>
      <p className="wp-help">Campaign records sync through Supabase.</p>
    </Panel>
    <Panel title="Campaign records">
      <dl className="wp-workspace-details">
        <dt>Active profiles</dt><dd>{campaign.characters.length}</dd>
        <dt>Archived profiles</dt><dd>{campaign.archivedCharacters.length}</dd>
        <dt>Items and cards</dt><dd>{campaign.items.length + campaign.abilities.length}</dd>
        <dt>Articles and files</dt><dd>{campaign.lore.length + campaign.information.length}</dd>
        <dt>Sessions</dt><dd>{campaign.sessions.length}</dd>
      </dl>
    </Panel>
  </>;
}

export function ManageInformation(props: PageProps) {
  const [characterId, setCharacterId] = useState("");
  return <>
    <PageActions><FilterSelect label="File collection" value={characterId} onChange={setCharacterId} options={[
      { value: "", label: "Shared campaign files" }, ...choicesFrom(props.campaign.characters),
    ]}/></PageActions>
    <InformationFiles key={characterId || "shared"} {...props} characterId={characterId} isDM/>
  </>;
}

export function ManageNews({ campaign, update }: PageProps) {
  return <EntityManager<CampaignNotice> title="News" singular="notice" rows={campaign.notices} fields={[
    { key: "title", label: "Title", required: true },
    { key: "category", label: "Category", maxLength: 120, default: "News" },
    { key: "date", label: "Date", type: "date", default: localDate() },
    { key: "body", label: "Message", type: "textarea" },
  ]} save={row => update(state => ({ ...state, notices: putRecord(state.notices, row) }))}
    remove={row => update(state => ({ ...state, notices: state.notices.filter(notice => notice.id !== row.id) }))}/>;
}

export function ManageTags({ campaign, update }: PageProps) {
  return <EntityManager<CampaignTag> title="Tags" singular="tag" rows={campaign.tags} fields={[
    { key: "name", label: "Tag name", required: true }, { key: "description", label: "Description", type: "textarea" },
  ]} save={row => update(state => {
    if (state.tags.some(tag => tag.name.toLowerCase() === row.name.toLowerCase() && tag.id !== row.id)) throw new Error("A tag with this name already exists.");
    return { ...state, tags: putRecord(state.tags, row) };
  })} remove={row => update(state => ({
    ...state, tags: state.tags.filter(tag => tag.id !== row.id),
    lore: state.lore.map(entry => entry.tagIds?.includes(row.id) ? { ...entry, tagIds: entry.tagIds.filter(id => id !== row.id) } : entry),
  }))} describe={row => <p>{campaign.lore.filter(entry => entry.tagIds?.includes(row.id)).length} articles<br/>{row.description}</p>}/>;
}

export function ImageStorage({ campaign, update }: PageProps) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState("");
  const [editing, setEditing] = useState<CampaignImage | "new" | null>(null);
  const [upload, setUpload] = useState("");
  const [uploadState, setUploadState] = useState("");
  const rows = campaign.images.filter(row => matchesSearch(query, row.name, row.credit));
  const image = rows.find(row => row.id === selected) ?? rows[0];
  const edit = (value: CampaignImage | "new") => { setUpload(""); setUploadState(""); setEditing(value); };
  return <>
    <Workspace sidebar={<Panel title="Image library">
      <FilterInput label="Search images" value={query} onChange={setQuery}/>
      <div className="wp-index-list">{rows.map(row =>
        <IndexButton key={row.id} selected={image?.id === row.id} onClick={() => setSelected(row.id)}>{row.name}</IndexButton>)}</div>
      <Action onClick={() => edit("new")}>Add image</Action>
    </Panel>}>
      {image ? <Panel title={image.name} actions={<Action secondary onClick={() => edit(image)}>Edit image</Action>}>
        <figure><img className="wp-workspace-thumbnail" src={image.source} alt={image.name}/>
          {image.credit && <figcaption className="wp-help">{image.credit}</figcaption>}
        </figure>
      </Panel> : <EmptyState title={query ? "No matching images" : "No stored images"}>{query ? "Try a different search." : "Add an image to use it on a map, card, or item."}</EmptyState>}
    </Workspace>
    {editing && <EditorDialog title={editing === "new" ? "Add image" : "Edit image"} fields={[
      { key: "name", label: "Image name", required: true },
      { key: "url", label: "Image URL", maxLength: 2000 },
      { key: "credit", label: "Credit and license", maxLength: 500 },
    ]} record={editing === "new" ? {} : { name: editing.name, credit: editing.credit, url: editing.source.startsWith("data:") ? "" : editing.source }}
      close={() => setEditing(null)} save={value => {
        if (uploadState === "Reading image…") throw new Error("Wait for the image to finish loading.");
        if (uploadState && !upload) throw new Error(uploadState);
        const source = upload || value.url || (editing !== "new" && editing.source.startsWith("data:") ? editing.source : "");
        if (!imageSource(source)) throw new Error("Upload a supported image or enter an HTTP or HTTPS image URL.");
        const record = { id: editing === "new" ? id() : editing.id, name: value.name, source, credit: value.credit };
        update(state => ({ ...state, images: putRecord(state.images, record) }));
        setSelected(record.id);
        setQuery("");
      }} remove={editing === "new" ? undefined : () => update(state => {
        if ([state.map, ...state.mapSheets, ...state.items, ...state.abilities].some(row => row.imageId === editing.id) ||
          state.lore.some(row => row.coverImageId === editing.id || row.blocks?.some(block => block.type === "image" && block.imageId === editing.id))) {
          throw new Error("Remove references to this image from maps, items, cards, and articles first.");
        }
        return { ...state, images: state.images.filter(row => row.id !== editing.id) };
      })}>
      <label className="wp-field wide"><span>Image file</span><input type="file" accept="image/png,image/jpeg,image/gif,image/webp" onChange={event => {
        const file = event.target.files?.[0];
        setUpload("");
        if (!file) { setUploadState(""); return; }
        if (file.size > 330000 || !["image/png", "image/jpeg", "image/gif", "image/webp"].includes(file.type)) {
          setUploadState("Choose a PNG, JPEG, GIF, or WebP under 330 KB.");
          return;
        }
        setUploadState("Reading image…");
        const input = event.currentTarget;
        const reader = new FileReader();
        reader.onload = () => {
          if (input.files?.[0] !== file) return;
          if (!imageSource(reader.result)) { setUploadState("The file could not be read as an image."); return; }
          setUpload(reader.result);
          setUploadState(file.name);
        };
        reader.onerror = () => { if (input.files?.[0] === file) setUploadState("The file could not be read."); };
        reader.readAsDataURL(file);
      }}/>
        <small>{uploadState || "PNG, JPEG, GIF, or WebP up to 330 KB. Use images you have permission to use."}</small>
      </label>
    </EditorDialog>}
  </>;
}

export function ManageAppearance({ campaign }: PageProps) {
  const [profileId, setProfileId] = useState(campaign.characters[0]?.id || "");
  const profile = campaign.characters.find(row => row.id === profileId);
  return <>
    <PageActions>
      <FilterSelect label="Player profile" value={profileId} onChange={setProfileId} options={[{ value: "", label: "Choose a profile" }, ...choicesFrom(campaign.characters)]}/>
      <SetupLink to="/interface/customization">Edit DM display settings</SetupLink>
    </PageActions>
    {profile ? <ProfileAppearance key={profile.id} profile={profile}/> : <EmptyState title="No player selected">Choose a player to edit their light and dark colors.</EmptyState>}
  </>;
}

function ProfileAppearance({ profile }: { profile: Character }) {
  const { connection } = useWP4Cloud();
  const [appearance, setAppearance] = useState<Appearance | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let mounted = true;
    connection?.getSetting(SETTING.appearance, profile.id).then(value => {
      if (mounted) setAppearance(normalizeAppearance(value as Partial<Appearance> | null));
    }).catch(failure => { if (mounted) setError((failure as Error).message); });
    return () => { mounted = false; };
  }, [connection, profile.id, retry]);
  if (error) return <Panel title="Display settings"><p className="wp-form-error" role="alert">{error}</p>
    <Action secondary onClick={() => { setError(""); setRetry(value => value + 1); }}>Try again</Action></Panel>;
  if (!appearance) return <p className="wp-help" role="status">Loading display settings…</p>;
  return <AppearanceSettings profileLink={false} profileName={profile.name} appearance={appearance} change={value => {
    setAppearance(value);
    connection?.setSetting(SETTING.appearance, value, profile.id);
  }}/>;
}

export function ArcadeManager({ campaign, update }: PageProps) {
  const [removing, setRemoving] = useState<GameScore | null>(null);
  const [filter, setFilter] = useState("All games");
  const scores = campaign.scores.filter(row => filter === "All games" || row.game === filter).slice().sort((a, b) => b.score - a.score);
  return <>
    <Panel title="Games" actions={<SetupLink to="/interface/game">Open Arcade</SetupLink>}>
      {arcadeGames.map(game => <label className="wp-workspace-toggle" key={game}>
        <input type="checkbox" checked={!campaign.arcade.hiddenGames.includes(game)} onChange={event => update(state => ({
          ...state, arcade: { hiddenGames: event.target.checked ? state.arcade.hiddenGames.filter(row => row !== game) : [...state.arcade.hiddenGames, game] },
        }))}/>{game}
      </label>)}
    </Panel>
    <Panel title="Scores">
      <FilterSelect label="Game" value={filter} onChange={setFilter} options={optionList("All games", ...arcadeGames)}/>
      {scores.length ? <ul className="wp-workspace-card-list">{scores.map(row => <li key={row.id} className="wp-score-entry">
        <div><strong>{row.game} · {row.score}</strong><p className="wp-help">
          {campaign.characters.find(character => character.id === row.characterId)?.name ??
            campaign.archivedCharacters.find(character => character.id === row.characterId)?.name ?? "Campaign"} · {dateLabel(row.date)}
        </p></div>
        <button type="button" className="wp-text-button danger" onClick={() => setRemoving(row)}>Remove score</button>
      </li>)}</ul> : <p className="wp-help">No scores in this list.</p>}
    </Panel>
    {removing && <EditorDialog title="Remove score" fields={[]} submitLabel="Remove score" close={() => setRemoving(null)}
      save={() => update(state => ({ ...state, scores: state.scores.filter(row => row.id !== removing.id) }))}>
      <p className="wp-preserve-text wide">{removing.game} · {removing.score}</p>
    </EditorDialog>}
  </>;
}
