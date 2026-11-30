import { useState, type FormEvent } from "react";
import { ArrowRight, Moon, Shield, Sun, User } from "lucide-react";
import type { Appearance } from "./appearance";
import { ArtworkCredits, FoldoutIndex, FoldoutMargin, FoldoutVine } from "./book-design";
import { CloudError } from "./cloud-api";
import { newAccessCode } from "./cloud-model";
import type { HeraldicMarkId } from "./heraldry";
import { HeraldicMark } from "./ledger-ornaments";

type Profile = { name: string; subtitle: string; isDM: boolean; heraldicMark?: HeraldicMarkId };

export function LoginPage({ appearance, profile, canSignIn, statusError, onSignIn, onContinue, onSwitch, onRetry, onToggleMode }: {
  appearance: Appearance;
  profile?: Profile;
  canSignIn: boolean;
  statusError?: string;
  onSignIn: (code: string, replacement?: string) => Promise<void>;
  onContinue: () => void;
  onSwitch: () => Promise<void>;
  onRetry: () => void;
  onToggleMode: () => void;
}) {
  const [code, setCode] = useState("");
  const [replacement, setReplacement] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [copyStatus, setCopyStatus] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (pending || !code.trim()) return;
    setPending(true);
    setError("");
    try { await onSignIn(code, replacement || undefined); }
    catch (reason) {
      if (reason instanceof CloudError && reason.setup) setReplacement(newAccessCode());
      else setError(reason instanceof Error ? reason.message : "WP4 could not sign in.");
    } finally { setPending(false); }
  };

  const copyCode = async () => {
    try { await navigator.clipboard.writeText(replacement); setCopyStatus("Code copied."); }
    catch { setCopyStatus("Select the code and copy it."); }
  };

  return <main className="wp-login wp-briar-login wp-foldout-login">
    <header className="wp-book-running"><span>Wonderland Project 4</span><button className="wp-login-mode" onClick={onToggleMode}
      aria-label={`Switch to ${appearance.mode === "light" ? "dark" : "light"} mode`}>{appearance.mode === "light" ? <Moon size={18}/> : <Sun size={18}/>}
      <span>{appearance.mode === "light" ? "Dark" : "Light"} mode</span></button></header>
    <div className="wp-book-spread wp-book-entry"><FoldoutIndex isLogin/>
      <section className="wp-book-leaf wp-login-leaf" aria-labelledby="wp-login-title">
        <FoldoutVine/>
        <div className="wp-login-paper">
        <div className="wp-login-content">
          <h1 id="wp-login-title">Enter the campaign</h1>
          {profile ? <>
            <div className="wp-login-profile">{profile.heraldicMark ? <HeraldicMark mark={profile.heraldicMark}/> : profile.isDM ? <Shield size={24}/> : <User size={24}/>}
              <div><strong>{profile.name}</strong><span>{profile.subtitle}</span></div>
            </div>
            <button type="button" className="wp-button wp-login-submit" onClick={onContinue}>Continue<ArrowRight size={17}/></button>
            <button type="button" className="wp-text-button" onClick={() => { void onSwitch(); }}>Switch profile</button>
          </> : canSignIn ? <form onSubmit={submit} aria-busy={pending}>
            {replacement ? <>
              <p className="wp-login-subtitle">Save this new DM access code. Use it to sign in on any device.</p>
              <label className="wp-field"><span>New DM access code</span><input value={replacement} readOnly onFocus={event => event.target.select()}/></label>
              <button type="button" className="wp-text-button" onClick={() => { void copyCode(); }}>Copy code</button>
              {copyStatus && <p className="wp-help" role="status">{copyStatus}</p>}
            </> : <>
              <p className="wp-login-subtitle">Enter the access code for your profile.</p>
              <label className="wp-field"><span>Access code</span><input type="password" name="access-code" autoComplete="current-password"
                value={code} onChange={event => { setCode(event.target.value); setError(""); }} maxLength={80} required/></label>
            </>}
            {error && <p className="wp-form-error" role="alert">{error}</p>}
            <button type="submit" className="wp-button wp-login-submit" disabled={pending || !code.trim()}>
              {pending ? "Signing in…" : replacement ? "Finish DM setup" : "Sign in"}<ArrowRight size={17}/>
            </button>
            {replacement && <button type="button" className="wp-text-button" onClick={() => { setReplacement(""); setCopyStatus(""); setError(""); }} disabled={pending}>Back</button>}
          </form> : statusError ? <>
            <p className="wp-form-error" role="alert">{statusError}</p>
            <button type="button" className="wp-button wp-login-submit" onClick={onRetry}>Try again</button>
          </> : <p className="wp-login-subtitle" role="status">Connecting to WP4…</p>}
          {profile && statusError && <p className="wp-form-error" role="alert">{statusError}</p>}
        </div>
        <div className="wp-login-bookplate" aria-hidden="true"><span/></div>
        </div>
      </section><FoldoutMargin/>
    </div><ArtworkCredits/>
  </main>;
}
