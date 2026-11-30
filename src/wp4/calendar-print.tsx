import { createPortal } from "react-dom";
import { CALENDAR_WEEKDAYS, calendarDateLabel, type CalendarNames } from "./campaign-calendar";
import type { CalendarEvent } from "./campaign-model";
import { MoonPhaseSymbol } from "./moon-icon";
import { MOON_PHASE_NAMES, type MoonPhaseName } from "./moon-phase";
import { SloeSprig } from "./ledger-ornaments";

export type CalendarMonthDay = { date:string; day:number; phase:MoonPhaseName; events:CalendarEvent[] };

export function CalendarPrintMonth({month,year,names,days,yearDay}:{
  month:number;
  year:number;
  names:CalendarNames;
  days:CalendarMonthDay[];
  yearDay:CalendarMonthDay|null;
}) {
  if (typeof document === "undefined") return null;
  const eventDays = (yearDay ? [...days, yearDay] : days).filter(day=>day.events.length);
  const weeks = Array.from({length:days.length/CALENDAR_WEEKDAYS.length}, (_,index)=>{
    const start = index*CALENDAR_WEEKDAYS.length;
    return days.slice(start, start+CALENDAR_WEEKDAYS.length);
  });

  return createPortal(<main className="wp-print-month" aria-label="Printable month">
    <h1>{names.months[month-1]} <span>Year {year}</span></h1>
    <table className="wp-print-month-grid">
      <thead><tr>{CALENDAR_WEEKDAYS.map(day=><th key={day} scope="col">{day}</th>)}</tr></thead>
      <tbody>{weeks.map(week=><tr key={week[0].date}>{week.map(day=><td key={day.date} aria-label={`Day ${day.day}, ${day.phase}`}>
        <div className="wp-print-day"><strong>{day.day}</strong><MoonPhaseSymbol name={day.phase} size={20}/></div>
        {day.events.length>0 && <small>{day.events.length} {day.events.length===1?"event":"events"}</small>}
      </td>)}</tr>)}</tbody>
      {yearDay&&<tfoot><tr><td colSpan={CALENDAR_WEEKDAYS.length}>
        <div className="wp-print-year-day">
          <SloeSprig/>
          <MoonPhaseSymbol name={yearDay.phase} size={20}/>
          <strong>{names.yearDay}</strong>
          {yearDay.events.length>0 && <small>{yearDay.events.length} {yearDay.events.length===1?"event":"events"}</small>}
        </div>
      </td></tr></tfoot>}
    </table>
    <ul className="wp-print-phase-key" aria-label="Moon phase key">
      {MOON_PHASE_NAMES.map(name=><li key={name}><MoonPhaseSymbol name={name} size={18}/>{name}</li>)}
    </ul>
    <section className="wp-print-month-events">
      <h2>Events</h2>
      {eventDays.length ? eventDays.map(day=><div key={day.date}>
        <h3>{calendarDateLabel(day.date,names)}</h3>
        <ul>{day.events.map(event=><li key={event.id}>{event.title}{event.type&&<small> · {event.type}</small>}</li>)}</ul>
      </div>) : <p>No events this month.</p>}
    </section>
  </main>, document.body);
}
