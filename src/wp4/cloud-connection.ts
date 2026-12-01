import { CloudError, cloudRequest, type CloudRequest } from "./cloud-api";
import { SETTING, type CampaignCommand, type CloudState, type ImportedSetting, type RunCommand, type Snapshot } from "./cloud-model";
import type { Campaign } from "./model";

type SettingChange = { setting: string; profileId: string; value: unknown };
type ConnectionState = {
  phase: "loading" | "signed-out" | "signed-in" | "unavailable";
  cloud: CloudState | null;
  pending: boolean;
  error: string;
  conflict: boolean;
};

const initial: ConnectionState = { phase: "loading", cloud: null, pending: false, error: "", conflict: false };
const message = (error: unknown) => error instanceof Error ? error.message : "WP4 could not save this change.";
const settingKey = (profileId: string, setting: string) => JSON.stringify([profileId, setting]);

export class CloudConnection {
  private state: ConnectionState;
  private confirmed: Campaign | undefined;
  private readonly listeners = new Set<() => void>();
  private readonly settingChanges = new Map<string, SettingChange>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private saving: Promise<void> | undefined;
  private reading: Promise<void> | undefined;
  private working = false;

  constructor(private readonly request: CloudRequest = cloudRequest, signedIn?: CloudState | null) {
    this.state = signedIn === undefined ? initial : { ...initial, phase: signedIn ? "signed-in" : "signed-out", cloud: signedIn };
    this.confirmed = signedIn?.campaign;
  }

  read = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  private set(patch: Partial<ConnectionState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach(listener => listener());
  }

  private loadState(cloud: CloudState) {
    this.confirmed = cloud.campaign;
    this.set({ phase: "signed-in", cloud, pending: false, error: "", conflict: false });
  }

  private clear() {
    this.confirmed = undefined;
    this.settingChanges.clear();
    clearTimeout(this.timer);
  }

  refresh = (discard = false): Promise<void> => {
    if (this.reading) return this.reading;
    if (this.saving || this.working || !discard && (this.state.pending || this.state.conflict)) return Promise.resolve();
    const before = this.state;
    this.reading = this.request("load", {}).then(cloud => {
      if (this.state !== before || this.working) return;
      if (discard) this.clear();
      this.loadState(cloud);
    }).catch(error => {
      if (this.state !== before || this.working) return;
      if (error instanceof CloudError && error.status === 401) {
        this.clear();
        this.set({ phase: "signed-out", cloud: null, pending: false, error: "", conflict: false });
      } else if (before.phase === "loading" || before.phase === "unavailable" || discard) {
        this.set({ phase: before.cloud ? "signed-in" : "unavailable", error: message(error) });
      }
    }).finally(() => { this.reading = undefined; });
    return this.reading;
  };

  private async loadAfterSignIn() {
    this.clear();
    this.set({ phase: "loading", cloud: null, pending: false, error: "", conflict: false });
    // An earlier signed-out check might still be in flight.
    await this.reading;
    await this.refresh();
  }

  signIn = async (loginName: string, password: string) => {
    await this.request("sign-in", { loginName, password });
    await this.loadAfterSignIn();
  };

  continueDm = async () => {
    await this.request("dm-continue", {});
    await this.loadAfterSignIn();
  };

  setUpDm = async (code: string, recoveryCode?: string) => {
    await this.request("dm-setup", { code, recoveryCode });
    await this.loadAfterSignIn();
  };

  rememberDmBrowser = async () => { await this.request("dm-remember-browser", {}); };
  forgetDmBrowser = async () => { await this.request("dm-forget-browser", {}); };

  signOut = async () => {
    try {
      await this.flush();
      this.working = true;
      await this.request("sign-out", {});
      this.clear();
      this.set({ phase: "signed-out", cloud: null, pending: false, error: "", conflict: false });
      return true;
    } catch (error) {
      this.set({ error: message(error) });
      return false;
    } finally { this.working = false; }
  };

  private current() {
    if (!this.state.cloud) throw new Error("Sign in to open the campaign.");
    return this.state.cloud;
  }

  update = (change: (current: Campaign) => Campaign) => {
    if (this.working) {
      const error = new Error("Wait for the current campaign action to finish before editing.");
      this.report(error);
      throw error;
    }
    const cloud = this.current();
    const campaign = change(cloud.campaign);
    if (campaign === cloud.campaign) return;
    this.set({ cloud: { ...cloud, campaign }, pending: true });
    this.schedule();
  };

