import type { SignInProfile } from "./access-model";
import { CLOUD_PATH, type CampaignCommand, type CloudState, type ImportedSetting, type Snapshot } from "./cloud-model";
import type { Campaign } from "./model";

type Requests = {
  load: [Record<string, never>, CloudState];
  "login-profiles": [Record<string, never>, { profiles: SignInProfile[] }];
  "sign-in": [{ profileId: string; password: string }, { profileId: string }];
  "sign-out": [Record<string, never>, Record<string, never>];
  save: [{ revision: number; campaign: Campaign; importedSettings?: ImportedSetting[] }, Snapshot];
  command: [{ revision: number; command: CampaignCommand }, Snapshot];
  "get-setting": [{ setting: string; profileId?: string }, { value: unknown }];
  "put-setting": [{ setting: string; value: unknown; profileId?: string }, { value: unknown }];
  "set-profile-password": [{ profileId: string; password: string }, Record<string, never>];
};

export class CloudError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export type CloudRequest = <Action extends keyof Requests>(action: Action, data: Requests[Action][0]) => Promise<Requests[Action][1]>;

export const cloudRequest: CloudRequest = async (action, data) => {
  let response: Response;
  try {
    response = await fetch(CLOUD_PATH, {
      method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...data }), signal: AbortSignal.timeout(20000),
    });
  } catch { throw new CloudError(503, "WP4 could not reach Supabase. Try again shortly."); }
  const result = await response.json().catch(() => undefined);
  if (!response.ok) throw new CloudError(response.status, result?.error || "WP4 could not reach Supabase. Try again shortly.");
  if (!result) throw new CloudError(503, "WP4 received an incomplete response. Try again shortly.");
  return result;
};
