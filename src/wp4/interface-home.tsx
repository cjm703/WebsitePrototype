import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { ArrowRight, LogOut, Palette, Search, Settings } from "lucide-react";
import { CUSTOMIZATION, NEWS, SEARCH, SESSION_LOG, sessionLogPath, sidebarLinks } from "./navigation";
import type { Campaign } from "./model";
import { dateLabel } from "./ui";
import { calendarDateLabel, calendarKey, FIRST_CALENDAR_DATE } from "./campaign-calendar";
import { CalendarGrid } from "./calendar-grid";
import { ChronicleDate, ProfileAvatar } from "./ledger-ornaments";
import type { HeraldicMarkId } from "./heraldry";

export function InterfaceHome({campaign,profileName,profilePicture,profileMark,isDM,onLogout,onSettings}:{
  campaign:Campaign;profileName:string;profilePicture?:string;profileMark?:HeraldicMarkId;isDM:boolean;onLogout:()=>void;onSettings:()=>void;
}) {
  const[query,setQuery]=useState("");const navigate=useNavigate();
  const search=(event:FormEvent)=>{event.preventDefault();navigate(`${SEARCH}?q=${encodeURIComponent(query.trim())}`);};
  const[selectedDate,setSelectedDate]=useState(()=>calendarKey(campaign.calendar.date)||FIRST_CALENDAR_DATE);
  const selectedEvents=campaign.calendarEvents.filter(event=>calendarKey(event.date)===selectedDate);
  const news=[...campaign.notices].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,3);
  const sessions=[...campaign.sessions].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,3);
  return <div className="wp-foldout-home-records">
    <div className="wp-interface-toolbar">
      <form className="wp-interface-search" onSubmit={search}><Search size={19}/><input type="search" aria-label="Search the campaign" placeholder="Search the campaign" maxLength={200} value={query} onChange={event=>setQuery(event.target.value)}/><button type="submit" className="wp-button">Search</button></form>
      <Link className="wp-button secondary wp-interface-customization" to={CUSTOMIZATION}><Palette size={16} aria-hidden="true"/>Customization</Link>
    </div>
    <section className="wp-foldout-home-record wp-notice-sheet" aria-labelledby="wp-home-news"><h2 id="wp-home-news">News</h2>{news.length?news.map(notice=><Link className="wp-interface-notice" key={notice.id} to={NEWS}><strong>{notice.title}</strong>{notice.date&&<small>{dateLabel(notice.date)}</small>}<span>{notice.body}</span></Link>):<p>No news yet.</p>}<Link className="wp-inline-link" to={NEWS}>View news<ArrowRight size={14}/></Link></section>
    <section className="wp-foldout-home-record" aria-labelledby="wp-home-sessions"><h2 id="wp-home-sessions">Session Log</h2>{sessions.length?sessions.map(session=><Link className="wp-interface-notice wp-chronicle-entry" key={session.id} to={sessionLogPath(session.id)}>
      <ChronicleDate date={session.date}/><div><strong>{session.title}</strong>{session.body&&<span>{session.body}</span>}</div>
    </Link>):<p>No sessions recorded yet.</p>}<Link className="wp-inline-link" to={SESSION_LOG}>Open session log<ArrowRight size={14}/></Link></section>
    <section className="wp-foldout-home-record wp-home-calendar" aria-labelledby="wp-home-calendar"><h2 id="wp-home-calendar">Calendar</h2>
      <CalendarGrid campaign={campaign} value={selectedDate} onChange={setSelectedDate} compact/>
      <div className="wp-home-calendar-events" aria-live="polite">
        <h3>{calendarDateLabel(selectedDate,campaign.calendarNames)}</h3>
        {selectedEvents.length ? selectedEvents.map(event => {
          const session = campaign.sessions.find(row => row.id === event.sessionId);
          return <Link className="wp-foldout-event" key={event.id} to={session ? sessionLogPath(session.id) : "/interface/calendar"}>
            <strong>{event.title}</strong><span>{session ? "Read session notes" : event.type}</span>
          </Link>;
        }) : <p>No events on this date.</p>}
      </div><Link className="wp-inline-link" to="/interface/calendar">Open calendar<ArrowRight size={14}/></Link>
    </section>
    <details className="wp-book-notes"><summary>Profile &amp; tools</summary><aside className="wp-interface-side" aria-label="Profile and tools">
      <section className="wp-panel wp-interface-side-panel"><h2>Your profile</h2><div className="wp-interface-identity">
        {(profilePicture || profileMark) && <ProfileAvatar picture={profilePicture} mark={profileMark}/>}
        <div className="wp-session-name"><strong>{profileName}</strong><small>{isDM?"DM profile":"Player profile"}</small></div>
      </div><button className="wp-button secondary" onClick={onLogout}><LogOut size={15}/>Log out</button></section>
      <section className="wp-panel wp-interface-side-panel wp-foldout-tools"><h2>Tools</h2><nav aria-label="Additional tools">{sidebarLinks.filter(link=>link.to!=="/interface/calendar").map(({to,label,icon:Icon})=><Link key={to} to={to}><Icon size={17}/>{label}<ArrowRight size={13}/></Link>)}{isDM&&<button className="wp-text-button" onClick={onSettings}><Settings size={16}/>Campaign settings &amp; backups</button>}</nav></section>
    </aside></details>
  </div>;
}