  getSetting = async (setting: string, profileId?: string) => {
    const target = profileId ?? this.current().profileId;
    const key = settingKey(target, setting);
    if (this.settingChanges.has(key)) return this.settingChanges.get(key)!.value;
    const result = await this.request("get-setting", { setting, profileId: target });
    return this.settingChanges.has(key) ? this.settingChanges.get(key)!.value : result.value;
  };

  setSetting = (setting: string, value: unknown, profileId?: string) => {
    const cloud = this.current();
    const target = profileId ?? cloud.profileId;
    const key = settingKey(target, setting);
    this.settingChanges.set(key, { setting, profileId: target, value });
    const settings = target === cloud.profileId ? { ...cloud.settings, [setting]: value } : cloud.settings;
    this.set({ cloud: { ...cloud, settings }, pending: true });
    this.schedule();
  };

  private schedule() {
    clearTimeout(this.timer);
    if (!this.state.conflict && !this.working) {
      this.timer = setTimeout(() => { void this.flush().catch(() => {}); }, 450);
    }
  }

  private async drain() {
    try {
      if (this.state.conflict) throw new Error(this.state.error);
      for (;;) {
        const cloud = this.current();
        if (cloud.campaign !== this.confirmed) {
          const result = await this.request("save", { revision: cloud.revision, campaign: cloud.campaign });
          this.accept(result, cloud.campaign);
          continue;
        }
        const next = this.settingChanges.entries().next();
        if (next.done) break;
        const [key, change] = next.value;
        await this.request("put-setting", change);
        if (this.settingChanges.get(key) === change) this.settingChanges.delete(key);
      }
      this.set({ pending: false, error: "", conflict: false });
    } catch (error) {
      this.report(error);
      throw error;
    }
  }

  private flush(): Promise<void> {
    clearTimeout(this.timer);
    if (this.saving) return this.saving;
    if (!this.state.pending) return Promise.resolve();
    if (this.working) return Promise.reject(new Error("Wait for the current campaign action to finish."));
    this.saving = this.drain().finally(() => { this.saving = undefined; });
    return this.saving;
  }

  private accept(result: Snapshot, sent: Campaign) {
    const current = this.current();
    this.confirmed = result.campaign;
    this.set({ cloud: { ...current, ...result, campaign: current.campaign === sent ? result.campaign : current.campaign } });
  }

  private report(error: unknown) {
    this.set({ error: message(error), conflict: this.state.conflict || error instanceof CloudError && error.status === 409 });
  }

  retry = () => { void this.flush().catch(() => {}); };
  saveNow = () => this.flush();

  private async exclusive(task: (cloud: CloudState) => Promise<Snapshot>) {
    await this.flush();
    if (this.working || this.state.pending) throw new Error("Wait for the current save to finish.");
    const cloud = this.current();
    this.working = true;
    try {
      const result = await task(cloud);
      this.accept(result, cloud.campaign);
      this.set({ error: "", conflict: false });
      return result;
    } catch (error) {
      this.report(error);
      throw error;
    } finally {
      this.working = false;
      if (this.state.pending) this.schedule();
    }
  }

  command: RunCommand = async (command: CampaignCommand) => {
    const result = await this.exclusive(cloud => this.request("command", { command, revision: cloud.revision }));
    const cloud = this.current();
    if (command.kind === "checkout" && !this.settingChanges.has(settingKey(cloud.profileId, SETTING.cart))) {
      this.set({ cloud: { ...cloud, settings: { ...cloud.settings, [SETTING.cart]: [] } } });
    }
    return result;
  };

  restore = async (campaign: Campaign, importedSettings?: ImportedSetting[]) => {
    await this.exclusive(cloud => this.request("save", { revision: cloud.revision, campaign, importedSettings }));
    await this.refresh();
  };

  playerLogin = async (profileId: string) => (await this.request("get-player-login", { profileId })).loginName;
  setPlayerLogin = async (profileId: string, loginName: string, password: string) => {
    await this.flush();
    return (await this.request("set-player-login", { profileId, loginName, password })).loginName;
  };
}
