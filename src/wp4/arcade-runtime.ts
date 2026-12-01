import { arcadeGames, arcadeOption, arcadeOptions, partyCanvas } from "./arcade-model";
import type { CloudConnection } from "./cloud-connection";

let active: { connection: CloudConnection; characterId: string } | null = null;

export function attachArcade(connection: CloudConnection, characterId: string) {
  const view = { connection, characterId };
  active = view;
  return () => { if (active === view) active = null; };
}

function campaign() {
  const cloud = active?.connection.read().cloud;
  return cloud?.profileId === "dm" ? cloud.campaign : undefined;
}

export function safeGetItem(key: string) {
  const state = campaign();
  if (!state || !active) return null;
  const name = key.replace(/^inet-/, "");
  if (name.endsWith("-highscore")) {
    const game = arcadeGames.find(row => row.id === name.slice(0, -10));
    const score = state.scores.find(row => row.game === game?.title && row.characterId === active?.characterId)?.score;
    return score === undefined ? null : String(score);
  }
  const option = arcadeOptions.find(value => value === name);
  return option ? state.arcade.options[option] ?? null : null;
}

export function safeSetItem(key: string, value: string) {
  const option = arcadeOptions.find(name => key === `inet-${name}`);
  if (!option || !arcadeOption(option, value) || !campaign() || !active) return;
  active.connection.update(state => state.arcade.options[option] === value ? state : {
    ...state, arcade: { ...state.arcade, options: { ...state.arcade.options, [option]: value } },
  });
}

export function addOwnedSticker(id: string) {
  const mark = id === "gnarpy" ? "champion-mark" : id === "gnarpy-miku" ? "victory-mark" : null;
  if (!mark || !campaign() || !active) return;
  active.connection.update(state => state.arcade.owned.includes(mark) ? state : {
    ...state, arcade: { ...state.arcade, owned: [...state.arcade.owned, mark] },
  });
}

export const appStore = {
  async loadPartyColorState<T>(fallback: T) { return (campaign()?.arcade.partyColor ?? fallback) as T; },
  async loadDmCustomizeState<T>(fallback: T) { return fallback; },
  async loadPartyColorCursors<T>(fallback: T) { return fallback; },
  async savePartyColorCursors(_value: unknown) {},
  async savePartyColorState(value: { canvasData: string }) {
    if (!partyCanvas(value.canvasData) || !campaign() || !active) return;
    active.connection.update(state => ({
      ...state, arcade: { ...state.arcade, partyColor: { ...state.arcade.partyColor, canvasData: value.canvasData } },
    }));
  },
};
