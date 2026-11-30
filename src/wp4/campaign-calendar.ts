export const MONTHS_PER_YEAR = 13;
export const DAYS_PER_MONTH = 28;
export const DAYS_PER_YEAR = 365;
export const MAX_CALENDAR_YEAR = 9999;
export const MONTH_NAMES = Array.from({length:MONTHS_PER_YEAR},(_,index)=>`Month ${index+1}`);
export const CALENDAR_WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const CALENDAR_NAME_MAX_LENGTH = 120;
export type CalendarNames = { months: readonly string[]; yearDay: string };
export const DEFAULT_CALENDAR_NAMES: CalendarNames = { months: MONTH_NAMES, yearDay: "Year Day" };
export type CalendarDate = { year:number; month:number; day:number };

// The prefix distinguishes campaign dates from existing real-world dates.
// Period 14 is the single Year Day, outside the thirteen regular months.
export function calendarDate(value:CalendarDate):string {
  const {year,month,day}=value;
  if(!Number.isInteger(year)||year<1||year>MAX_CALENDAR_YEAR||!Number.isInteger(month)||!Number.isInteger(day)||!(month>=1&&month<=13&&day>=1&&day<=28||month===14&&day===1))throw new Error("Choose a year from 1 to 9999, a month from 1 to 13, and a day from 1 to 28, or the extra day at the end of the year.");
  return `wp4:${String(year).padStart(4,"0")}-${String(month).padStart(2,"0")}-${String(day).padStart(2,"0")}`;
}
export function readCalendarDate(value:unknown):CalendarDate|null {
  if(typeof value!=="string")return null;
  const custom=value.match(/^wp4:(\d{4})-(\d{2})-(\d{2})$/);
  if(custom){const parsed={year:Number(custom[1]),month:Number(custom[2]),day:Number(custom[3])};try{calendarDate(parsed);return parsed;}catch{return null;}}
  const legacy=value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if(!legacy)return null;
  const year=Number(legacy[1]),month=Number(legacy[2]),day=Number(legacy[3]);
  const date=new Date(`${value}T12:00:00Z`);
  if(year<1||date.getUTCFullYear()!==year||date.getUTCMonth()!==month-1||date.getUTCDate()!==day)return null;
  const first=new Date(`${legacy[1]}-01-01T12:00:00Z`);
  const ordinal=Math.floor((date.getTime()-first.getTime())/86400000)+1;
  // Legacy strings stay unchanged in storage. Both final leap-year dates are
  // visible on Year Day rather than dropping an existing event.
  return ordinal>364?{year,month:14,day:1}:{year,month:Math.floor((ordinal-1)/28)+1,day:(ordinal-1)%28+1};
}
export function calendarKey(value:string):string {const date=readCalendarDate(value);return date?calendarDate(date):"";}
export function calendarDateLabel(value:string, names:CalendarNames=DEFAULT_CALENDAR_NAMES):string {
  const date=readCalendarDate(value);
  return !date?"No date set":date.month===14?`${names.yearDay}, year ${date.year}`:`${names.months[date.month-1]}, day ${date.day}, year ${date.year}`;
}
export function calendarDayIndex(date:CalendarDate):number {
  return (date.year-1)*DAYS_PER_YEAR+(date.month-1)*DAYS_PER_MONTH+date.day-1;
}
export function calendarDateFromDayIndex(index:number):CalendarDate|null {
  if (!Number.isInteger(index) || index<0 || index>=MAX_CALENDAR_YEAR*DAYS_PER_YEAR) return null;
  const dayOfYear = index % DAYS_PER_YEAR;
  return {
    year: Math.floor(index/DAYS_PER_YEAR)+1,
    month: Math.floor(dayOfYear/DAYS_PER_MONTH)+1,
    day: dayOfYear%DAYS_PER_MONTH+1,
  };
}
export function calendarMonth(value:string):CalendarDate {const date=readCalendarDate(value)||{year:1,month:1,day:1};return {...date,month:Math.min(date.month,13),day:1};}
export function shiftCalendarMonth(value:CalendarDate,offset:number):CalendarDate {
  const index=(value.year-1)*13+Math.min(value.month,13)-1+offset;
  if(!Number.isInteger(offset)||index<0||index>=9999*13)throw new Error("That year is outside the calendar.");
  return {year:Math.floor(index/13)+1,month:index%13+1,day:1};
}
export const FIRST_CALENDAR_DATE=calendarDate({year:1,month:1,day:1});
