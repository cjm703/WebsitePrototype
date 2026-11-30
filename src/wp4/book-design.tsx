import { Link } from "react-router";
import { mainSections, sectionTabs } from "./navigation";

const roman = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII"];
export function BookIndex({isDM,activeId,mobile=false}:{isDM:boolean;activeId?:string;mobile?:boolean}) {
  return <nav className="wp-book-index" aria-label={mobile?"Mobile contents":"Book contents"}>{mainSections.filter(section=>!("dmOnly"in section&&section.dmOnly)||isDM).map(section=><Link key={section.id} to={section.to} aria-label={`Open ${section.label}`} aria-current={activeId===section.id?"page":undefined}><span aria-hidden="true">{roman[mainSections.indexOf(section)]}</span><span className="wp-foldout-index-label">{section.label}</span></Link>)}</nav>;
}

export function FoldoutIndex({isDM=false,activeId,isLogin=false}:{isDM?:boolean;activeId?:string;isLogin?:boolean}) {
  return <aside className={`wp-foldout-index ${isLogin?"wp-foldout-login-index":""}`} aria-label="Campaign book">
    {isLogin?<div className="wp-foldout-intro"><span className="wp-book-imprint">The campaign book</span><p className="wp-foldout-intro-title">Wonderland<span>Project 4</span></p><p>Campaign records,<br/>notes, and plans.</p></div>:<><div className="wp-foldout-desktop-contents"><h2>Contents</h2><BookIndex isDM={isDM} activeId={activeId}/></div><details className="wp-foldout-mobile-contents"><summary>Contents</summary><BookIndex isDM={isDM} activeId={activeId} mobile/></details></>}
    <div className="wp-foldout-index-ornament" aria-hidden="true" data-book-decoration=""/>
    <span className="wp-foldout-index-fleuron" aria-hidden="true" data-book-decoration="">❧</span>
  </aside>;
}

export function FoldoutVine() { return <div className="wp-foldout-vine" aria-hidden="true" data-book-decoration=""/>; }

export function FoldoutMargin({isLogin=false}:{isLogin?:boolean}) {
  return <aside className="wp-foldout-flap" aria-label="Foldout notes">
    <div className="wp-foldout-ribbon" aria-hidden="true" data-book-decoration=""/>
    <h2>Field notes</h2>
    <div className="wp-foldout-flap-copy">{isLogin?<p>Wonderland<br/>Project 4</p>:<Link to="/interface/session-log">Open session log</Link>}</div>
    <div className="wp-foldout-ornament" aria-hidden="true" data-book-decoration=""/>
  </aside>;
}

export function ArtworkCredits() {
  return <div className="wp-art-credits">
    <p><a href="https://collections.tepapa.govt.nz/object/159001" target="_blank" rel="noreferrer">Blackthorn by John Henry Dearle, 1892</a> · Te Papa</p>
    <details><summary>Artwork &amp; licenses</summary><div className="wp-art-credit-details">
      <p><strong>Blackthorn artwork.</strong> John Henry Dearle designed <cite>Blackthorn Wallpaper</cite> for Morris &amp; Co. in 1892. This print was made by Sanderson. Museum of New Zealand Te Papa Tongarewa, Walter C Cook Decorative Art Collection, Gift of Walter Cook, 1992, GH004500. WP4 uses the print for the borders, moon ring, and wiki initial frames. <a href="https://www.tepapa.govt.nz/about-collections-online" target="_blank" rel="noreferrer">No Known Copyright Restrictions</a>.</p>
      <p><strong>Fonts:</strong> IM FELL English by Igino Marini, and UnifrakturMaguntia by j. ‘mach’ wust and Peter Wiegel. Both are used under the SIL Open Font License 1.1. <a href="/wp4-assets/licenses/IM-Fell-English-OFL.txt" target="_blank" rel="noreferrer">IM FELL English license</a> · <a href="/wp4-assets/licenses/UnifrakturMaguntia-OFL.txt" target="_blank" rel="noreferrer">UnifrakturMaguntia license</a>.</p>
      <p><strong>Icons:</strong> Lucide contributors; portions by Cole Bemis / Feather. <a href="/wp4-assets/licenses/Lucide-ISC.txt" target="_blank" rel="noreferrer">ISC license and copyright notice</a>.</p>
      <p>The WP4 mark, moon phases, compass rose, and receipt stamps are original project artwork made available under CC0. <a href="/wp4-assets/licenses/ASSET-CREDITS.txt" target="_blank" rel="noreferrer">Full asset record and sources</a>.</p>
    </div></details>
  </div>;
}

export function bookPageTitle(path:string,fallback:string) {
  if (path === "/interface/inet-search") return "Codex";
  if (path === "/interface/search-results") return "Search";
  if (path === "/interface/inet-news") return "News";
  if (path.startsWith("/interface/wiki-editor/")) return "Wiki Editor";
  if (mainSections.some(section => section.to === path)) return fallback;
  return Object.values(sectionTabs).flat().find(tab => tab.to === path)?.label ||
    (path.startsWith("/interface/cases/") ? "Investigation" : path.startsWith("/interface/inet-page/") ? "Codex Article" : fallback);
}

export function bookPageDescription(path:string,fallback:string) {
  if (path.startsWith("/interface/wiki-editor/")) return "Build and preview an article.";
  const descriptions:Record<string,string>={
    "/interface/inet-search":"People, places, campaign history, and rules.",
    "/interface/search-results":"Find articles, sessions, locations, and shop items.",
    "/interface/dm-area/wiki":"Manage campaign articles and rules.",
    "/interface/commerce/treasury":"Party funds, character accounts, and transactions.",
    "/interface/commerce/loans":"Loan offers, balances, and repayments.",
    "/interface/combat/music":"Tracks and playback for the table.",
    "/interface/personal-files/inventory":"Equipment, money, and possessions.",
    "/interface/personal-files/cards":"Assigned cards and node trees.",
    "/interface/personal-files/information":"Character files and shared reference material.",
    "/interface/cases":"Cases, clues, and related notes.",
  };
  return descriptions[path]||fallback;
}
