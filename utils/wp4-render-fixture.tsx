import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { CampaignPages } from "../src/wp4/campaign-pages";
import { WonderlandApp } from "../src/wp4/App";
import { CloudConnection } from "../src/wp4/cloud-connection";
import type { CloudState } from "../src/wp4/cloud-model";
import type { Campaign } from "../src/wp4/model";
import type { Role } from "../src/wp4/workspace";

export function renderPage(campaign: Campaign, route: string, role: Role = { isDM: true }) {
  return renderToStaticMarkup(<MemoryRouter initialEntries={[`/${route}`]}><CampaignPages campaign={campaign} update={() => {}} editCharacter={() => {}} editCombatant={() => {}} openSettings={() => {}} {...role}/></MemoryRouter>);
}

export function renderApplication(route: string, account: CloudState | null = null) {
  return renderToStaticMarkup(<MemoryRouter initialEntries={[route]}><WonderlandApp providedConnection={new CloudConnection(undefined, account)}/></MemoryRouter>);
}
