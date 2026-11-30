import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, Route, Routes, useLocation, useNavigate, useSearchParams, Navigate } from "react-router";
import { ArrowDownToLine, ArrowLeft, ArrowRight, Check, Feather, LogOut, Moon, Plus, Settings, Sun, Trash2, Upload, Users, X } from "lucide-react";
import { ATTRIBUTES, id, newCharacter, parseCampaign, PROFILE_SUBTITLE_LIMIT, STORAGE_KEY, type Campaign, type Character, type Combatant, type Session } from "./model";
import { loadCampaign, saveCampaign } from "./storage";
import { applyAppearance, loadAppearance, loadProfileId, saveAppearance, saveProfileId, type Appearance } from "./appearance";
import { AppearanceSettings, ProfileSubtitleSettings } from "./appearance-page";
import { CampaignPages } from "./campaign-pages";
import { InterfaceHome } from "./interface-home";
import { LoginPage } from "./login-page";
import { HOME, SESSION_LOG, canonicalPath, isDMPath, sectionForPath, sectionTabs, sessionLogPath, sidebarLinks } from "./navigation";
import { readSession, startSession, endSession, sessionIsValid } from "./session";
import { putRecord } from "./campaign-model";
import { ArtworkCredits, FoldoutIndex, FoldoutMargin, FoldoutVine, bookPageTitle } from "./book-design";
import { SectionNavigation } from "./section-navigation";

type Kind = "character" | "session" | "combatant";
type Editable = Character | Session | Combatant;
type Editor = { kind: Kind; record?: Editable };
const collection = { character: "characters", session: "sessions" } as const;
const names = { character: "character", session: "session", combatant: "combatant" };

function Button({ children, onClick, secondary = false, type = "button", disabled = false }: { children: ReactNode; onClick?: () => void; secondary?: boolean; type?: "button" | "submit"; disabled?: boolean }) {
  return <button type={type} className={`wp-button ${secondary ? "secondary" : ""}`} onClick={onClick} disabled={disabled}>{children}</button>;
}
function Empty({ icon: Icon, title, children, action, label }: { icon: typeof Users; title: string; children: ReactNode; action?: () => void; label?: string }) {
  return <div className="wp-empty"><div className="wp-empty-icon"><Icon size={27} strokeWidth={1.25}/></div><h3>{title}</h3><p>{children}</p>{action && <Button secondary onClick={action}><Plus size={15}/>{label}</Button>}</div>;
}
function Modal({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} className="wp-dialog" aria-label={title} onCancel={close} onClick={e => { if (e.target === e.currentTarget) close(); }}><div className="wp-dialog-head"><div><span className="wp-eyebrow">WONDERLAND PROJECT 4</span><h2>{title}</h2></div><button className="wp-icon-button" onClick={close} aria-label="Close dialog"><X size={21}/></button></div>{children}</dialog>;
}
function Field({ label, name, value = "", type = "text", min, max, maxLength, required = false, multiline = false }: { label: string; name: string; value?: string | number; type?: string; min?: number; max?: number; maxLength?: number; required?: boolean; multiline?: boolean }) {
  return <label className={`wp-field ${multiline ? "wide" : ""}`}><span>{label}</span>{multiline ? <textarea name={name} defaultValue={value} maxLength={50000} rows={5}/> : <input name={name} type={type} defaultValue={value} required={required} min={min} max={max} maxLength={maxLength ?? (name === "title" ? 160 : name === "reward" ? 500 : 120)} pattern={required && type === "text" ? ".*\\S.*" : undefined}/>}</label>;
}
function today() { const date = new Date(); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`; }
function displayDate(value: string) { return new Date(`${value}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }); }

