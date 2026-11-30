import { useState, type FormEvent } from "react";
import { ArrowRight, Moon, Shield, Sun, User } from "lucide-react";
import type { Campaign } from "./model";
import type { Appearance } from "./appearance";
import { ArtworkCredits, FoldoutIndex, FoldoutMargin, FoldoutVine } from "./book-design";

export function LoginPage({campaign,appearance,lastProfileId,onLogin,onToggleMode}:{campaign:Campaign;appearance:Appearance;lastProfileId:string;onLogin:(id:string)=>void;onToggleMode:()=>void}) {
  const[selected,setSelected]=useState(lastProfileId==="dm"||campaign.characters.some(c=>c.id===lastProfileId)?lastProfileId:"");
  const[error,setError]=useState("");
  const character=campaign.characters.find(c=>c.id===selected);
  const submit=(event:FormEvent)=>{event.preventDefault();setError("");try{if(!selected)throw new Error("Choose a profile.");onLogin(selected);}catch(err){setError((err as Error).message||"This browser could not start a local session.");}};
  return <main className="wp-login wp-briar-login wp-foldout-login">
    <header className="wp-book-running"><span>Wonderland Project 4</span><button className="wp-login-mode" onClick={onToggleMode} aria-label={`Switch to ${appearance.mode==="light"?"dark":"light"} mode`}>{appearance.mode==="light"?<Moon size={18}/>:<Sun size={18}/>}<span>{appearance.mode==="light"?"Dark":"Light"} mode</span></button></header>
    <div className="wp-book-spread wp-book-entry"><FoldoutIndex isLogin/>
    <section className="wp-book-leaf wp-login-leaf" aria-labelledby="wp-login-title">
      <div className="wp-book-folio"><span>WP4 Login · Profile register</span><span>II</span></div>
      <FoldoutVine/>
      <div className="wp-login-content"><h1 id="wp-login-title">Enter the campaign</h1><p className="wp-login-subtitle">Choose a profile to continue.</p>
        <form onSubmit={submit}><label className="wp-field"><span>Select profile</span><select value={selected} aria-label="Select profile" onChange={event=>{setSelected(event.target.value);setError("");}} required><option value="" disabled>Choose a profile</option>{campaign.characters.length>0&&<optgroup label="Players">{campaign.characters.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>}<optgroup label="Campaign"><option value="dm">DM</option></optgroup></select></label>
          {selected&&<div className="wp-login-profile">{selected==="dm"?<Shield size={24}/>:<User size={24}/>}<div><strong>{selected==="dm"?"DM":character?.name}</strong><span>{selected==="dm"?"Campaign setup and player management":[character?.ancestry,character?.calling,`Level ${character?.level}`].filter(Boolean).join(" · ")}</span></div></div>}
          {!campaign.characters.length&&<p className="wp-login-note">No player profiles yet. Choose DM, then add players in DM Area.</p>}
          {error&&<p className="wp-form-error" role="alert">{error}</p>}
          <button type="submit" className="wp-button wp-login-submit" disabled={!selected}>Enter campaign<ArrowRight size={17}/></button>
        </form><p className="wp-login-note wp-login-local">Local profiles on this browser. No password protection.</p>
      </div>
      <span className="wp-book-endmark" aria-hidden="true" data-book-decoration="">❧</span>
    </section><FoldoutMargin isLogin/></div><ArtworkCredits/>
  </main>;
}
