import type { CloudConnection } from "../cloud-connection";
import type { Campaign } from "../model";

let current: CloudConnection | null = null;

export function attachEditorConnection(connection: CloudConnection) {
  current = connection;
  return () => { if (current === connection) current = null; };
}

export function editorConnection() {
  if (!current?.read().cloud) throw new Error("Sign in to open the editor.");
  return current;
}

export function editorCampaign() {
  return editorConnection().read().cloud!.campaign;
}

export function editorProfile() {
  return current?.read().cloud?.profileId ?? "";
}

export async function saveEditorChanges(change: (campaign: Campaign) => Campaign) {
  const connection = editorConnection();
  connection.update(change);
  await connection.saveNow();
}
