import { useEffect, useRef, useState, type ButtonHTMLAttributes, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router";
import { ArrowRight, Check, Plus, Search, Trash2, X } from "lucide-react";
import type { Campaign } from "./model";
import { CalendarDateInput } from "./calendar-date-input";
import type { CalendarNames } from "./campaign-calendar";

export type PageProps = { campaign: Campaign; update: (fn: (campaign: Campaign) => Campaign) => void };
export type Option = { value: string; label: string };
export type FormField = { key: string; label: string; type?: "text" | "number" | "textarea" | "select" | "choices" | "date" | "campaign-date" | "checkbox"; options?: Option[]; required?: boolean; min?: number; max?: number; step?: string; help?: string; maxLength?:number; default?: string | number | boolean; calendarNames?:CalendarNames };
export const option = (value: string): Option => ({value,label:value});
export function localDate() { const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; }
export function dateLabel(value: string) { return value ? new Date(`${value}T12:00:00`).toLocaleDateString(undefined,{year:"numeric",month:"short",day:"numeric"}) : "No date set"; }
export const gold = (amount:number) => `${amount.toLocaleString(undefined,{maximumFractionDigits:2})} gold`;
export function Action({children,secondary=false,...props}:ButtonHTMLAttributes<HTMLButtonElement>&{secondary?:boolean}) {
  return <button type="button" {...props} className={`wp-button ${secondary?"secondary":""} ${props.className??""}`}>{children}</button>;
}
export function PageActions({children}:{children:ReactNode}) { return <div className="wp-feature-actions">{children}</div>; }
export function EmptyState({title,children,action,label}:{title:string;children:ReactNode;action?:()=>void;label?:string}) {
  return <section className="wp-panel"><div className="wp-empty"><h3>{title}</h3><p>{children}</p>{action && <Action secondary onClick={action}><Plus size={15}/>{label??"Add record"}</Action>}</div></section>;
}
export function Panel({title,children,actions,className}:{title:string;children:ReactNode;actions?:ReactNode;className?:string}) {
  return <section className={className ? `wp-panel wp-feature-panel ${className}` : "wp-panel wp-feature-panel"}><div className="wp-feature-panel-head"><h2>{title}</h2>{actions}</div>{children}</section>;
}
export function Metric({label,value,detail}:{label:string;value:ReactNode;detail?:string}) {
  return <div className="wp-feature-metric"><span>{label}</span><strong>{value}</strong>{detail&&<small>{detail}</small>}</div>;
}
export function Notice({children}:{children:ReactNode}) { return <div className="wp-feature-notice" role="status">{children}</div>; }
export function ModalFrame({title,children,close,className="",closeLabel="Close dialog"}:{title:string;children:ReactNode;close:()=>void;className?:string;closeLabel?:string}) {
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{ref.current?.showModal();},[]);
  return <dialog ref={ref} className={`wp-dialog ${className}`} aria-label={title} onCancel={close} onClick={e=>{if(e.target===e.currentTarget)close();}}><div className="wp-dialog-head"><h2>{title}</h2><button type="button" className="wp-icon-button" aria-label={closeLabel} title={closeLabel} onClick={close}><X size={20}/></button></div>{children}</dialog>;
}
export function FormControl({field,value}:{field:FormField;value?:any}) {
  const initial=value??field.default??(field.type==="number"?0:field.type==="checkbox"?false:"");
  if(field.type==="campaign-date")return <CalendarDateInput name={field.key} label={field.label} defaultValue={String(initial)} required={field.required} calendarNames={field.calendarNames}/>;
  if (field.type === "choices") {
    const selected = Array.isArray(initial) ? initial : [];
    return <fieldset className="wp-form-choices wide">
      <legend>{field.label}</legend>
      {field.help && <p className="wp-help">{field.help}</p>}
      <div>{field.options?.length ? field.options.map(row => <label className="wp-workspace-toggle" key={row.value}>
        <input type="checkbox" name={field.key} value={row.value} defaultChecked={selected.includes(row.value)}/>{row.label}
      </label>) : <p className="wp-help">None available.</p>}</div>
    </fieldset>;
  }
  return <label className={`wp-field ${field.type==="textarea"?"wide":""}`}><span>{field.label}</span>{field.type==="textarea"?<textarea aria-label={field.label} name={field.key} defaultValue={initial} maxLength={50000} rows={5} required={field.required}/>:field.type==="select"?<select aria-label={field.label} name={field.key} defaultValue={initial} required={field.required}>{field.options?.map((o,index)=><option key={`${o.value}-${index}`} value={o.value}>{o.label}</option>)}</select>:field.type==="checkbox"?<input aria-label={field.label} type="checkbox" name={field.key} defaultChecked={!!initial}/>:<input aria-label={field.label} type={field.type??"text"} name={field.key} defaultValue={initial} min={field.min??(field.type==="number"?0:undefined)} max={field.max??(field.type==="number"?1000000000:undefined)} step={field.step??(field.type==="number"?"1":undefined)} required={field.required} maxLength={field.maxLength??160} pattern={field.required&&(!field.type||field.type==="text")?".*\\S.*":undefined}/>} {field.help&&<small>{field.help}</small>}</label>;
}
export function EditorDialog({title,fields,record={},save,remove,close,children,submitLabel="Save"}:{title:string;fields:FormField[];record?:Record<string,any>;save:(value:Record<string,any>,form:HTMLFormElement)=>void;remove?:()=>void;close:()=>void;children?:ReactNode;submitLabel?:string}) {
  const [error,setError]=useState("");const[confirm,setConfirm]=useState(false);
  const submit=(e:FormEvent<HTMLFormElement>)=>{e.preventDefault();const data=new FormData(e.currentTarget);const value={...record};for(const field of fields)value[field.key]=field.type==="choices"?data.getAll(field.key).map(String):field.type==="number"?Number(data.get(field.key)):field.type==="checkbox"?data.has(field.key):String(data.get(field.key)??"").trim();try{save(value,e.currentTarget);close();}catch(err){setError((err as Error).message);}};
  return <ModalFrame title={title} close={close}><form onSubmit={submit}><div className="wp-form-grid">{fields.map(field=><FormControl key={field.key} field={field} value={record[field.key]}/>)}{children}{error&&<p className="wp-form-error wide" role="alert">{error}</p>}</div><div className="wp-form-actions">{remove&&<button type="button" className="wp-text-button danger" onClick={()=>{if(!confirm){setConfirm(true);return;}try{remove();close();}catch(err){setError((err as Error).message);}}}><Trash2 size={15}/>{confirm?"Confirm deletion":"Delete"}</button>}<div className="wp-action-spacer"/><Action secondary onClick={close}>Cancel</Action><Action type="submit"><Check size={15}/>{submitLabel}</Action></div></form></ModalFrame>;
}
export function EntityManager<T extends {id:string}>({title,singular,rows,fields,save,remove,describe}:{title:string;singular:string;rows:T[];fields:FormField[];save:(value:T)=>void;remove:(value:T)=>void;describe?:(value:T)=>ReactNode}) {
  const[editing,setEditing]=useState<T|"new"|null>(null);const[query,setQuery]=useState("");
  const filtered=rows.filter(row=>JSON.stringify(row).toLowerCase().includes(query.toLowerCase()));
  return <><PageActions><label className="wp-search"><Search size={16}/><input aria-label={`Search ${title.toLowerCase()}`} value={query} onChange={e=>setQuery(e.target.value)} placeholder={`Search ${title.toLowerCase()}`}/></label><Action onClick={()=>setEditing("new")}><Plus size={15}/>New {singular}</Action></PageActions>{filtered.length?<div className="wp-feature-list">{filtered.map(row=><button type="button" className="wp-record-button wp-feature-record" key={row.id} onClick={()=>setEditing(row)}><div><h3>{(row as any).name??(row as any).title}</h3>{describe?describe(row):<p className="wp-excerpt">{(row as any).description??(row as any).body??(row as any).notes??""}</p>}</div><ArrowRight size={16}/></button>)}</div>:<EmptyState title={rows.length?"No matching records":`No ${title.toLowerCase()} yet`}>{rows.length?"Try a different search.":`Add ${/^[aeiou]/i.test(singular)?"an":"a"} ${singular} to get started.`}</EmptyState>}{editing&&<EditorDialog title={`${editing==="new"?"New":"Edit"} ${singular}`} fields={fields} record={editing==="new"?{}:editing} save={value=>save({...value,id:editing==="new"?crypto.randomUUID():editing.id} as T)} remove={editing==="new"?undefined:()=>remove(editing)} close={()=>setEditing(null)}/>}</>;
}
export function CharacterSelect({campaign,value,onChange,label="Character"}:{campaign:Campaign;value:string;onChange:(value:string)=>void;label?:string}) {
  return <label className="wp-inline-select"><span>{label}</span><select aria-label={label} value={value} onChange={e=>onChange(e.target.value)}><option value="">Choose a character</option>{campaign.characters.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>;
}
export function SetupLink({to,children}:{to:string;children:ReactNode}) { return <Link className="wp-inline-link" to={to}>{children}<ArrowRight size={14}/></Link>; }
