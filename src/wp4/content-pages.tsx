import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { CalendarDays, Dices, Gem, Plus } from "lucide-react";
import { putRecord, type CalendarEvent, type TimelineEvent } from "./campaign-model";
import { sessionLogPath } from "./navigation";
import { CALENDAR_NAME_MAX_LENGTH, calendarDateLabel, calendarKey, DEFAULT_CALENDAR_NAMES, FIRST_CALENDAR_DATE, MONTH_NAMES } from "./campaign-calendar";
import { CalendarGrid } from "./calendar-grid";
import { ChronicleDate } from "./ledger-ornaments";
import { Action, CharacterSelect, dateLabel, EditorDialog, EmptyState, EntityManager, localDate, Metric, Notice, option, PageActions, Panel, type FormField, type PageProps } from "./ui";
import type { Role } from "./workspace";

export function Timeline({campaign,update}:PageProps) {
  const[editing,setEditing]=useState<TimelineEvent|"new"|null>(null);const[filter,setFilter]=useState("All");
  const fields:FormField[]=[{key:"title",label:"Title",required:true},{key:"date",label:"Date",type:"date",required:true},{key:"category",label:"Category",type:"select",default:"Event",options:["Event","Quest","Discovery","Battle","Milestone"].map(option)},{key:"sessionId",label:"Linked session",type:"select",options:[{value:"",label:"None"},...campaign.sessions.map(s=>({value:s.id,label:s.title}))]},{key:"description",label:"Details",type:"textarea"}];
  const events=[...campaign.timeline].filter(e=>filter==="All"||e.category===filter).sort((a,b)=>a.date.localeCompare(b.date));
  return <><PageActions><label className="wp-inline-select"><span>Category</span><select value={filter} onChange={e=>setFilter(e.target.value)}>{["All","Event","Quest","Discovery","Battle","Milestone"].map(t=><option key={t}>{t}</option>)}</select></label><Action onClick={()=>setEditing("new")}><Plus size={14}/>New event</Action></PageActions>{events.length?<div className="wp-campaign-timeline">{events.map(event=><button className="wp-record-button wp-timeline-event" key={event.id} onClick={()=>setEditing(event)}><ChronicleDate date={event.date} className="wp-timeline-date"/><div><span className="wp-tag">{event.category}</span><h2>{event.title}</h2><p className="wp-preserve-text">{event.description}</p>{event.sessionId&&<p className="wp-help">Session: {campaign.sessions.find(s=>s.id===event.sessionId)?.title??"Removed session"}</p>}</div></button>)}</div>:<EmptyState title={campaign.timeline.length?"No events in this category":"No timeline events yet"}>Add dated events and link them to sessions.</EmptyState>}{editing&&<EditorDialog title={`${editing==="new"?"New":"Edit"} timeline event`} fields={fields} record={editing==="new"?{questId:""}:editing} save={value=>{const row={...value,id:editing==="new"?crypto.randomUUID():editing.id} as TimelineEvent;update(c=>({...c,timeline:c.timeline.some(t=>t.id===row.id)?c.timeline.map(t=>t.id===row.id?row:t):[...c.timeline,row]}));}} remove={editing==="new"?undefined:()=>update(c=>({...c,timeline:c.timeline.filter(t=>t.id!==editing.id)}))} close={()=>setEditing(null)}/>}</>;
}

const monthNameFields:FormField[] = MONTH_NAMES.map((label,index)=>({
  key:`month-${index+1}`,
  label,
  maxLength:CALENDAR_NAME_MAX_LENGTH,
}));