function RecordEditor({ editor, save, remove, close }: { editor: Editor; save: (record: Editable) => void; remove: () => void; close: () => void }) {
  const { kind } = editor;
  const [confirmDelete, setConfirmDelete] = useState(false);
  const record: any = editor.record ?? (kind === "character" ? newCharacter() : {});
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const text = (key: string) => String(data.get(key) ?? "").trim();
    const num = (key: string) => Number(data.get(key));
    const base = { id: record.id || id() };
    let next: Editable;
    if (kind === "character") next = { ...record, ...base, name: text("name"), profileSubtitle: text("profileSubtitle") || undefined, ancestry: text("ancestry"), calling: text("calling"), level: num("level"), hp: Math.min(num("hp"), num("maxHp")), maxHp: num("maxHp"), armor: num("armor"), movement: text("movement"), fatigue: Math.min(num("fatigue"), num("maxFatigue")), maxFatigue: num("maxFatigue"),
      stats: Object.fromEntries(ATTRIBUTES.map(key => [key, num(key)])) as Character["stats"], inventory: text("inventory"), abilities: text("abilities"), notes: text("notes") };
    else if (kind === "session") next = { ...base, title: text("title"), body: text("body"), date: text("date") };
    else next = { ...record, ...base, name: text("name"), initiative: num("initiative"), hp: Math.min(num("hp"), num("maxHp")), maxHp: num("maxHp") };
    save(next);
  };
  return <Modal title={`${editor.record ? "Edit" : "New"} ${names[kind]}`} close={close}><form onSubmit={submit}><div className="wp-form-grid">
    {["character", "combatant"].includes(kind) ? <Field label="Name" name="name" value={record.name} required/> : <Field label="Title" name="title" value={record.title} required/>}
    {kind === "character" && <>
      <Field label="Login subtitle" name="profileSubtitle" value={record.profileSubtitle} maxLength={PROFILE_SUBTITLE_LIMIT}/>
      <Field label="Ancestry" name="ancestry" value={record.ancestry}/><Field label="Calling" name="calling" value={record.calling}/>
      <Field label="Level" name="level" type="number" min={1} max={100} value={record.level} required/>
      <Field label="Current HP" name="hp" type="number" min={0} max={9999} value={record.hp} required/>
      <Field label="Maximum HP" name="maxHp" type="number" min={1} max={9999} value={record.maxHp} required/>
      <Field label="Base defense" name="armor" type="number" min={0} max={999} value={record.armor} required/>
      <Field label="Movement" name="movement" value={record.movement}/>
      <Field label="Fatigue" name="fatigue" type="number" min={0} max={9999} value={record.fatigue ?? 0}/>
      <Field label="Maximum fatigue" name="maxFatigue" type="number" min={0} max={9999} value={record.maxFatigue ?? 0}/>
      <div className="wp-attributes wide">{ATTRIBUTES.map(key => <Field key={key} label={key} name={key} type="number" min={0} max={99} value={record.stats[key]} required/>)}</div>
      <Field label="Inventory notes" name="inventory" value={record.inventory} multiline/><Field label="Ability notes" name="abilities" value={record.abilities} multiline/><Field label="Notes" name="notes" value={record.notes} multiline/>
    </>}
    {kind === "session" && <><Field label="Session date" name="date" type="date" value={record.date ?? today()} required/><Field label="What happened?" name="body" value={record.body} multiline/></>}
    {kind === "combatant" && <><Field label="Initiative" name="initiative" type="number" min={-99} max={999} value={record.initiative ?? 10} required/><Field label="Current HP" name="hp" type="number" min={0} max={9999} value={record.hp ?? 10} required/><Field label="Maximum HP" name="maxHp" type="number" min={1} max={9999} value={record.maxHp ?? 10} required/></>}
  </div><div className="wp-form-actions">{editor.record && kind !== "character" && (confirmDelete ? <button type="button" className="wp-danger" onClick={remove}>Confirm deletion</button> : <button type="button" className="wp-text-button danger" onClick={() => setConfirmDelete(true)}><Trash2 size={15}/>Delete</button>)}<div className="wp-action-spacer"/><Button secondary onClick={close}>Cancel</Button><Button type="submit"><Check size={15}/>Save {names[kind]}</Button></div></form></Modal>;
}

