import { BookOpen, CalendarDays, FileText, History, Home, Map, Palette, Shield, Store, Swords, Trophy } from "lucide-react";

export const HOME = "/interface";
export const CODEX = "/interface/inet-search";
export const SEARCH = "/interface/search-results";
export const SESSION_LOG = "/interface/session-log";
export const WIKI_STUDIO = "/interface/dm-area/wiki";
export const wikiArticlePath = (id: string) => `/interface/inet-page/${encodeURIComponent(id)}`;
export const wikiEditPath = (id = "new") => `/interface/wiki-editor/${encodeURIComponent(id)}`;
export const sessionLogPath = (id: string) => `${SESSION_LOG}?session=${encodeURIComponent(id)}`;
export const mainSections = [
  { id: "interface", to: HOME, label: "Interface", icon: Home, description: "News, session notes, and the calendar." },
  { id: "personal", to: "/interface/personal-files", label: "Personal Files", icon: FileText, description: "Character sheets, inventory, abilities, and progression." },
  { id: "wiki", to: "/interface/inet-search", label: "Wiki", icon: BookOpen, description: "Search campaign articles, people, places, and rules." },
  { id: "combat", to: "/interface/combat", label: "Combat", icon: Swords, description: "Track initiative, turns, and hit points." },
  { id: "commerce", to: "/interface/commerce", label: "Commerce", icon: Store, description: "Shops, purchases, party gold, and loans." },
  { id: "maps", to: "/interface/intelli-maps", label: "Map", icon: Map, description: "Campaign map, locations, and notes." },
  { id: "dm", to: "/interface/dm-area", label: "DM Area", icon: Shield, description: "Manage players, campaign content, and investigations.", dmOnly: true },
];
export const sidebarLinks = [
  { to: "/interface/calendar", label: "Calendar & Weather", icon: CalendarDays },
  { to: "/interface/session-log", label: "Session Log", icon: FileText },
  { to: "/interface/campaign-timeline", label: "Campaign Timeline", icon: History },
  { to: "/interface/game", label: "Arcade", icon: Trophy },
  { to: "/interface/customization", label: "Customization", icon: Palette },
];
const personal = "/interface/personal-files";
const combat = "/interface/combat";
const commerce = "/interface/commerce";
const dm = "/interface/dm-area";

export const sectionTabs = {
  personal: [
    {to:personal,label:"Character"}, {to:`${personal}/progression`,label:"Progression"},
    {to:`${personal}/inventory`,label:"Inventory"}, {to:`${personal}/cards`,label:"Cards"},
    {to:`${personal}/information`,label:"Information"},
  ],
  combat: [{to:combat,label:"Players"},{to:`${combat}/music`,label:"Music"}],
  commerce: [{to:commerce,label:"Shops"},{to:`${commerce}/treasury`,label:"Treasury"},{to:`${commerce}/loans`,label:"Loans"}],
  dm: [
    {to:dm,label:"Setup"}, {to:`${dm}/players`,label:"Players"}, {to:`${dm}/status`,label:"System Status"},
    {to:`${dm}/library`,label:"Manage Items"},
    {to:`${dm}/cards`,label:"Manage Cards"}, {to:`${dm}/images`,label:"Image Storage"}, {to:`${dm}/nodes`,label:"Node Trees"},
    {to:`${dm}/information`,label:"Manage Info"}, {to:`${dm}/news`,label:"Manage News"}, {to:`${dm}/tags`,label:"Manage Tags"},
    {to:`${dm}/customization`,label:"Customization Editing"}, {to:`${dm}/calendar`,label:"Calendar & Weather"},
    {to:`${dm}/arcade`,label:"Arcade Manager"},
    {to:`${dm}/wiki`,label:"Wiki Studio"}, {to:"/interface/cases",label:"Investigations"},
  ],
};

// Old WP4 bookmarks remain usable without keeping a second set of pages.
const legacyRoutes = [
  ["/company",personal],
  ["/codex","/interface/inet-search"], ["/atlas","/interface/intelli-maps"],
  ["/chronicle","/interface/session-log"], ["/encounter","/interface/combat"],
  ["/library","/interface/dm-area/library"], ["/talents","/interface/personal-files/progression"],
  ["/market","/interface/commerce"], ["/treasury","/interface/commerce/treasury"],
  ["/calendar","/interface/calendar"],
  ["/timeline","/interface/campaign-timeline"], ["/investigations","/interface/cases"],
  ["/games","/interface/game"], ["/dm-area","/interface/dm-area"], ["/customization","/interface/customization"],
];
export function canonicalPath(pathname: string): string {
  const path=pathname.replace(/\/$/,"")||"/";
  if(path==="/profiles"||path==="/login")return "/";
  const retired = ["/strongholds", "/community", "/interface/nexus-nomad", "/interface/community",
    "/quests", "/workshop", `${personal}/quests`, `${personal}/workshop`, `${dm}/quests`, `${dm}/workshop`];
  if(retired.some(removed=>path===removed||path.startsWith(`${removed}/`)))return HOME;
  if(path.startsWith("/codex/"))return `/interface/inet-page/${path.slice(7)}`;
  if(path==="/interface/loan")return `${commerce}/loans`;
  if(path==="/interface/wiki-studio")return `${dm}/wiki`;
  if(path==="/interface/evidence-board")return "/interface/cases";
  for(const[oldPath,newPath]of legacyRoutes)if(path===oldPath||path.startsWith(`${oldPath}/`))return newPath+path.slice(oldPath.length);
  return path;
}
export function sectionForPath(path: string) {
  if(path===HOME || path===SEARCH)return mainSections.find(section=>section.id==="interface");
  if(path.startsWith("/interface/cases"))return mainSections.find(section=>section.id==="dm");
  if(path.startsWith("/interface/inet-page")||path.startsWith("/interface/inet-news"))return mainSections.find(section=>section.id==="wiki");
  if(path === "/interface/credits" || path.startsWith("/interface/credits/"))return mainSections.find(section=>section.id==="commerce");
  if(path.startsWith("/interface/wiki-editor/") || path === "/interface/wiki-graph")return mainSections.find(section=>section.id==="dm");
  return mainSections.find(section=>section.id!=="interface"&&(path===section.to||path.startsWith(`${section.to}/`)));
}
export function isDMPath(path: string) { return sectionForPath(canonicalPath(path))?.id === "dm"; }
