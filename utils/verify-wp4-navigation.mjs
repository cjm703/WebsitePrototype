import assert from "node:assert/strict";
import { createServer } from "vite";

const vite=await createServer({configFile:false,envFile:false,root:process.cwd(),appType:"custom",server:{middlewareMode:true},optimizeDeps:{noDiscovery:true,include:[]}});
try {
  const navigation=await vite.ssrLoadModule("/src/wp4/navigation.ts");
  const model=await vite.ssrLoadModule("/src/wp4/model.ts");
  const calendar=await vite.ssrLoadModule("/src/wp4/campaign-calendar.ts");
  const moon=await vite.ssrLoadModule("/src/wp4/moon-phase.ts");
  assert.deepEqual(navigation.mainSections.map(s=>s.label),["Interface","Personal Files","Wiki","Combat","Commerce","Map","DM Area"]);
  const mappings={"/quests":"/interface","/codex":"/interface/inet-search","/treasury":"/interface/commerce/treasury","/interface/loan":"/interface/commerce/treasury","/interface/commerce/loans":"/interface/commerce/treasury","/workshop":"/interface","/strongholds":"/interface","/community":"/interface","/interface/community":"/interface","/interface/nexus-nomad/example":"/interface","/investigations":"/interface/cases","/profiles":"/","/codex/article":"/interface/inet-page/article"};
  for(const[oldPath,newPath]of Object.entries(mappings))assert.equal(navigation.canonicalPath(oldPath),newPath);
  for(const section of ["personal-files","dm-area"])for(const retired of ["quests","workshop"])assert.equal(navigation.canonicalPath(`/interface/${section}/${retired}`),"/interface");
  assert.deepEqual(navigation.sectionTabs.personal.map(tab=>tab.label),["Character","Progression","Inventory","Cards","Information"]);
  assert.deepEqual(navigation.sectionTabs.commerce.map(tab=>tab.label),["Shops","Treasury"]);
  assert(navigation.sectionTabs.dm.every(tab=>!["Quests","Workshop"].includes(tab.label)));
  assert.equal(navigation.sectionForPath(mappings["/treasury"]).label,"Commerce");
  assert.equal(navigation.sectionForPath(mappings["/investigations"]).label,"DM Area");
  assert.equal(navigation.sectionForPath("/interface").label,"Interface");
  assert.equal(navigation.sectionForPath("/interface/inet-page/article").label,"Wiki");
  assert.equal(navigation.sectionForPath(navigation.NEWS).label,"Interface");
  assert(navigation.isDMPath("/interface/cases/example"));
  assert(navigation.isDMPath("/interface/wiki-editor/new"));
  assert(navigation.isDMPath(navigation.WIKI_MAIN_PAGE_EDITOR));
  assert(navigation.isDMPath("/interface/dm-area/receipts"));
  assert(!navigation.isDMPath("/interface/commerce/treasury"));
  assert(navigation.isDMPath("/interface/game"));
  assert.equal(navigation.canonicalPath("/games"), navigation.ARCADE);
  assert(navigation.sidebarLinks.every(link => link.to !== navigation.ARCADE && link.label !== "Arcade"));

  const campaign=model.newCampaign();const character={...model.newCharacter(),id:"player-a",name:"Test profile",profileSubtitle:"Travels the north road"};campaign.characters.push(character);
  campaign.dmProfileSubtitle="Keeps the campaign log";
  campaign.lore.push({id:"main-page",title:"Campaign welcome",category:"Lore",body:"Start with the field guide."},
    {id:"guide",title:"Field guide",category:"People",body:"Existing article."});
  campaign.wikiMainPageId="main-page";
  campaign.notices.push({id:"news-old",title:"Earlier notice",date:"2026-11-01",category:"News",body:"Earlier news text"},{id:"news-new",title:"Latest notice",date:"2026-11-28",category:"News",body:"Latest news text"});
  campaign.sessions.push({id:"session-old",title:"Earlier session",date:"2026-11-01",body:"Earlier session notes"},{id:"session-new",title:"Latest session",date:"2026-11-28",body:"Latest session notes"});
  campaign.calendar.date="2026-11-28";campaign.calendarEvents.push({id:"event-a",title:"Planned session",date:"2026-11-28",type:"Session",notes:"",sessionId:"session-new"});
  const serialized = JSON.stringify(campaign);
  const probeBrowserStorage = () => { throw new Error("Rendering must not read browser storage"); };
  globalThis.window={get localStorage(){return probeBrowserStorage()},get sessionStorage(){return probeBrowserStorage()}};
  const {renderApplication: render}=await vite.ssrLoadModule("/utils/wp4-render-fixture.tsx");
  let profileId = "";
  const renderApplication = route => render(route, profileId ? { campaign, profileId, revision: 1, settings: {}, partyBalance: 0 } : null);
  const originalError=console.error;console.error=(...args)=>{if(!String(args[0]).includes("useLayoutEffect does nothing on the server"))originalError(...args);};
  try {
    let html=renderApplication("/");assert.match(html, /<select name="profile"/);assert(html.includes("Password"));
    assert(html.includes("Enter the campaign"));assert(!html.includes("Open Commerce"));
    assert.doesNotMatch(html, /Sign-in name|Continue as DM|Authorize|Setup or recovery code/);
    for (const removed of ["Profile register","Campaign records","The campaign book","❧","Field notes","No player profiles yet","Local profiles on this browser","wp-book-folio"]) {
      assert(!html.includes(removed),`Login must omit ${removed}`);
    }
    assert(html.includes("Blackthorn by John Henry Dearle, 1892"));assert(html.includes("No Known Copyright Restrictions"));
    assert(html.includes("wp-foldout-vine"));assert(html.includes("/wp4-assets/licenses/IM-Fell-English-OFL.txt"));
    profileId = "dm";
    html=renderApplication("/");assert(html.includes("Enter the campaign"),"The starting URL must let a signed-in profile continue");
    assert(html.includes("Keeps the campaign log"));
    html=renderApplication("/interface");
    assert(html.includes("wp-briar-layout"));assert(html.includes("wp-foldout-vine"));assert(html.includes("Blackthorn by John Henry Dearle, 1892"));
    assert.doesNotMatch(html, /wp-footer|>Local campaign</, "Campaign pages must omit the shared footer");
    assert.doesNotMatch(html, /Field notes|Foldout notes|wp-foldout-ribbon/, "The right margin must use the full space for artwork");
    assert(html.includes('class="wp-foldout-flap" aria-hidden="true"'));
    let position=-1;for(const section of navigation.mainSections){const next=html.indexOf(`aria-label="Open ${section.label}"`);assert(next>position,`${section.label} must appear in the selected order`);position=next;}
    assert(!html.includes('class="wp-sidebar'));
    assert(!html.includes('aria-label="Open Quests"'));
    assert(html.includes("Session Log"));assert(html.includes("Open session log"));
    assert(!html.includes(`href="${navigation.ARCADE}"`),"Arcade belongs in DM Area");
    assert(html.includes(`class="wp-button secondary wp-interface-customization" href="${navigation.CUSTOMIZATION}"`));
    assert(html.indexOf('id="wp-home-news"')<html.indexOf('id="wp-home-sessions"'));
    assert(html.indexOf('id="wp-home-sessions"')<html.indexOf('id="wp-home-calendar"'));
    assert(html.indexOf("Latest notice")<html.indexOf("Earlier notice"));assert(html.includes("Latest news text"));
    assert(html.indexOf("Latest session")<html.indexOf("Earlier session"));assert(html.includes("Latest session notes"));
    assert(html.includes(`aria-label="${calendar.calendarDateLabel("2026-11-28")}, 1 event, ${moon.moonPhase("2026-11-28").name}"`));assert(html.includes("Planned session"));
    assert(html.includes('href="/interface/session-log?session=session-new"'));assert(html.includes("Read session notes"));
    html=renderApplication("/interface/session-log?session=session-new");
    assert(html.includes("Latest session notes"));assert(!html.includes("Earlier session notes"));
    html=renderApplication("/interface/inet-search");
    assert(!html.includes("wp-book-folio"));
    assert(!html.includes("People, places, campaign history, and rules."));
    assert(html.includes("<h1>Wiki</h1>"));assert(html.includes('aria-label="Search the Wiki"'));assert(!html.includes("Codex"));
    assert.match(html, /<details class="wp-wiki-category-menu">/);assert(html.includes('aria-label="Find a category"'));
    assert.doesNotMatch(html, /World Info|Features and Terms|href="\/interface\/inet-news"/);
    assert(html.includes("Start with the field guide."));assert(html.includes("Edit main page"));
    html=renderApplication(navigation.NEWS);
    assert(html.includes("Latest notice"));assert(!html.includes('aria-label="Wiki sections"'));
    html=renderApplication("/interface/inet-page/guide");
    assert(html.includes("<h1>Wiki Article</h1>"));assert(!html.includes("Codex"));
    html=renderApplication("/interface/inet-search?category=People");
    assert(html.includes("Existing article."));assert(!html.includes("Start with the field guide."));
    html=renderApplication("/interface/inet-search?category=People&q=unmatched");
    assert(html.includes("No articles match these filters."));assert(!html.includes("Existing article."));
    for(const removed of ['aria-label="Open Community"','aria-label="Open Headquarters"','aria-label="Roll dice"',"Saved on this browser","Record each session.","Next event","Campaign news","New campaign"])assert(!html.includes(removed),`${removed} must not remain on Interface`);
    for (const path of ["/interface/personal-files","/interface/dm-area"]) {
      html=renderApplication(path);
      assert(!/href="[^"]*\/\b(?:quests|workshop)\b/.test(html),`${path} must keep the retired tools out of navigation`);
    }
    html=renderApplication("/interface/dm-area/status");
    assert.match(html, /DM password/);assert.match(html, /Save password/);assert.doesNotMatch(html, /Trust this browser|Forget this browser/);
    profileId = "player-a";
    html=renderApplication("/interface");assert(!html.includes('aria-label="Open DM Area"'));assert(html.includes("Test profile"));
    html=renderApplication("/");assert(html.includes("Travels the north road"));
    html=renderApplication(navigation.CUSTOMIZATION);
    assert(html.includes('aria-label="Customization tools"'));assert(html.includes('aria-label="Display mode"'));
    assert(html.includes("My collection"));assert(html.includes("Sound effects"));
    html=renderApplication("/interface/inet-search");assert(html.includes("Start with the field guide."));assert(!html.includes("Edit main page"));
    html=renderApplication(navigation.WIKI_MAIN_PAGE_EDITOR);assert(html.includes("DM profile required"));
    html=renderApplication(navigation.ARCADE);assert(html.includes("DM profile required"));assert(!html.includes("Alien Cat Runner"));
    html=renderApplication("/interface/dm-area");assert(html.includes("DM profile required"));
    html=renderApplication("/interface/personal-files");assert(html.includes("Test profile"));assert(html.includes("Hit points"));
    profileId = "";html=renderApplication("/interface/commerce");assert(!html.includes("Shop Directory"),"Deep links must not display campaign tools before profile login");
  } finally { console.error=originalError; }
  assert.equal(JSON.stringify(campaign),serialized,"Navigation and login must not rewrite campaign data");
  console.log("WP4 navigation checks passed: sign-in entry, main-site section order, nested tools, redirects, DM views, and campaign preservation.");
}finally{await vite.close();}
