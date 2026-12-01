import { useEffect, useId, useState, type FormEvent } from "react";
import { ArrowRight, Moon, Sun } from "lucide-react";
import { MAX_PROFILE_PASSWORD, MIN_PROFILE_PASSWORD, type SignInProfile } from "./access-model";
import type { Appearance } from "./appearance";
import { ArtworkCredits, FoldoutIndex, FoldoutMargin, FoldoutVine } from "./book-design";
import type { HeraldicMarkId } from "./heraldry";
import { ProfileAvatar } from "./ledger-ornaments";

type Profile = { name: string; subtitle: string; isDM: boolean; heraldicMark?: HeraldicMarkId; picture?: string };
type SignInFormProps = {
  listProfiles: () => Promise<SignInProfile[]>;
  onSignIn: (profileId: string, password: string) => Promise<void>;
};

function ProfileSignInForm({ listProfiles, onSignIn }: SignInFormProps) {
  const profileLabel = useId();
  const [profiles, setProfiles] = useState<SignInProfile[]>([]);
  const [profileId, setProfileId] = useState("");
  const [password, setPassword] = useState("");
  const [retry, setRetry] = useState(0);
  const [listError, setListError] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const isDm = profileId === "dm";

  useEffect(() => {
    let current = true;
    listProfiles().then(result => {
      if (current) setProfiles(result);
    }).catch(reason => {
      if (current) setListError(reason instanceof Error ? reason.message : "Could not load the profiles.");
    });
    return () => { current = false; };
  }, [listProfiles, retry]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending || !profileId || (!isDm && !password)) return;
    setPending(true);
    setError("");
    try { await onSignIn(profileId, password); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "WP4 could not sign in."); }
    finally { setPending(false); }
  };

  return <form className="wp-login-fields" aria-busy={pending || (!profiles.length && !listError)}
    onSubmit={event => { void submit(event); }}>
    <label className="wp-field"><span id={profileLabel}>Profile</span>
      <select name="profile" aria-labelledby={profileLabel} value={profileId} required disabled={pending || !profiles.length} onChange={event => {
        setProfileId(event.target.value); setPassword(""); setError("");
      }}>
        <option value="" disabled>{profiles.length || listError ? "Choose a profile" : "Loading profiles…"}</option>
        {profiles.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
      </select>
    </label>
    <label className="wp-field"><span>Password</span><input type="password" name="password" autoComplete="current-password"
      value={password} onChange={event => { setPassword(event.target.value); setError(""); }}
      disabled={pending || !profileId} minLength={MIN_PROFILE_PASSWORD} maxLength={MAX_PROFILE_PASSWORD * 2} required={!isDm}/></label>
    {listError && <>
      <p className="wp-form-error" role="alert">{listError}</p>
      <button type="button" className="wp-text-button" onClick={() => { setListError(""); setRetry(value => value + 1); }}>Try again</button>
    </>}
    {error && <p className="wp-form-error" role="alert">{error}</p>}
    <button type="submit" className="wp-button wp-login-submit" disabled={pending || !profileId || (!isDm && !password)}>
      {pending ? "Signing in…" : "Sign in"}<ArrowRight size={17}/>
    </button>
  </form>;
}

export function LoginPage({ appearance, profile, canSignIn, statusError, listProfiles, onSignIn, onContinue, onSwitch, onRetry, onToggleMode }: {
  appearance: Appearance;
  profile?: Profile;
  canSignIn: boolean;
  statusError?: string;
  onContinue: () => void;
  onSwitch: () => Promise<void>;
  onRetry: () => void;
  onToggleMode: () => void;
} & SignInFormProps) {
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
          </> : canSignIn ? <ProfileSignInForm listProfiles={listProfiles} onSignIn={onSignIn}/> : statusError ? <>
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
