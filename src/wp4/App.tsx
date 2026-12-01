import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { Link, Route, Routes, useLocation, useNavigate, useSearchParams, Navigate } from "react-router";
import { ArrowDownToLine, ArrowLeft, ArrowRight, Check, Feather, LogOut, Moon, Plus, Settings, Sun, Trash2, Upload, Users, X } from "lucide-react";
import { ATTRIBUTES, id, newCharacter, profileSubtitle, PROFILE_SUBTITLE_LIMIT, type Campaign, type Character, type Combatant, type Session } from "./model";
import { applyAppearance, normalizeAppearance, type Appearance } from "./appearance";
import { CustomizationPage } from "./customization-page";
import { profileDecoration } from "./customization-model";
import { playWP4Sound } from "./customization-sounds";
import { CampaignPages } from "./campaign-pages";
import { InterfaceHome } from "./interface-home";
import { LoginPage } from "./login-page";
import { CUSTOMIZATION, HOME, SESSION_LOG, canonicalPath, isDMPath, sectionForPath, sectionTabs, sessionLogPath, sidebarLinks } from "./navigation";
import { putRecord } from "./campaign-model";
import { ArtworkCredits, FoldoutIndex, FoldoutMargin, FoldoutVine, bookPageTitle } from "./book-design";
import { SectionNavigation } from "./section-navigation";
import { CloudConnection } from "./cloud-connection";
import { WP4CloudContext } from "./cloud-context";
import { cloudCampaign, SETTING, type ImportedSetting } from "./cloud-model";
import { readBrowserBackup } from "./legacy-backup";
import { heraldicMarks, isHeraldicMark } from "./heraldry";
import { ChronicleDate, ProfileAvatar } from "./ledger-ornaments";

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
    const mark = data.get("heraldicMark");
    let next: Editable;
    if (kind === "character") next = { ...record, ...base, name: text("name"), profileSubtitle: text("profileSubtitle") || undefined, heraldicMark: isHeraldicMark(mark) ? mark : undefined, ancestry: text("ancestry"), calling: text("calling"), level: num("level"), hp: Math.min(num("hp"), num("maxHp")), maxHp: num("maxHp"), armor: num("armor"), movement: text("movement"), fatigue: Math.min(num("fatigue"), num("maxFatigue")), maxFatigue: num("maxFatigue"),
      stats: Object.fromEntries(ATTRIBUTES.map(key => [key, num(key)])) as Character["stats"], inventory: text("inventory"), abilities: text("abilities"), notes: text("notes") };
    else if (kind === "session") next = { ...base, title: text("title"), body: text("body"), date: text("date") };
    else next = { ...record, ...base, name: text("name"), initiative: num("initiative"), hp: Math.min(num("hp"), num("maxHp")), maxHp: num("maxHp") };
    save(next);
  };
  return <Modal title={`${editor.record ? "Edit" : "New"} ${names[kind]}`} close={close}><form onSubmit={submit}><div className="wp-form-grid">
    {["character", "combatant"].includes(kind) ? <Field label="Name" name="name" value={record.name} required/> : <Field label="Title" name="title" value={record.title} required/>}
    {kind === "character" && <>
      <Field label="Login subtitle" name="profileSubtitle" value={record.profileSubtitle} maxLength={PROFILE_SUBTITLE_LIMIT}/>
      <label className="wp-field"><span>Heraldic mark</span><select name="heraldicMark" aria-label="Heraldic mark" defaultValue={record.heraldicMark || ""}>
        <option value="">None</option>{heraldicMarks.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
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
      {session ? <article className="wp-panel wp-feature-panel wp-session-leaf">
        <div className="wp-feature-panel-head"><h2>{session.title}</h2><Button secondary onClick={() => edit("session", session)}>Edit session</Button></div>
        <ChronicleDate date={session.date}/>
        <p className="wp-preserve-text">{session.body || "No notes added."}</p>
      </article> : <section className="wp-panel"><Empty icon={Feather} title="Session not found">This session is missing from the log.</Empty></section>}
    </>;
  }
  return campaign.sessions.length ? <div className="wp-timeline wp-chronicle-list">{[...campaign.sessions].sort((a, b) => b.date.localeCompare(a.date)).map(session => (
    <Link className="wp-session wp-record-button" key={session.id} to={sessionLogPath(session.id)}>
      <ChronicleDate date={session.date}/>
      <div><h2>{session.title}</h2><p className="wp-session-body">{session.body || "No notes added."}</p><span className="wp-inline-link">Read session <ArrowRight size={14}/></span></div>
    </Link>
  ))}</div> : <section className="wp-panel"><Empty icon={Feather} title="No sessions yet" action={() => edit("session")} label="Record your first session">Record session dates and notes.</Empty></section>;
}

