import { useId } from "react";
import type { MoonPhase, MoonPhaseName } from "./moon-phase";

// Give crescents and gibbous shadows enough width to read in a date cell.
const crescent = "M12 2.5 A9.5 9.5 0 0 1 12 21.5 A6.2 9.5 0 0 0 12 2.5 Z";
const half = "M12 2.5 A9.5 9.5 0 0 1 12 21.5 Z";
const gibbous = "M12 2.5 A9.5 9.5 0 0 1 12 21.5 A6.2 9.5 0 0 1 12 2.5 Z";
const phaseShapes: Record<MoonPhaseName, {path:string; mirrored?:boolean} | null> = {
  "New moon": null,
  "Waxing crescent": {path:crescent},
  "First quarter": {path:half},
  "Waxing gibbous": {path:gibbous},
  "Full moon": null,
  "Waning gibbous": {path:gibbous, mirrored:true},
  "Last quarter": {path:half, mirrored:true},
  "Waning crescent": {path:crescent, mirrored:true},
};

export function MoonPhaseSymbol({name,size=22}:{name:MoonPhaseName;size?:number}) {
  const shape = phaseShapes[name];
  return <svg className="wp-moon-icon wp-moon-symbol" width={size} height={size} viewBox="0 0 24 24"
    data-moon-symbol={name} aria-hidden="true" focusable="false">
    <circle className={name === "Full moon" ? "wp-moon-light" : "wp-moon-shadow"} cx="12" cy="12" r="9.5"/>
    {shape && <path className="wp-moon-light" d={shape.path} transform={shape.mirrored ? "translate(24 0) scale(-1 1)" : undefined}/>}
    <circle className="wp-moon-symbol-rim" cx="12" cy="12" r="9.5" fill="none" strokeWidth="1.45"/>
  </svg>;
}

// The large engraved moon follows the precise illumination for each day.
export function MoonMedallion({phase}:{phase:MoonPhase}) {
  const clip=useId();
  const cosine=Math.cos(phase.day/28*Math.PI*2);
  const waxing=phase.day<=14;
  const radius=Math.abs(cosine)*25;
  const terminator=radius<.001?"L32 7":`A${radius.toFixed(4)} 25 0 0 ${cosine>=0?(waxing?0:1):(waxing?1:0)} 32 7`;
  const light=`M32 7 A25 25 0 0 ${waxing?1:0} 32 57 ${terminator} Z`;
  return <div className="wp-moon-medallion" aria-hidden="true" data-book-decoration="">
    <svg className="wp-moon-icon" width={104} height={104} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <g className="wp-moon-engraving" fill="none" strokeWidth=".45">
        <circle cx="32" cy="32" r="29.5"/>
        <circle cx="32" cy="32" r="27.5"/>
        {Array.from({length:28}, (_,index) => {
          const angle=index/28*Math.PI*2;
          const inner=index%7===0?26.5:28;
          return <path key={index} d={`M${32+Math.sin(angle)*inner} ${32-Math.cos(angle)*inner} L${32+Math.sin(angle)*29.5} ${32-Math.cos(angle)*29.5}`}/>;
        })}
      </g>
      <circle className="wp-moon-shadow" cx="32" cy="32" r="25"/>
      {phase.day!==0 && <>
        <defs><clipPath id={clip}><path d={light}/></clipPath></defs>
        <path className="wp-moon-light" d={light}/>
        <g className="wp-moon-craters" clipPath={`url(#${clip})`} fill="none" strokeWidth=".8">
          <circle cx="23" cy="21" r="4"/>
          <circle cx="41" cy="37" r="6"/>
          <circle cx="28" cy="46" r="2.5"/>
        </g>
      </>}
      <circle className="wp-moon-rim" cx="32" cy="32" r="25" fill="none" strokeWidth="1.3"/>
    </svg>
  </div>;
}