function Sessions({ campaign, edit }: { campaign: Campaign; edit: (kind: Kind, record?: Editable) => void }) {
  const [params] = useSearchParams();
  const sessionId = params.get("session");
  if (sessionId) {
    const session = campaign.sessions.find(row => row.id === sessionId);
    return <>
      <Link className="wp-inline-link wp-session-back" to={SESSION_LOG}>All sessions</Link>
      {session ? <article className="wp-panel wp-feature-panel">
        <div className="wp-feature-panel-head"><h2>{session.title}</h2><Button secondary onClick={() => edit("session", session)}>Edit session</Button></div>
        <p className="wp-help">{displayDate(session.date)}</p>
        <p className="wp-preserve-text">{session.body || "No notes added."}</p>
      </article> : <section className="wp-panel"><Empty icon={Feather} title="Session not found">This session is missing from the log.</Empty></section>}
    </>;
  }
  return campaign.sessions.length ? <div className="wp-timeline">{[...campaign.sessions].sort((a, b) => b.date.localeCompare(a.date)).map((session, index) => (
    <Link className="wp-session wp-record-button" key={session.id} to={sessionLogPath(session.id)}>
      <div className="wp-session-index">{String(campaign.sessions.length - index).padStart(2, "0")}</div>
      <div><span className="wp-eyebrow">{displayDate(session.date)}</span><h2>{session.title}</h2><p className="wp-session-body">{session.body || "No notes added."}</p><span className="wp-inline-link">Read session <ArrowRight size={14}/></span></div>
    </Link>
  ))}</div> : <section className="wp-panel"><Empty icon={Feather} title="No sessions yet" action={() => edit("session")} label="Record your first session">Record session dates and notes.</Empty></section>;
}

