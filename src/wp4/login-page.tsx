import { useState, type FormEvent } from "react";
import { ArrowRight, Moon, Shield, Sun } from "lucide-react";
import { MAX_PROFILE_PASSWORD, MIN_PROFILE_PASSWORD } from "./access-model";
import type { Appearance } from "./appearance";
import { ArtworkCredits, FoldoutIndex, FoldoutMargin, FoldoutVine } from "./book-design";
import { CloudError } from "./cloud-api";
import { newAccessCode } from "./cloud-model";
import type { HeraldicMarkId } from "./heraldry";
import { ProfileAvatar } from "./ledger-ornaments";

type Profile = { name: string; subtitle: string; isDM: boolean; heraldicMark?: HeraldicMarkId; picture?: string };

export function LoginPage({ appearance, profile, canSignIn, statusError, onSignIn, onDmContinue, onDmSetup, onContinue, onSwitch, onRetry, onToggleMode }: {
  appearance: Appearance;
  profile?: Profile;
  canSignIn: boolean;
  statusError?: string;
  onSignIn: (loginName: string, password: string) => Promise<void>;
  onDmContinue: () => Promise<void>;
  onDmSetup: (code: string, recovery?: string) => Promise<void>;
  onContinue: () => void;
  onSwitch: () => Promise<void>;
  onRetry: () => void;
  onToggleMode: () => void;
}) {
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [dmSetup, setDmSetup] = useState(false);
  const [code, setCode] = useState("");
  const [replacement, setReplacement] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [copyStatus, setCopyStatus] = useState("");

  const signIn = async (action: () => Promise<void>, kind: "player" | "dm" | "setup") => {
    if (pending) return;
    setPending(true);
    setError("");
    try { await action(); }
    catch (reason) {
      if (reason instanceof CloudError && kind === "dm" && reason.status === 401) setDmSetup(true);
      else if (reason instanceof CloudError && kind === "setup" && reason.setup) setReplacement(newAccessCode());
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
            <div className="wp-login-profile"><ProfileAvatar picture={profile.picture} mark={profile.heraldicMark} isDM={profile.isDM}/>
              <div><strong>{profile.name}</strong><span>{profile.subtitle}</span></div>
            </div>
            <button type="button" className="wp-button wp-login-submit" onClick={onContinue}>Continue<ArrowRight size={17}/></button>
            <button type="button" className="wp-text-button" onClick={() => { void onSwitch(); }}>Switch profile</button>
          </> : canSignIn ? dmSetup ? <form className="wp-login-fields" aria-busy={pending} onSubmit={(event: FormEvent) => {
            event.preventDefault();
            void signIn(() => onDmSetup(code, replacement || undefined), "setup");
          }}>
            <p className="wp-login-subtitle">Authorize this browser once to continue as DM.</p>
            {replacement ? <>
              <label className="wp-field"><span>DM recovery code</span><input value={replacement} readOnly onFocus={event => event.target.select()}/></label>
              <p className="wp-help">Save this code to authorize another browser later.</p>
              <button type="button" className="wp-text-button" onClick={() => { void copyCode(); }}>Copy recovery code</button>
              {copyStatus && <p className="wp-help" role="status">{copyStatus}</p>}
            </> : <label className="wp-field"><span>Setup or recovery code</span><input type="password" autoComplete="off"
              value={code} onChange={event => { setCode(event.target.value); setError(""); }} maxLength={64} required/></label>}
            {error && <p className="wp-form-error" role="alert">{error}</p>}
            <button type="submit" className="wp-button wp-login-submit" disabled={pending || !code.trim()}>
              {pending ? "Signing in…" : "Trust this browser"}<ArrowRight size={17}/>
            </button>
            <button type="button" className="wp-text-button" onClick={() => {
              setDmSetup(false); setCode(""); setReplacement(""); setCopyStatus(""); setError("");
            }} disabled={pending}>Back to sign-in</button>
          </form> : <>
            <form className="wp-login-fields" aria-busy={pending} onSubmit={(event: FormEvent) => {
              event.preventDefault();
              void signIn(() => onSignIn(name, password), "player");
            }}>
              <label className="wp-field"><span>Sign-in name</span><input name="username" autoComplete="username" autoCapitalize="none" spellCheck={false}
                value={name} onChange={event => { setName(event.target.value); setError(""); }} maxLength={48} required/></label>
              <label className="wp-field"><span>Password</span><input type="password" name="password" autoComplete="current-password"
                value={password} onChange={event => { setPassword(event.target.value); setError(""); }}
                minLength={MIN_PROFILE_PASSWORD} maxLength={MAX_PROFILE_PASSWORD * 2} required/></label>
              {error && <p className="wp-form-error" role="alert">{error}</p>}
              <button type="submit" className="wp-button wp-login-submit" disabled={pending || !name.trim() || !password}>
                {pending ? "Signing in…" : "Sign in"}<ArrowRight size={17}/>
              </button>
            </form>
            <div className="wp-dm-login">
              <button type="button" className="wp-button secondary" disabled={pending} onClick={() => { void signIn(onDmContinue, "dm"); }}>
                <Shield size={16} aria-hidden="true"/>Continue as DM
              </button>
            </div>
          </> : statusError ? <>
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
