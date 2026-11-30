import { createContext, useContext } from "react";
import type { CloudConnection } from "./cloud-connection";
import type { Settings } from "./cloud-model";

const missingConnection = { connection: null, settings: {}, partyBalance: undefined, pending: false, error: "" };
export const WP4CloudContext = createContext<{
  connection: CloudConnection | null;
  settings: Settings;
  partyBalance?: number;
  pending: boolean;
  error: string;
}>(missingConnection);
export const useWP4Cloud = () => useContext(WP4CloudContext);
