import { useState } from "react";
import { calendarDate, DAYS_PER_MONTH, DEFAULT_CALENDAR_NAMES, MAX_CALENDAR_YEAR, MONTHS_PER_YEAR, readCalendarDate, type CalendarNames } from "./campaign-calendar";

export function CalendarDateInput({name,label,defaultValue="",required=false,calendarNames=DEFAULT_CALENDAR_NAMES}:{name:string;label:string;defaultValue?:string;required?:boolean;calendarNames?:CalendarNames}) {
  const initial=readCalendarDate(defaultValue);
  const[year,setYear]=useState(String(initial?.year||1));
  const[month,setMonth]=useState(initial?String(initial.month):"");
  const[day,setDay]=useState(String(initial?.day||1));
  const isYearDay=Number(month)===MONTHS_PER_YEAR+1;
  let value="";
  if(month&&year)try{value=calendarDate({year:Number(year),month:Number(month),day:isYearDay?1:Number(day)});}catch{/* Native controls show the invalid field. */}
  return <fieldset className="wp-field wp-calendar-date-input wide"><legend>{label}</legend><input type="hidden" name={name} value={value}/><div className="wp-calendar-date-parts">
    <label><span>Year</span><input aria-label={`${label} year`} name={`${name}-year`} type="number" min={1} max={MAX_CALENDAR_YEAR} step={1} required={required||!!month} value={year} onChange={event=>setYear(event.target.value)}/></label>
    <label><span>Month</span><select aria-label={`${label} month`} name={`${name}-month`} value={month} required={required} onChange={event=>setMonth(event.target.value)}><option value="">{required?"Choose month":"Not set"}</option>{calendarNames.months.map((title,index)=><option key={index+1} value={index+1}>{title}</option>)}<option value={MONTHS_PER_YEAR+1}>{calendarNames.yearDay}</option></select></label>
    {!isYearDay&&<label><span>Day</span><select aria-label={`${label} day`} name={`${name}-day`} value={day} disabled={!month} onChange={event=>setDay(event.target.value)}>{Array.from({length:DAYS_PER_MONTH},(_,index)=><option key={index} value={index+1}>{index+1}</option>)}</select></label>}
  </div>{isYearDay&&<small>The extra day after {calendarNames.months[MONTHS_PER_YEAR-1]}.</small>}</fieldset>;
}