export function Calendar({campaign,update,isDM=false}:PageProps&{isDM?:boolean}) {
  const[selected,setSelected]=useState(()=>calendarKey(campaign.calendar.date)||FIRST_CALENDAR_DATE);
  const[world,setWorld]=useState(false);
  const[namesOpen,setNamesOpen]=useState(false);
  const[editing,setEditing]=useState<CalendarEvent | "new" | null>(null);
  const {calendarNames}=campaign;
  const events=campaign.calendarEvents.filter(event=>calendarKey(event.date)===selected);
  const eventFields: FormField[] = [
    {key:"title",label:"Title",required:true},
    {key:"date",label:"Date",type:"campaign-date",required:true,default:selected,calendarNames},
    {key:"type",label:"Type",type:"select",default:"Session",options:["Session","Deadline","Festival","Travel","Other"].map(option)},
    {key:"notes",label:"Notes",type:"textarea"},
  ];
  if (isDM) eventFields.push({
    key: "sessionId", label: "Linked session", type: "select",
    options: [{ value: "", label: "None" }, ...[...campaign.sessions].sort((a, b) => b.date.localeCompare(a.date))
      .map(session => ({ value: session.id, label: `${session.title} · ${dateLabel(session.date)}` }))],
  });
  return <>
    <div className="wp-two-columns">
      <Panel title="Campaign date & weather" actions={<button className="wp-text-button" onClick={()=>setWorld(true)}>Edit</button>}><div className="wp-weather-grid"><Metric label="Campaign date" value={campaign.calendar.date?calendarDateLabel(campaign.calendar.date,calendarNames):"Not set"}/><Metric label="Season" value={campaign.calendar.season||"Not set"}/><Metric label="Weather" value={campaign.calendar.weather||"Not set"}/><Metric label="Temperature" value={campaign.calendar.temperature||"Not set"}/></div><p className="wp-help">Wind: {campaign.calendar.wind||"Not set"}</p><p className="wp-preserve-text">{campaign.calendar.notes}</p></Panel>
      <Panel title="Scheduled events"><Metric label="Events" value={campaign.calendarEvents.length}/><p className="wp-help">Each year has 13 months of 28 days, followed by {calendarNames.yearDay}. Weather and seasons are entered manually.</p><Action onClick={()=>setEditing("new")}><Plus size={14}/>New calendar event</Action></Panel>
    </div>
    <CalendarGrid key={campaign.calendar.date} campaign={campaign} value={selected} onChange={setSelected} editNames={isDM?()=>setNamesOpen(true):undefined}/>
    <Panel title={`Events: ${calendarDateLabel(selected,calendarNames)}`} actions={<button className="wp-text-button" onClick={()=>setEditing("new")}>Add event</button>}>
      {events.length ? events.map(event => {
        const session = campaign.sessions.find(row => row.id === event.sessionId);
        return <article className="wp-feature-record wp-calendar-event-record" key={event.id}>
          <CalendarDays size={20} aria-hidden="true"/>
          <div>
            <h3>{event.title}</h3><p>{event.type}</p><p>{event.notes}</p>
            {session && <Link className="wp-inline-link" to={sessionLogPath(session.id)}>Read session notes · {session.title}</Link>}
          </div>
          <button type="button" className="wp-text-button" aria-label={`Edit ${event.title}`} onClick={() => setEditing(event)}>Edit</button>
        </article>;
      }) : <p className="wp-help">No events on this date.</p>}
    </Panel>
    {isDM&&namesOpen&&<EditorDialog title="Calendar names"
      fields={[...monthNameFields,{key:"year-day",label:DEFAULT_CALENDAR_NAMES.yearDay,maxLength:CALENDAR_NAME_MAX_LENGTH}]}
      record={{...Object.fromEntries(monthNameFields.map((field,index)=>[field.key,calendarNames.months[index]])),"year-day":calendarNames.yearDay}}
      save={value=>update(c=>({...c,calendarNames:{
        months:monthNameFields.map(field=>value[field.key]||field.label),
        yearDay:value["year-day"]||DEFAULT_CALENDAR_NAMES.yearDay,
      }}))}
      close={()=>setNamesOpen(false)} submitLabel="Save names">
      <p className="wp-form-hint wide">Leave a name blank to use its default.</p>
    </EditorDialog>}
    {world&&<EditorDialog title="Campaign date & weather" record={campaign.calendar} fields={[{key:"date",label:"Campaign date",type:"campaign-date",calendarNames},{key:"season",label:"Season"},{key:"weather",label:"Weather",help:"For example, clear, rain, or snow."},{key:"temperature",label:"Temperature"},{key:"wind",label:"Wind"},{key:"notes",label:"Weather and travel notes",type:"textarea"}]} save={value=>{update(c=>({...c,calendar:value as typeof c.calendar}));setSelected(calendarKey(value.date)||FIRST_CALENDAR_DATE);}} close={()=>setWorld(false)}/>}
    {editing && <EditorDialog title={`${editing === "new" ? "New" : "Edit"} calendar event`} record={editing === "new" ? {} : editing}
      fields={eventFields} save={value => {
        const row = { ...value, id: editing === "new" ? crypto.randomUUID() : editing.id } as CalendarEvent;
        const date = calendarKey(row.date);
        if (!date) throw new Error("Choose a valid campaign date.");
        update(state => ({ ...state, calendarEvents: putRecord(state.calendarEvents, {
          ...row, sessionId: state.sessions.some(session => session.id === row.sessionId) ? row.sessionId : "",
        }) }));
        setSelected(date);
      }} remove={editing === "new" ? undefined : () => update(state => ({ ...state, calendarEvents: state.calendarEvents.filter(row => row.id !== editing.id) }))}
      close={() => setEditing(null)}/>}
  </>;
}
function shuffledTiles() { const values=["⚔","♜","♞","♛","✦","☽","⚑","✧"];return [...values,...values].map(value=>({value,sort:crypto.getRandomValues(new Uint32Array(1))[0]})).sort((a,b)=>a.sort-b.sort).map(row=>row.value); }
function MemoryGame({record}:{record:(score:number)=>void}) {
  const[tiles,setTiles]=useState(shuffledTiles);const[shown,setShown]=useState<number[]>([]);const[matched,setMatched]=useState<number[]>([]);const[moves,setMoves]=useState(0);const[busy,setBusy]=useState(false);const timer=useRef<ReturnType<typeof setTimeout>>();
  useEffect(()=>()=>clearTimeout(timer.current),[]);
  const reveal=(index:number)=>{if(busy||shown.includes(index)||matched.includes(index))return;if(!shown.length){setShown([index]);return;}const pair=[shown[0],index];setShown(pair);setMoves(m=>m+1);if(tiles[pair[0]]===tiles[pair[1]]){const next=[...matched,...pair];setMatched(next);setShown([]);if(next.length===tiles.length)record(Math.max(1,1000-(moves+1)*10));}else{setBusy(true);timer.current=setTimeout(()=>{setShown([]);setBusy(false);},850);}};
  return <Panel className="wp-game-board" title="Rune memory" actions={<span className="wp-game-plate" aria-hidden="true"><Gem size={22}/></span>}><p className="wp-help">Find the eight matching pairs. Fewer turns give a higher score.</p><div className="wp-game-stats"><span>{moves} {moves===1?"turn":"turns"}</span><span>{matched.length/2} / 8 pairs</span></div><div className="wp-memory-grid">{tiles.map((tile,index)=><button key={index} className={matched.includes(index)?"matched":""} aria-label={matched.includes(index)?`Matched ${tile}`:shown.includes(index)?`Revealed ${tile}`:`Reveal tile ${index+1}`} disabled={matched.includes(index)||busy} onClick={()=>reveal(index)}>{matched.includes(index)||shown.includes(index)?tile:"?"}</button>)}</div>{matched.length===tiles.length&&<Notice>Complete. Score: {Math.max(1,1000-moves*10)}.</Notice>}<Action secondary onClick={()=>{clearTimeout(timer.current);setTiles(shuffledTiles());setShown([]);setMatched([]);setMoves(0);setBusy(false);}}>New game</Action></Panel>;
}
function DiceGame({record}:{record:(score:number)=>void}) {
  const[roll,setRoll]=useState<number|null>(null);const[streak,setStreak]=useState(0);const[result,setResult]=useState("Choose low (1–10) or high (11–20), then roll.");
  const guess=(high:boolean)=>{const value=Math.floor(crypto.getRandomValues(new Uint32Array(1))[0]/4294967296*20)+1;setRoll(value);if((value>10)===high){const next=streak+1;setStreak(next);record(next);setResult(`Correct. Current streak: ${next}.`);}else{setResult(`Incorrect. Final streak: ${streak}. Try again.`);setStreak(0);}};
  return <Panel className="wp-game-board" title="High or low" actions={<span className="wp-game-plate" aria-hidden="true"><Dices size={22}/></span>}><p className="wp-help">Guess which half of a d20 the next roll will land in. This game uses no campaign gold.</p><div className="wp-dice-result"><Dices size={35}/><strong>{roll??"?"}</strong><span>{result}</span></div><div className="wp-inline-actions"><Action secondary onClick={()=>guess(false)}>Low · 1–10</Action><Action onClick={()=>guess(true)}>High · 11–20</Action></div></Panel>;
}
export function Games({ campaign, update, isDM, profileId }: PageProps & Role) {
  const [selected, setSelected] = useState("");
  const characterId = isDM ? selected : profileId || "";
  const shown = (game: string) => !campaign.arcade.hiddenGames.includes(game);
  const scores = campaign.scores.filter(row => shown(row.game)).sort((a, b) => b.score - a.score);
  const record = (game: string, score: number) => update(state => {
    const old = state.scores.find(row => row.characterId === characterId && row.game === game);
    if (old && old.score >= score) return state;
    const row = { id: old?.id ?? crypto.randomUUID(), characterId, game, score, date: localDate() };
    return { ...state, scores: old ? state.scores.map(entry => entry.id === old.id ? row : entry) : [...state.scores, row] };
  });
  return <>
    {isDM && <PageActions><CharacterSelect label="Score profile" campaign={campaign} value={selected} onChange={setSelected}/>
      <p className="wp-help">Scores use the selected character, or the campaign when no character is selected.</p>
    </PageActions>}
    <div className="wp-two-columns">
      {shown("Rune memory") && <MemoryGame key={characterId} record={score => record("Rune memory", score)}/>}
      {shown("High or low") && <DiceGame key={`dice-${characterId}`} record={score => record("High or low", score)}/>}
    </div>
    {!shown("Rune memory") && !shown("High or low") && <EmptyState title="No games enabled">Available games will appear here.</EmptyState>}
    <Panel title="Best scores">{scores.length ? <div className="wp-table-scroll"><table className="wp-table">
      <thead><tr><th>Character</th><th>Game</th><th>Best score</th><th>Date</th></tr></thead><tbody>{scores.map(row => <tr key={row.id}>
        <td>{[...campaign.characters, ...campaign.archivedCharacters].find(character => character.id === row.characterId)?.name ?? "Campaign"}</td>
        <td>{row.game}</td><td>{row.score}</td><td>{dateLabel(row.date)}</td>
      </tr>)}</tbody>
    </table></div> : <p className="wp-help">No scores yet.</p>}</Panel>
  </>;
}
