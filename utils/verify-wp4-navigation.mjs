import assert from "node:assert/strict";
import { createServer } from "vite";

const vite=await createServer({configFile:false,envFile:false,root:process.cwd(),appType:"custom",server:{middlewareMode:true},optimizeDeps:{noDiscovery:true,include:[]}});
try {
  const navigation=await vite.ssrLoadModule("/src/wp4/navigation.ts");
  const sessions=await vite.ssrLoadModule("/src/wp4/session.ts");
  const model=await vite.ssrLoadModule("/src/wp4/model.ts");
  const appearance=await vite.ssrLoadModule("/src/wp4/appearance.ts");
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
  assert.equal(navigation.sectionForPath("/interface/inet-news").label,"Wiki");
  assert(navigation.isDMPath("/interface/cases/example"));
  assert(navigation.isDMPath("/interface/wiki-editor/new"));
  assert(navigation.isDMPath(navigation.WIKI_MAIN_PAGE_EDITOR));
  assert(navigation.isDMPath("/interface/dm-area/receipts"));
  assert(!navigation.isDMPath("/interface/commerce/treasury"));

  const values=new Map([["inet-session-token","original-session"]]);
  const accessed=[];
  const storage={getItem:key=>{accessed.push(key);return values.get(key)??null;},setItem:(key,value)=>{accessed.push(key);values.set(key,value);},removeItem:key=>{accessed.push(key);values.delete(key);}};
  assert.equal(sessions.readSession(storage),null);
  assert.throws(()=>sessions.startSession(storage,""));
  sessions.startSession(storage,"dm");assert(sessions.sessionIsValid(sessions.readSession(storage),[]));
  sessions.startSession(storage,"player-a");assert(sessions.sessionIsValid(sessions.readSession(storage),["player-a"]));
  assert(!sessions.sessionIsValid(sessions.readSession(storage),[]));
  sessions.endSession(storage);assert.equal(sessions.readSession(storage),null);
  values.set(sessions.SESSION_KEY,"invalid");assert.equal(sessions.readSession(storage),null);
  assert(accessed.every(key=>key===sessions.SESSION_KEY));assert.equal(values.get("inet-session-token"),"original-session");

  const campaign=model.newCampaign();const character={...model.newCharacter(),id:"player-a",name:"Test profile",profileSubtitle:"Travels the north road"};campaign.characters.push(character);
  campaign.dmProfileSubtitle="Keeps the campaign log";
  campaign.lore.push({id:"main-page",title:"Campaign welcome",category:"Lore",body:"Start with the field guide."},
    {id:"guide",title:"Field guide",category:"People",body:"Existing article."});
  campaign.wikiMainPageId="main-page";
  campaign.notices.push({id:"news-old",title:"Earlier notice",date:"2026-11-01",category:"News",body:"Earlier news text"},{id:"news-new",title:"Latest notice",date:"2026-11-28",category:"News",body:"Latest news text"});
  campaign.sessions.push({id:"session-old",title:"Earlier session",date:"2026-11-01",body:"Earlier session notes"},{id:"session-new",title:"Latest session",date:"2026-11-28",body:"Latest session notes"});
  campaign.calendar.date="2026-11-28";campaign.calendarEvents.push({id:"event-a",title:"Planned session",date:"2026-11-28",type:"Session",notes:"",sessionId:"session-new"});
  const local=new Map([[model.STORAGE_KEY,JSON.stringify(campaign)]]);const tab=new Map();
  const memory=map=>({getItem:key=>map.get(key)??null,setItem:(key,value)=>map.set(key,value),removeItem:key=>map.delete(key)});
  globalThis.window={localStorage:memory(local),sessionStorage:memory(tab)};
  const {renderApplication}=await vite.ssrLoadModule("/utils/wp4-render-fixture.tsx");
  const originalError=console.error;console.error=(...args)=>{if(!String(args[0]).includes("useLayoutEffect does nothing on the server"))originalError(...args);};
  try {
    local.set(model.STORAGE_KEY,JSON.stringify(model.newCampaign()));
    let html=renderApplication("/");assert(html.includes("Select profile"));assert(html.includes("Enter the campaign"));assert(!html.includes("Open Commerce"));
    for (const removed of ["Profile register","Campaign records","The campaign book","❧","Field notes","No player profiles yet","Local profiles on this browser","wp-book-folio"]) {
      assert(!html.includes(removed),`Login must omit ${removed}`);
    }
    local.set(model.STORAGE_KEY,JSON.stringify(campaign));
    assert(html.includes("Blackthorn by John Henry Dearle, 1892"));assert(html.includes("No Known Copyright Restrictions"));
    assert(html.includes("wp-foldout-vine"));assert(html.includes("/wp4-assets/licenses/IM-Fell-English-OFL.txt"));
    sessions.startSession(window.sessionStorage,"dm");
    html=renderApplication("/");assert(html.includes("Enter the campaign"),"The starting URL must remain the login page even with an existing local session");
    assert(html.includes("Keeps the campaign log"));
    html=renderApplication("/interface");
    assert(html.includes("wp-briar-layout"));assert(html.includes("wp-foldout-vine"));assert(html.includes("Blackthorn by John Henry Dearle, 1892"));
    assert.doesNotMatch(html, /wp-footer|>Local campaign</, "Campaign pages must omit the shared footer");
    assert.doesNotMatch(html, /Field notes|Foldout notes|wp-foldout-ribbon/, "The right margin must use the full space for artwork");
    assert(html.includes('class="wp-foldout-flap" aria-hidden="true"'));
    let position=-1;for(const section of navigation.mainSections){const next=html.indexOf(`aria-label="Open ${section.label}"`);assert(next>position,`${section.label} must appear in the selected order`);position=next;}
    assert(!html.includes('class="wp-sidebar'));
    assert(!html.includes('aria-label="Open Quests"'));
    assert(html.includes("Session Log"));assert(html.includes("Open session log"));assert(html.includes("Customization"));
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
    assert(html.includes("Start with the field guide."));assert(html.includes("Edit main page"));
    html=renderApplication("/interface/inet-page/guide");
    assert(html.includes("<h1>Wiki Article</h1>"));assert(!html.includes("Codex"));
    html=renderApplication("/interface/inet-search?category=People");
    assert(html.includes("Existing article."));assert(!html.includes("Start with the field guide."));
    for(const removed of ['aria-label="Open Community"','aria-label="Open Headquarters"','aria-label="Roll dice"',"Saved on this browser","Record each session.","Next event","Campaign news","New campaign"])assert(!html.includes(removed),`${removed} must not remain on Interface`);
    for (const path of ["/interface/personal-files","/interface/dm-area"]) {
      html=renderApplication(path);
      assert(!/href="[^"]*\/\b(?:quests|workshop)\b/.test(html),`${path} must keep the retired tools out of navigation`);
    }
    sessions.startSession(window.sessionStorage,"player-a");
    html=renderApplication("/interface");assert(!html.includes('aria-label="Open DM Area"'));assert(html.includes("Test profile"));
    html=renderApplication("/");assert(html.includes("Travels the north road"));
    html=renderApplication("/interface/customization");assert(html.includes("Edit login subtitle"));
    html=renderApplication("/interface/inet-search");assert(html.includes("Start with the field guide."));assert(!html.includes("Edit main page"));
    html=renderApplication(navigation.WIKI_MAIN_PAGE_EDITOR);assert(html.includes("DM profile required"));
    html=renderApplication("/interface/dm-area");assert(html.includes("DM profile required"));
    html=renderApplication("/interface/personal-files");assert(html.includes("Test profile"));assert(html.includes("Hit points"));
    sessions.endSession(window.sessionStorage);html=renderApplication("/interface/commerce");assert(!html.includes("Shop Directory"),"Deep links must not display campaign tools before profile login");
  } finally { console.error=originalError; }
  assert.equal(local.get(model.STORAGE_KEY),JSON.stringify(campaign),"Navigation and login must not rewrite campaign data");
  console.log("WP4 navigation checks passed: login entry, local sessions, main-site section order, nested tools, redirects, DM views, and campaign preservation.");
}finally{await vite.close();}
