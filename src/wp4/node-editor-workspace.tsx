import { useMemo } from "react";
import { DMNodeTreeBuilder } from "@wp4-editor/nodes";
import { managedCards } from "./editor-runtime/catalog";
import { EditorWorkspace } from "./editor-workspace";
import type { Campaign } from "./model";

export function NodeEditorWorkspace({ campaign }: { campaign: Campaign }) {
  const cards = useMemo(() => managedCards(campaign), [campaign]);
  return <EditorWorkspace type="nodes">
    <DMNodeTreeBuilder players={campaign.characters} cards={cards} allowCampaignTrees={false} showPointCosts/>
  </EditorWorkspace>;
}
