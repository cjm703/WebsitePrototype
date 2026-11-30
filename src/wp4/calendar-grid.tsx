import { Edit3, ArrowLeft, ArrowRight, Printer } from "lucide-react";
import type { Campaign } from "./model";
import type { CalendarEvent } from "./campaign-model";
import { calendarDate, calendarDateLabel, calendarKey, calendarMonth, CALENDAR_WEEKDAYS, DAYS_PER_MONTH, MAX_CALENDAR_YEAR, MONTHS_PER_YEAR, shiftCalendarMonth } from "./campaign-calendar";
import { CalendarPrintMonth, type CalendarMonthDay } from "./calendar-print";
import { MOON_PHASE_NAMES, moonPhase, nextMoonDates } from "./moon-phase";
import { MoonMedallion, MoonPhaseSymbol } from "./moon-icon";
import { SloeSprig } from "./ledger-ornaments";

export function CalendarGrid({campaign,value,onChange,compact=false,editNames}:{
  campaign:Campaign;
  value:string;
  onChange:(date:string)=>void;
  compact?:boolean;
  editNames?:()=>void;
}) {
  const { calendarNames } = campaign;
  const view = calendarMonth(value);
  const changeMonth = (offset:number) => onChange(calendarDate(shiftCalendarMonth(view,offset)));
  const selectMonth = (month:number) => onChange(calendarDate({...view,month,day:1}));
  const selected = calendarKey(value);
  const current = calendarKey(campaign.calendar.date);
  const selectedMoon = moonPhase(selected);
  const nextMoons = nextMoonDates(selected);
  const eventsByDate = new Map<string,CalendarEvent[]>();
  for (const event of campaign.calendarEvents) {
    const date = calendarKey(event.date);
    const events = eventsByDate.get(date);
    if (events) events.push(event);
    else eventsByDate.set(date,[event]);
  }
  function readDay(day:number, month=view.month):CalendarMonthDay {
    const date = calendarDate({...view,month,day});
    return {date,day,phase:moonPhase(date)!.name,events:eventsByDate.get(date)??[]};
  }
  const days = Array.from({length:DAYS_PER_MONTH}, (_,index)=>readDay(index+1));
  const yearDay = view.month===MONTHS_PER_YEAR ? readDay(1,MONTHS_PER_YEAR+1) : null;

  return <div className={compact?"wp-home-calendar-month":"wp-panel wp-calendar"}>
    <div className="wp-home-calendar-head">
      <button className="wp-icon-button" aria-label="Previous month" disabled={view.year===1&&view.month===1} onClick={()=>changeMonth(-1)}><ArrowLeft size={17}/></button>
      <div className="wp-calendar-period">
        <select aria-label="Calendar month" value={view.month} onChange={event=>selectMonth(Number(event.target.value))}>
          {calendarNames.months.map((name,index)=><option key={index+1} value={index+1}>{name}</option>)}
        </select>
        <span aria-live="polite">Year {view.year}</span>
      </div>
      <button className="wp-icon-button" aria-label="Next month" disabled={view.year===MAX_CALENDAR_YEAR&&view.month===MONTHS_PER_YEAR} onClick={()=>changeMonth(1)}><ArrowRight size={17}/></button>
    </div>
    <div className="wp-calendar-options">
      {editNames&&<button type="button" className="wp-text-button" onClick={editNames}><Edit3 size={15}/>Calendar names</button>}
      <button type="button" className="wp-text-button" onClick={()=>window.print()}><Printer size={15}/>Print month</button>
    </div>
    {selectedMoon&&nextMoons&&<section className="wp-calendar-moon" aria-label="Moon phase" aria-live="polite">
      <MoonMedallion phase={selectedMoon}/>
      <div>
        <span className="wp-moon-label">Moon</span>
        <h3>{selectedMoon.name}</h3>
        <p>{selectedMoon.illumination}% lit</p>
        <small>28-day cycle, including {calendarNames.yearDay}</small>
        <dl className="wp-moon-next">
          <div><dt>Next new moon</dt><dd>{nextMoons.newMoon ? calendarDateLabel(nextMoons.newMoon,calendarNames) : `Beyond year ${MAX_CALENDAR_YEAR}`}</dd></div>
          <div><dt>Next full moon</dt><dd>{nextMoons.fullMoon ? calendarDateLabel(nextMoons.fullMoon,calendarNames) : `Beyond year ${MAX_CALENDAR_YEAR}`}</dd></div>
        </dl>
      </div>
    </section>}
    <div className={compact?"wp-home-calendar-grid":"wp-calendar-grid"}>
      {CALENDAR_WEEKDAYS.map(day=><span className={compact?"wp-home-weekday":"wp-weekday"} key={day}>{day}</span>)}
      {days.map(({date,day,phase,events})=><button key={date}
        className={`${compact?"":"wp-calendar-day"} ${current===date?"campaign-date":""} ${selected===date?"selected":""}`}
        aria-label={`${calendarDateLabel(date,calendarNames)}, ${events.length} ${events.length===1?"event":"events"}, ${phase}`}
        aria-pressed={selected===date} onClick={()=>onChange(date)}>
        <strong>{day}</strong>
        <MoonPhaseSymbol name={phase}/>
        {compact?events.length>0&&<span className="wp-home-calendar-dot" aria-hidden="true"/>:events.slice(0,2).map(event=><small key={event.id}>{event.title}</small>)}
      </button>)}
    </div>
    {yearDay&&<button className={`wp-calendar-year-day ${selected===yearDay.date?"selected":""} ${current===yearDay.date?"campaign-date":""}`}
      aria-label={`${calendarDateLabel(yearDay.date,calendarNames)}, ${yearDay.events.length} ${yearDay.events.length===1?"event":"events"}, ${yearDay.phase}`}
      aria-pressed={selected===yearDay.date} onClick={()=>onChange(yearDay.date)}>
      <span className="wp-year-day-moon"><SloeSprig/><MoonPhaseSymbol name={yearDay.phase}/><strong>{calendarNames.yearDay}</strong></span>
      <span>The extra day at the end of the year{yearDay.events.length>0?` · ${yearDay.events.length} ${yearDay.events.length===1?"event":"events"}`:""}</span>
    </button>}
    <p className="wp-calendar-rule">{MONTHS_PER_YEAR} months · {DAYS_PER_MONTH} days each · {calendarNames.yearDay} at year end</p>
    <details className="wp-moon-key">
      <summary>Moon phase key</summary>
      <ul>{MOON_PHASE_NAMES.map(name=><li key={name}><MoonPhaseSymbol name={name} size={30}/><span>{name}</span></li>)}</ul>
    </details>
    <CalendarPrintMonth year={view.year} month={view.month} names={calendarNames} days={days} yearDay={yearDay}/>
  </div>;
}