function download(data: string, filename: string) {
  const url = URL.createObjectURL(new Blob([data], { type: "application/json" }));
  const anchor = document.createElement("a"); anchor.href = url; anchor.download = filename; anchor.hidden = true;
  document.body.appendChild(anchor); anchor.click(); anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function CampaignSettings({ campaign, restore, rename, close }: { campaign: Campaign; restore: (value: Campaign) => void; rename: (name: string) => void; close: () => void }) {
  const [error, setError] = useState("");
  const [pending, setPending] = useState<Campaign | null>(null);
  const [name, setName] = useState(campaign.name);
  const [backupVisible, setBackupVisible] = useState(false);
  const importFile = async (file?: File) => {
    setPending(null); setError(""); if (!file) return;
    try { if (file.size > 5_000_000) throw new Error("Please choose a WP4 backup smaller than 5 MB."); setPending(parseCampaign(JSON.parse(await file.text()))); }
    catch (failure) { setError(failure instanceof SyntaxError ? "That file is not valid JSON. Your campaign has not been changed." : (failure as Error).message); }
  };
  return <Modal title="Your campaign" close={close}><div className="wp-settings-body"><form onSubmit={e => { e.preventDefault(); if (name.trim()) { rename(name.trim()); close(); } }}><label className="wp-field"><span>Campaign name</span><input value={name} onChange={e => setName(e.target.value)} maxLength={120} required pattern=".*\S.*"/></label><Button type="submit"><Check size={15}/>Save name</Button></form><div className="wp-settings-section"><h3>Export backup</h3><p>WP4 saves on this browser. Export a backup to keep a copy or move your campaign to another device.</p><Button secondary onClick={() => download(JSON.stringify(campaign, null, 2), `wp4-campaign-${today()}.json`)}><ArrowDownToLine size={16}/>Export WP4 backup</Button><button type="button" className="wp-text-button" onClick={() => setBackupVisible(value => !value)}>{backupVisible ? "Hide backup JSON" : "View backup JSON"}</button>{backupVisible && <div className="wp-backup-text"><p>If downloads are unavailable, copy this text into a .json file.</p><textarea className="wp-json-preview" aria-label="WP4 backup JSON" readOnly value={JSON.stringify(campaign,null,2)}/></div>}</div><div className="wp-settings-section"><h3>Restore a WP4 backup</h3><p>Choose a WP4 JSON file. You can review it before replacing the campaign in this browser.</p><label className="wp-file-label"><Upload size={16}/>Choose backup<input type="file" accept=".json,application/json" onChange={e => { void importFile(e.target.files?.[0]); e.target.value = ""; }}/></label>{error && <p role="alert" className="wp-form-error">{error}</p>}{pending && <div className="wp-restore-review"><strong>{pending.name}</strong><p>{pending.characters.length} characters · {pending.lore.length} codex entries · {pending.places.length} locations · {pending.sessions.length} sessions · {pending.encounter.combatants.length} combatants</p><p>This replaces the current WP4 campaign. Export it first if you want to keep it.</p><Button onClick={() => { restore(pending); close(); }}>Replace WP4 with this backup</Button></div>}</div></div></Modal>;
}

function initialProfileId() { return readSession({getItem:key=>window.sessionStorage.getItem(key)})?.profileId || loadProfileId(); }

export function WonderlandApp() {
  const [profileId, setProfileId] = useState(initialProfileId);
  const [appearance, setAppearance] = useState(() => loadAppearance(initialProfileId()));
  const [appearanceError, setAppearanceError] = useState<string | null>(null);
  const [loaded] = useState(() => {
    let saved: string | null = null;
    const initial = loadCampaign({ getItem: key => { saved = window.localStorage.getItem(key); return saved; } });
    return { ...initial, saved };
  });
  const [campaign, setCampaign] = useState(loaded.campaign);
  const [readError, setReadError] = useState(loaded.error);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [session, setSession] = useState(() => readSession({getItem:key => window.sessionStorage.getItem(key)}));
  const [editor, setEditor] = useState<Editor | null>(null);
  const [dialog, setDialog] = useState<"settings" | null>(null);
  const [externalChange, setExternalChange] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const previousCampaign = useRef(loaded.campaign);
  const currentCampaign = useRef(loaded.campaign);
  const lastSaved = useRef<string | null>(loaded.saved);
  const path = canonicalPath(location.pathname);
  const validSession = sessionIsValid(session, campaign.characters.map(character => character.id));
  const isDM = session?.profileId === "dm";
  const isLogin = path === "/";
  const isHome = path === HOME;
  const section = sectionForPath(path);
  const extraPage = sidebarLinks.find(link => link.to === path);
  const title = isLogin ? "Login" : isHome ? "Interface" : bookPageTitle(path,section?.label || extraPage?.label || "Page not found");
  const changeAppearance = (value: Appearance) => {
    applyAppearance(value);setAppearance(value);setAppearanceError(saveAppearance(value,profileId));
  };
  const chooseProfile = (nextId:string) => {
    const next=loadAppearance(nextId);setProfileId(nextId);setAppearance(next);applyAppearance(next);setAppearanceError(saveProfileId(nextId));
  };
  const logout = () => {
    endSession({removeItem:key=>window.sessionStorage.removeItem(key)});setSession(null);setEditor(null);setDialog(null);navigate("/",{replace:true});
  };
  const login = (nextId:string) => {
    if(nextId !== "dm" && !campaign.characters.some(character => character.id === nextId))throw new Error("This profile is no longer available.");
    const nextSession=startSession({setItem:(key,value)=>window.sessionStorage.setItem(key,value)},nextId);
    chooseProfile(nextId);setSession(nextSession);
    const requested=(location.state as {from?:string}|null)?.from;
    navigate(requested?.startsWith("/interface") && (nextId==="dm" || !isDMPath(requested.split("?")[0])) ? requested : HOME,{replace:true});
  };
  useEffect(() => {
    if(profileId && profileId!=="dm" && !campaign.characters.some(character => character.id===profileId))chooseProfile("");
    if(session && !validSession){endSession({removeItem:key=>window.sessionStorage.removeItem(key)});setSession(null);}
  },[profileId,campaign.characters,validSession,session]);
  useEffect(() => {document.title=`Wonderland Project 4 · ${title}`;window.scrollTo(0,0);},[path,title]);
  useEffect(() => {
    if(campaign===previousCampaign.current || readError || externalChange)return;
    previousCampaign.current=campaign;
    setSaveError(persistCampaign(campaign));
  },[campaign,readError,externalChange]);
  useEffect(() => {
    const changed=(event:StorageEvent)=>{if(event.key===STORAGE_KEY||event.key===null)setExternalChange(true);};
    window.addEventListener("storage",changed);return()=>window.removeEventListener("storage",changed);
  },[]);
  const update = (change: (value: Campaign) => Campaign) => {
    const next = change(currentCampaign.current);
    if (next === currentCampaign.current) return;
    currentCampaign.current = next;
    setCampaign(next);
  };
  function persistCampaign(value: Campaign) {
    return saveCampaign({ setItem: (key, serialized) => {
      window.localStorage.setItem(key, serialized);
      lastSaved.current = serialized;
    } }, value);
  }
  const commitCommerce = (change: (value: Campaign) => Campaign) => {
    if (readError || externalChange) throw new Error("Reload the latest campaign before recording this transaction.");
    let saved;
    try { saved = window.localStorage.getItem(STORAGE_KEY); }
    catch { throw new Error("Browser storage is unavailable. Reload and try again."); }
    if (saved !== lastSaved.current) {
      setExternalChange(true);
      throw new Error("The campaign changed in another tab. Reload to record this transaction.");
    }
    const next = change(currentCampaign.current);
    if (persistCampaign(next)) throw new Error("The transaction could not be saved. Try again when browser storage is available.");
    previousCampaign.current = next;
    setSaveError(null);
    update(() => next);
  };
  const edit=(kind:Kind,record?:Editable)=>setEditor({kind,record});
  const saveRecord=(record:Editable)=>{
    if(!editor)return;
    update(c=>{
      if(editor.kind==="combatant") return { ...c, encounter: { ...c.encounter, combatants: putRecord(c.encounter.combatants, record as Combatant) } };
      const key=collection[editor.kind];const rows=c[key] as Editable[];
      return { ...c, [key]: putRecord(rows, record) };
    });setEditor(null);
  };
  const removeRecord=()=>{
    if(!editor?.record || editor.kind === "character")return;
    const recordId=editor.record.id;
    update(c=>{
      if(editor.kind==="combatant")return {...c,encounter:{...c.encounter,activeId:c.encounter.activeId===recordId?null:c.encounter.activeId,combatants:c.encounter.combatants.filter(row=>row.id!==recordId)}};
      return {
        ...c, sessions: c.sessions.filter(row => row.id !== recordId),
        calendarEvents: c.calendarEvents.map(row => row.sessionId === recordId ? { ...row, sessionId: "" } : row),
      };
    });setEditor(null);
  };
  const profileName=profileId==="dm"?"DM":campaign.characters.find(character=>character.id===profileId)?.name||"Campaign";
  const actions:Record<string,{kind:Kind;label:string}>={
    "/interface/session-log":{kind:"session",label:"Record session"},
  };
  const action=actions[path];
  const tabs=section?.id && !path.startsWith("/interface/wiki-editor/") ? sectionTabs[section.id as keyof typeof sectionTabs] : undefined;
  const requestedCharacter = isDM && section?.id === "personal" ? new URLSearchParams(location.search).get("character") : null;
  const personalSearch = requestedCharacter ? `?character=${encodeURIComponent(requestedCharacter)}` : "";
  if(path!==location.pathname.replace(/\/$/,"") && !(path==="/"&&location.pathname==="/"))return <Navigate replace to={path+location.search}/>;
  if(isLogin)return <LoginPage campaign={campaign} appearance={appearance} lastProfileId={profileId} onLogin={login} onToggleMode={()=>changeAppearance({...appearance,mode:appearance.mode==="light"?"dark":"light"})}/>;
  if(!validSession)return <Navigate replace to="/" state={{from:path+location.search}}/>;
  const denied=!isDM&&isDMPath(path);
  return <div className={`wp-app wp-matched-layout wp-briar-layout wp-foldout-layout ${isHome?"wp-briar-home":"wp-briar-chapter"}`}>
    <a className="wp-skip" href="#wp-main">Skip to content</a>
    <div className="wp-main-wrap"><header className="wp-topbar">
      <div className="wp-topbar-left">{isHome?<Link to={HOME} className="wp-interface-brand"><img src="/wp4-mark.svg" alt=""/>WP4</Link>:<Link className="wp-back-link" to={HOME}><ArrowLeft size={16}/>Back to Interface</Link>}<span className="wp-topbar-slash">/</span><span>{title}</span></div>
      <div className="wp-topbar-right">{(readError||saveError||externalChange)&&<span className="wp-save-status warning"><span/>{readError||externalChange?"Saving paused":"Not saved"}</span>}<button className="wp-icon-button" onClick={()=>changeAppearance({...appearance,mode:appearance.mode==="light"?"dark":"light"})} aria-label={`Switch to ${appearance.mode==="light"?"dark":"light"} mode`}>{appearance.mode==="light"?<Moon size={18}/>:<Sun size={18}/>}</button><Link className="wp-user-label" to="/interface/customization">{profileName}</Link><button className="wp-icon-button" aria-label="Log out" onClick={logout}><LogOut size={18}/></button></div>
    </header><div className="wp-book-spread" data-wp4-section={section?.id}><FoldoutIndex isDM={isDM} activeId={section?.id}/><main id="wp-main" className="wp-main wp-book-leaf" tabIndex={-1}>
      {appearanceError&&<div className="wp-alert" role="alert">{appearanceError}</div>}
      {(readError||saveError)&&<div className="wp-alert" role="alert"><p>{readError||saveError}</p>{readError&&<button onClick={()=>{try{download(window.localStorage.getItem(STORAGE_KEY)||"null","wp4-recovery.json");}catch{setSaveError("Browser storage is unavailable.");}}}>Download saved data</button>}<button onClick={()=>setDialog("settings")}>Open backups</button></div>}
      {externalChange&&<div className="wp-alert" role="alert"><p>WP4 changed in another tab. Saving is paused.</p><button onClick={()=>setDialog("settings")}>Export this version</button><button onClick={()=>window.location.reload()}>Reload latest</button></div>}
      <FoldoutVine/><div className="wp-page-heading"><div><h1>{isHome?<>Wonderland<span className="wp-foldout-project">Project 4</span></>:title}</h1></div>{action&&!(action.kind==="character"&&!isDM)?<Button onClick={()=>edit(action.kind)}><Plus size={17}/>{action.label}</Button>:isDM&&!isHome?<button className="wp-campaign-select" onClick={()=>setDialog("settings")}><span>Campaign settings</span><Settings size={15}/></button>:null}</div>
      {!denied&&tabs&&section&&<SectionNavigation key={path} section={section.label} path={path} title={title} tabs={tabs}
        search={personalSearch} foldout={section.id==="dm"}/>}
      {denied?<section className="wp-panel wp-feature-panel"><h2>DM profile required</h2><p>Use the DM profile to manage this section.</p><Button secondary onClick={logout}>Switch profile</Button></section>:<Routes>
        <Route path="interface" element={<InterfaceHome campaign={campaign} profileName={profileName} isDM={isDM} onLogout={logout} onSettings={()=>setDialog("settings")}/>}/>
        <Route path="interface/customization" element={<>
          <ProfileSubtitleSettings campaign={campaign} update={update} profileId={profileId}/>
          <AppearanceSettings appearance={appearance} change={changeAppearance} profileName={profileName}/>
        </>}/>
        <Route path="interface/session-log" element={<Sessions campaign={campaign} edit={edit}/>}/>
        <Route path="*" element={<CampaignPages campaign={campaign} update={update} commitCommerce={commitCommerce} editCharacter={character=>edit("character",character)}
          editCombatant={actor=>edit("combatant",actor)} openSettings={()=>setDialog("settings")} profileId={session?.profileId} isDM={isDM}
          status={readError || externalChange ? "Saving paused" : saveError ? "Save failed" : "Available"}/>}/>
      </Routes>}
      <footer className="wp-footer"><span>WONDERLAND PROJECT 4</span><span>Local campaign</span></footer>
    </main><FoldoutMargin/></div><ArtworkCredits/></div>
    {editor&&<RecordEditor editor={editor} close={()=>setEditor(null)} save={saveRecord} remove={removeRecord}/>}
    {dialog==="settings"&&<CampaignSettings campaign={campaign} close={()=>setDialog(null)} rename={name=>update(c=>({...c,name}))} restore={value=>{setReadError(null);setExternalChange(false);update(()=>value);}}/>}
  </div>;
}
