import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router";
import type { Character, Combatant } from "./model";
import { Calendar, CampaignNews, Timeline } from "./content-pages";
import { ArcadePage } from "./arcade-page";
import { ManageReceipts, Treasury } from "./economy-pages";
import { Market } from "./market-page";
import { Library } from "./management-pages";
import { Talents } from "./node-trees";
import { ArcadeManager, CampaignTools, ImageStorage, ManageAppearance, ManageInformation, ManageNews, ManageTags, PlayersAdmin, SystemStatus, type StorageStatus } from "./dm-pages";
import { PersonalBookmark, PersonalFiles } from "./personal-files";
import { WikiHome, WikiStudio } from "./wiki-pages";
import { WikiArticle } from "./wiki-article";
import { CampaignSearch } from "./campaign-search";
import { CombatMusic, CombatTable } from "./combat-pages";
import { Atlas } from "./map-page";
import { InvestigationBoard, Investigations } from "./investigations";
import { EmptyState, SetupLink, type PageProps } from "./ui";
import type { Role } from "./workspace";
import { ARCADE, ARCADE_MANAGER, NEWS, TREASURY, WIKI, WIKI_MAIN_PAGE_EDITOR } from "./navigation";

const WikiEditorWorkspace = lazy(() => import("./wiki-editor-workspace").then(module => ({ default: module.WikiEditorWorkspace })));

type Props = PageProps & Role & {
  editCharacter: (character?: Character) => void;
  editCombatant: (combatant?: Combatant) => void;
  openSettings: () => void;
  status?: StorageStatus;
};

export function CampaignPages(props: Props) {
  return <Routes>
    <Route path="interface/personal-files" element={<PersonalFiles {...props} page="character" edit={props.editCharacter}/>}/>
    <Route path="interface/personal-files/progression" element={<PersonalFiles {...props} page="progression" edit={props.editCharacter}/>}/>
    <Route path="interface/personal-files/inventory" element={<PersonalFiles {...props} page="inventory" edit={props.editCharacter}/>}/>
    <Route path="interface/personal-files/cards" element={<PersonalFiles {...props} page="cards" edit={props.editCharacter}/>}/>
    <Route path="interface/personal-files/information" element={<PersonalFiles {...props} page="information" edit={props.editCharacter}/>}/>
    <Route path="interface/personal-files/:characterId" element={<PersonalBookmark {...props}/>}/>
    <Route path={WIKI.slice(1)} element={<WikiHome {...props}/>}/>
    <Route path="interface/search-results" element={<CampaignSearch {...props}/>}/>
    <Route path="interface/inet-page/:entryId" element={<WikiArticle {...props}/>}/>
    <Route path={NEWS.slice(1)} element={<CampaignNews {...props}/>}/>
    <Route path="interface/combat" element={<CombatTable {...props}/>}/>
    <Route path="interface/combat/music" element={<CombatMusic {...props}/>}/>
    <Route path="interface/commerce" element={<Market {...props}/>}/>
    <Route path="interface/commerce/treasury" element={<Treasury {...props}/>}/>
    <Route path="interface/credits" element={<Navigate replace to={TREASURY}/>}/>
    <Route path="interface/credits/:playerId" element={<Navigate replace to={TREASURY}/>}/>
    <Route path="interface/intelli-maps" element={<Atlas {...props}/>}/>
    <Route path="interface/dm-area" element={<CampaignTools {...props}/>}/>
    <Route path="interface/dm-area/players" element={<PlayersAdmin {...props} edit={props.editCharacter}/>}/>
    <Route path="interface/dm-area/receipts" element={<ManageReceipts {...props}/>}/>
    <Route path="interface/dm-area/status" element={<SystemStatus {...props}/>}/>
    <Route path="interface/dm-area/library" element={<Library {...props}/>}/>
    <Route path="interface/dm-area/cards" element={<Library {...props} cardsOnly/>}/>
    <Route path="interface/dm-area/images" element={<ImageStorage {...props}/>}/>
    <Route path="interface/dm-area/nodes" element={<Talents {...props} startManaging/>}/>
    <Route path="interface/dm-area/wiki" element={<WikiStudio {...props}/>}/>
    <Route path="interface/dm-area/information" element={<ManageInformation {...props}/>}/>
    <Route path="interface/dm-area/news" element={<ManageNews {...props}/>}/>
    <Route path="interface/dm-area/tags" element={<ManageTags/>}/>
    <Route path="interface/dm-area/customization" element={<ManageAppearance {...props}/>}/>
    <Route path="interface/dm-area/calendar" element={<Calendar {...props}/>}/>
    <Route path={ARCADE_MANAGER.slice(1)} element={<ArcadeManager {...props}/>}/>
    <Route path={ARCADE.slice(1)} element={<ArcadePage {...props}/>}/>
    <Route path={WIKI_MAIN_PAGE_EDITOR.slice(1)} element={<Suspense fallback={<p className="wp-help">Loading editor…</p>}><WikiEditorWorkspace campaign={props.campaign} editMainPage/></Suspense>}/>
    <Route path="interface/wiki-editor/:entryId" element={<Suspense fallback={<p className="wp-help">Loading editor…</p>}><WikiEditorWorkspace campaign={props.campaign}/></Suspense>}/>
    <Route path="interface/wiki-graph" element={<Navigate replace to="/interface/dm-area/wiki?tab=graph"/>}/>
    <Route path="interface/cases" element={<Investigations {...props}/>}/>
    <Route path="interface/cases/:caseId" element={<InvestigationBoard {...props}/>}/>
    <Route path="interface/calendar" element={<Calendar {...props}/>}/>
    <Route path="interface/campaign-timeline" element={<Timeline {...props}/>}/>
    <Route path="*" element={<EmptyState title="Page not found"><SetupLink to="/interface">Back to Interface</SetupLink></EmptyState>}/>
  </Routes>;
}
