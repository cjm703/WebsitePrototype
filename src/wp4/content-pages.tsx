import { useState } from "react";
import { Link } from "react-router";
import { CalendarDays, Plus } from "lucide-react";
import { putRecord, type CalendarEvent, type TimelineEvent } from "./campaign-model";
import { sessionLogPath } from "./navigation";
import { CALENDAR_NAME_MAX_LENGTH, calendarDateLabel, calendarKey, DEFAULT_CALENDAR_NAMES, FIRST_CALENDAR_DATE, MONTH_NAMES } from "./campaign-calendar";
import { CalendarGrid } from "./calendar-grid";
import { ChronicleDate } from "./ledger-ornaments";
import { Action, dateLabel, EditorDialog, EmptyState, EntityManager, Metric, option, PageActions, Panel, SetupLink, type FormField, type PageProps } from "./ui";
import { FilterInput, matchesSearch, type Role } from "./workspace";

export function CampaignNews({ campaign, isDM }: PageProps & Role) {
  const [query, setQuery] = useState("");
  const news = campaign.notices.filter(row => matchesSearch(query, row.title, row.body, row.category)).sort((a, b) => b.date.localeCompare(a.date));
  return <>
    <PageActions><FilterInput label="Search news" value={query} onChange={setQuery}/>{isDM && <SetupLink to="/interface/dm-area/news">Manage news</SetupLink>}</PageActions>
    {news.length ? <div className="wp-feature-list">{news.map(row => <Panel key={row.id} title={row.title}>
      <p className="wp-help">{[row.category, row.date && dateLabel(row.date)].filter(Boolean).join(" · ")}</p><p className="wp-preserve-text">{row.body}</p>
    </Panel>)}</div> : <EmptyState title={query ? "No matching news" : "No news yet"}>{query ? "Try a different search." : "Campaign news will appear here."}</EmptyState>}
  </>;
}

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