function download(data: string, filename: string) {
  const url = URL.createObjectURL(new Blob([data], { type: "application/json" }));
  const anchor = document.createElement("a"); anchor.href = url; anchor.download = filename; anchor.hidden = true;
  document.body.appendChild(anchor); anchor.click(); anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function CampaignSettings({ campaign, restore, rename, close }: {
  campaign: Campaign; restore: (value: Campaign, settings?: ImportedSetting[]) => Promise<void>;
  rename: (name: string) => void; close: () => void;
}) {
  const [error, setError] = useState("");
  const [review, setReview] = useState<{ campaign: Campaign; settings?: ImportedSetting[] } | null>(null);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState(campaign.name);
  const [backupVisible, setBackupVisible] = useState(false);

  const importFile = async (file?: File) => {
    setReview(null);
    setError("");
    if (!file) return;
    try {
      if (file.size > 8_000_000) throw new Error("Choose a WP4 backup under 8 MB.");
      setReview({ campaign: cloudCampaign(JSON.parse(await file.text())) });
    } catch (failure) {
      setError(failure instanceof SyntaxError ? "That file is not valid JSON." : (failure as Error).message);
    }
  };

  const importBrowser = () => {
    setReview(null);
    setError("");
    try { setReview(readBrowserBackup(window.localStorage)); }
    catch (failure) { setError(failure instanceof SyntaxError ? "This browser’s earlier WP4 data could not be read." : (failure as Error).message); }
  };

  const applyBackup = async () => {
    if (!review || saving) return;
    setSaving(true);
    setError("");
    try { await restore(review.campaign, review.settings); close(); }
    catch (failure) { setError((failure as Error).message); }
    finally { setSaving(false); }
  };

  return <Modal title="Your campaign" close={close}><div className="wp-settings-body">
    <form onSubmit={event => { event.preventDefault(); if (name.trim()) { rename(name.trim()); close(); } }}>
      <label className="wp-field"><span>Campaign name</span><input value={name} onChange={event => setName(event.target.value)} maxLength={120} required pattern=".*\S.*"/></label>
      <Button type="submit" disabled={saving}><Check size={15}/>Save name</Button>
    </form>
    <div className="wp-settings-section">
      <h3>Export backup</h3>
      <Button secondary onClick={() => download(JSON.stringify(campaign, null, 2), "wp4-campaign-" + today() + ".json")}><ArrowDownToLine size={16}/>Export WP4 backup</Button>
      <button type="button" className="wp-text-button" onClick={() => setBackupVisible(value => !value)}>{backupVisible ? "Hide backup JSON" : "View backup JSON"}</button>
      {backupVisible && <div className="wp-backup-text"><textarea className="wp-json-preview" aria-label="WP4 backup JSON" readOnly value={JSON.stringify(campaign, null, 2)}/></div>}
    </div>
    <div className="wp-settings-section">
      <h3>Import a campaign</h3>
      <label className="wp-file-label"><Upload size={16}/>Choose backup<input type="file" accept=".json,application/json" disabled={saving}
        onChange={event => { void importFile(event.target.files?.[0]); event.target.value = ""; }}/></label>
      <Button secondary onClick={importBrowser} disabled={saving}>Review earlier browser data</Button>
      {error && <p role="alert" className="wp-form-error">{error}</p>}
      {review && <div className="wp-restore-review">
        <strong>{review.campaign.name}</strong>
        <p>{review.campaign.characters.length} characters · {review.campaign.lore.length} wiki articles · {review.campaign.sessions.length} sessions</p>
        {Boolean(review.settings?.length) && <p>{review.settings!.length} profile settings and drafts will be imported.</p>}
        <p>This replaces the shared WP4 campaign. Export a copy first if you need it.</p>
        <Button onClick={() => { void applyBackup(); }} disabled={saving}>{saving ? "Importing…" : "Replace campaign in Supabase"}</Button>
      </div>}
    </div>
  </div></Modal>;
}

export function WonderlandApp({ providedConnection }: { providedConnection?: CloudConnection } = {}) {
  const [connection] = useState(() => providedConnection ?? new CloudConnection());
  const state = useSyncExternalStore(connection.subscribe, connection.read, connection.read);
  const cloud = state.cloud;
  const profileId = cloud?.profileId ?? "";
  const [previewAppearance, setPreviewAppearance] = useState(() => normalizeAppearance());
  const savedAppearance = cloud?.settings[SETTING.appearance];
  const savedSounds = cloud?.settings[SETTING.sound];
  const appearance = useMemo(() => cloud ? normalizeAppearance(savedAppearance) : previewAppearance, [Boolean(cloud), savedAppearance, previewAppearance]);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [dialog, setDialog] = useState<"settings" | null>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const path = canonicalPath(location.pathname);
  const previousPage = useRef({ path, profileId });
  const isDM = profileId === "dm";
  const isLogin = path === "/";
  const isHome = path === HOME;
  const section = sectionForPath(path);
  const extraPage = sidebarLinks.find(link => link.to === path);
  const title = isLogin ? "Login" : isHome ? "Interface" : bookPageTitle(path, section?.label || extraPage?.label || "Page not found");
  const update = connection.update;

  useEffect(() => {
    if (connection.read().phase === "loading") void connection.refresh();
    const refresh = () => {
      if (document.visibilityState === "visible" && connection.read().phase === "signed-in") void connection.refresh();
    };
    const timer = window.setInterval(refresh, 15000);
    const preservePending = (event: BeforeUnloadEvent) => {
      if (!connection.read().pending) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("focus", refresh);
    window.addEventListener("beforeunload", preservePending);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("beforeunload", preservePending);
    };
  }, [connection]);

  useEffect(() => { document.title = "Wonderland Project 4 · " + title; window.scrollTo(0, 0); }, [path, title]);
  useEffect(() => { applyAppearance(appearance); }, [appearance]);
  useEffect(() => {
    const previous = previousPage.current;
    previousPage.current = { path, profileId };
    if (profileId && previous.profileId === profileId && previous.path !== path && !isLogin) playWP4Sound(savedSounds, "navClick");
  }, [path, profileId, isLogin, savedSounds]);
  const changeAppearance = (value: Appearance) => {
    if (cloud) connection.setSetting(SETTING.appearance, normalizeAppearance(value));
    else setPreviewAppearance(value);
  };
  const toggleMode = () => changeAppearance({ ...appearance, mode: appearance.mode === "light" ? "dark" : "light" });
  const logout = async () => {
    if (!await connection.signOut()) return;
    setPreviewAppearance(appearance);
    setEditor(null);
    setDialog(null);
    navigate("/", { replace: true });
  };
  const openCampaign = (id: string) => {
    const requested = (location.state as { from?: string } | null)?.from;
    navigate(requested?.startsWith("/interface") && (id === "dm" || !isDMPath(requested.split("?")[0])) ? requested : HOME, { replace: true });
  };
  const login = async (signIn: () => Promise<void>) => {
    await signIn();
    const signedIn = connection.read().cloud;
    if (signedIn) openCampaign(signedIn.profileId);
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
  const signedInCharacter = cloud?.campaign.characters.find(character => character.id === profileId);
  const decoration = profileDecoration(cloud?.settings[SETTING.profile]);
  const profileMark = decoration.mark === undefined ? signedInCharacter?.heraldicMark : decoration.mark ?? undefined;
  const hasAvatar = Boolean(decoration.picture || profileMark);
  const profileName = isDM ? "DM" : signedInCharacter?.name || "Campaign";
  const actions:Record<string,{kind:Kind;label:string}>={
    "/interface/session-log":{kind:"session",label:"Record session"},
  };
  const action=actions[path];
  const tabs=section?.id && !path.startsWith("/interface/wiki-editor/") ? sectionTabs[section.id as keyof typeof sectionTabs] : undefined;
  const requestedCharacter = isDM && section?.id === "personal" ? new URLSearchParams(location.search).get("character") : null;
  const personalSearch = requestedCharacter ? `?character=${encodeURIComponent(requestedCharacter)}` : "";
  if(path!==location.pathname.replace(/\/$/,"") && !(path==="/"&&location.pathname==="/"))return <Navigate replace to={path+location.search}/>;
  if (!isLogin && state.phase === "signed-out") return <Navigate replace to="/" state={{ from: path + location.search }}/>;
  if (isLogin || !cloud) return <LoginPage appearance={appearance} statusError={state.error} canSignIn={state.phase === "signed-out"}
    profile={cloud ? { name: profileName, subtitle: profileSubtitle(cloud.campaign, profileId), isDM, heraldicMark: profileMark, picture: decoration.picture } : undefined}
    onSignIn={(name, password) => login(() => connection.signIn(name, password))}
    onDmContinue={() => login(connection.continueDm)} onDmSetup={(code, recovery) => login(() => connection.setUpDm(code, recovery))}
    onContinue={() => openCampaign(profileId)} onSwitch={logout} onRetry={() => { void connection.refresh(); }} onToggleMode={toggleMode}/>;
  const campaign = cloud.campaign;
  const denied=!isDM&&isDMPath(path);
  return <WP4CloudContext.Provider value={{ connection, settings: cloud.settings, partyBalance: cloud.partyBalance, pending: state.pending, error: state.error }}>
    <div className={`wp-app wp-matched-layout wp-briar-layout wp-foldout-layout ${isHome?"wp-briar-home":"wp-briar-chapter"}`}>
    <a className="wp-skip" href="#wp-main">Skip to content</a>
    <div className="wp-main-wrap"><header className="wp-topbar">
      <div className="wp-topbar-left">{isHome?<Link to={HOME} className="wp-interface-brand"><img src="/wp4-mark.svg" alt=""/>WP4</Link>:<Link className="wp-back-link" to={HOME}><ArrowLeft size={16}/>Back to Interface</Link>}<span className="wp-topbar-slash">/</span><span>{title}</span></div>
      <div className="wp-topbar-right">{(state.pending || state.error) && <span className={`wp-save-status${state.error ? " warning" : ""}`} role="status">
        <span/>{state.error ? "Saving paused" : "Saving…"}</span>}<button className="wp-icon-button" onClick={toggleMode} aria-label={`Switch to ${appearance.mode==="light"?"dark":"light"} mode`}>{appearance.mode==="light"?<Moon size={18}/>:<Sun size={18}/>}</button>
        <Link className="wp-user-label" to={CUSTOMIZATION} data-avatar={hasAvatar} aria-label={`Customization for ${profileName}`}>
          {hasAvatar && <ProfileAvatar picture={decoration.picture} mark={profileMark}/>}<span>{profileName}</span>
        </Link><button className="wp-icon-button" aria-label="Log out" onClick={logout}><LogOut size={18}/></button></div>
    </header><div className="wp-book-spread" data-wp4-section={section?.id}><FoldoutIndex isDM={isDM} activeId={section?.id}/><main id="wp-main" className="wp-main wp-book-leaf" tabIndex={-1}>
      {state.error && <div className="wp-alert" role="alert"><p>{state.error}</p>
        {state.pending && !state.conflict && <button onClick={connection.retry}>Retry save</button>}
        {state.pending && isDM && <button onClick={() => download(JSON.stringify(campaign, null, 2), `wp4-unsaved-${today()}.json`)}>Export pending edits</button>}
        <button onClick={() => { void connection.refresh(true); }}>{state.pending ? "Discard pending edits and load latest" : "Load latest"}</button>
      </div>}
      <FoldoutVine/><div className="wp-page-heading"><div><h1>{isHome?<>Wonderland<span className="wp-foldout-project">Project 4</span></>:title}</h1></div>{action&&!(action.kind==="character"&&!isDM)?<Button onClick={()=>edit(action.kind)}><Plus size={17}/>{action.label}</Button>:isDM&&!isHome?<button className="wp-campaign-select" onClick={()=>setDialog("settings")}><span>Campaign settings</span><Settings size={15}/></button>:null}</div>
      {!denied&&tabs&&section&&<SectionNavigation key={path} section={section.label} path={path} title={title} tabs={tabs}
        search={personalSearch} foldout={section.id==="dm"}/>}
      {denied?<section className="wp-panel wp-feature-panel"><h2>DM profile required</h2><p>Use the DM profile to manage this section.</p><Button secondary onClick={logout}>Switch profile</Button></section>:<Routes>
        <Route path="interface" element={<InterfaceHome campaign={campaign} profileName={profileName} profilePicture={decoration.picture}
          profileMark={profileMark} isDM={isDM} onLogout={logout} onSettings={()=>setDialog("settings")}/>}/>
        <Route path={CUSTOMIZATION.slice(1)} element={<CustomizationPage key={profileId} campaign={campaign} update={update} profileId={profileId}
          profileName={profileName} appearance={appearance} change={changeAppearance}/>}/>
        <Route path="interface/session-log" element={<Sessions campaign={campaign} edit={edit}/>}/>
        <Route path="*" element={<CampaignPages campaign={campaign} update={update} editCharacter={character=>edit("character",character)}
          editCombatant={actor=>edit("combatant",actor)} openSettings={()=>setDialog("settings")} profileId={profileId} isDM={isDM}
          status={state.conflict ? "Saving paused" : state.error ? "Save failed" : "Available"}/>}/>
      </Routes>}
    </main><FoldoutMargin/></div><ArtworkCredits/></div>
    {editor&&<RecordEditor editor={editor} close={()=>setEditor(null)} save={saveRecord} remove={removeRecord}/>}
    {isDM && dialog==="settings"&&<CampaignSettings campaign={campaign} close={()=>setDialog(null)} rename={name=>update(c=>({...c,name}))} restore={connection.restore}/>}
  </div></WP4CloudContext.Provider>;
}
