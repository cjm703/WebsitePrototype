import { calendarDate, calendarDateFromDayIndex, calendarDayIndex, readCalendarDate } from "./campaign-calendar";

const CYCLE_DAYS = 28;
const QUARTER_DAYS = CYCLE_DAYS / 4;

export const MOON_PHASE_NAMES = [
  "New moon",
  "Waxing crescent",
  "First quarter",
  "Waxing gibbous",
  "Full moon",
  "Waning gibbous",
  "Last quarter",
  "Waning crescent",
] as const;

export type MoonPhaseName = (typeof MOON_PHASE_NAMES)[number];
export type MoonPhase = { day:number; name:MoonPhaseName; illumination:number };

// One campaign moon, with a continuous 28-day cycle. Year Day advances it
// like any other day; the first new moon is year 1, month 1, day 1.
export function moonPhase(value:string):MoonPhase|null {
  const date=readCalendarDate(value);
  if(!date)return null;
  const day=calendarDayIndex(date)%CYCLE_DAYS;
  // Every seventh day lands on a principal phase. Each intervening span
  // shares the next crescent or gibbous symbol.
  const quarter = Math.floor(day / QUARTER_DAYS);
  const name = MOON_PHASE_NAMES[quarter * 2 + (day % QUARTER_DAYS === 0 ? 0 : 1)];
  return {day,name,illumination:Math.round((1-Math.cos(day/CYCLE_DAYS*Math.PI*2))*50)};
}

export function nextMoonDates(value:string):{newMoon:string|null;fullMoon:string|null}|null {
  const date = readCalendarDate(value);
  if (!date) return null;
  const elapsed = calendarDayIndex(date);
  const day = elapsed % CYCLE_DAYS;
  function nextDate(target:number) {
    const daysAway = (target - day + CYCLE_DAYS) % CYCLE_DAYS || CYCLE_DAYS;
    const next = calendarDateFromDayIndex(elapsed + daysAway);
    return next ? calendarDate(next) : null;
  }
  return { newMoon: nextDate(0), fullMoon: nextDate(CYCLE_DAYS/2) };
}
