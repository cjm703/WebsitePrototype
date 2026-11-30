# Wonderland Project 4

## Existing website

The main site is a React 18 / TypeScript campaign application built with Vite and Tailwind. React Router serves the login at `/`, the public wiki at `/wiki`, and campaign tools under `/interface`. Vercel proxies its API to a Supabase Edge Function. Shared tables and documents store characters, inventory, ability cards, progression, combat, wiki content, maps, calendars, sessions, community, commerce, credits, loans, facilities, crafting, games, and DM content.

The original startup seeds legacy data and loads player sessions and customization. WP4 has an independent HTML entry, source directory, stylesheet set, and storage keys. It never imports that startup, its data seeds, authentication, or API clients. The original navigation does not link to WP4.

## Plan and scope

The requested subpage option is implemented at `/wp4/`, which opens the profile login page. Entering a profile opens `/wp4/interface`. Its general page structure matches the main site, with plain wording and medieval styling. All campaign records start empty. The map starts with a grid and room for a campaign image.

The contents are ordered Interface, Personal Files, Wiki, Combat, Commerce, Map, and DM Area. Foldout Ledger places the section index beside a wide reading page and an illustrated notes fold. Interface shows News, recent Session Log entries, and an interactive month calendar in that order. Profile details and additional tools are available under Profile & tools. The index becomes a Contents disclosure on small screens. The top bar has no dice shortcut or routine save-status message; storage problems still produce warnings.

The additional tools are kept inside their matching sections:

- Codex is inside Wiki.
- Personal Files has Character, Progression, Inventory, Cards, and Information tabs.
- Commerce has Shops, Treasury, and Loans tabs.
- Headquarters, Community, Quests, and Workshop links return to Interface. Existing strongholds, posts, quests, blueprints, and work orders stay in the campaign backup.
- Investigations, player management, and content management are inside DM Area.

Old WP4 URLs redirect to these locations. Campaign data is preserved. Calendar, Session Log, Campaign Timeline, Arcade, and Customization stay in the interface's tools area, like the main website.

| Main website area | WP4 page | Implemented behavior |
| --- | --- | --- |
| Login/profile selection | Login | Player/DM profile selection, a local session, logout, separate display settings |
| Intelli Interface | Interface | News, recent Session Log entries, month calendar, and search across published wiki articles, sessions, visible map locations, and available shop catalogs |
| Personal Files | Character, Progression, Inventory, Cards, Information | Character picker, sheet, timed effects, source trackers, experience, node progress, magic lists, equipment, money, inventory, cards, and folders |
| I-Net wiki | Codex, Wiki Studio, and Wiki Editor | Searchable articles with illuminated initials, block editing, live preview, automatic drafts, version history, and link graph |
| Item/card/status management | Manage Items and Manage Cards | Equipment, prices, stock, weight, defense, cards, effects, and reusable images |
| Node trees | Node Trees | Expandable DM canvas, mobile node settings, saved positions, undo for moves and links, character assignments, prerequisites, training points, unlocks, and card rewards |
| Combat | Players and Music | Player vitals, initiative, rounds, dice, table log, and a local playlist |
| Commerce | Shops | Individual storefronts, default and per-character shop access, and a cart drawer with multi-shop checkout |
| Credits and loans | Treasury | One account per profile, searchable transaction history with purchase receipts, and return and refund stamps |
| News | News | DM notices shown on Interface and the Wiki news page |
| Calendar/weather | Calendar | Campaign date, weather, monthly calendar, and events linked to session notes |
| Session log | Sessions | Dated session write-ups with links from Interface, Calendar, and search |
| Campaign timeline | Timeline | Milestones, categories, and links to sessions |
| Map | Map | One interactive canvas with a compass at the heading, a side panel, image settings, pins, zoom, pan, layers, fog, routes, and article links |
| Evidence cases and board | Investigations | Cases, searchable evidence, pinned notes, and labeled connections |
| Arcade | Games | Rune memory, high/low dice, character best scores |
| DM Area | Campaign tools | Foldout phone index, player archive and restore, system status, image storage, shared files, tags, news, player appearance, calendar, arcade, and backups |
| Customization | Customization | Separate light/dark palettes per local profile |

WP4's Customization page saves a light palette and a dark palette for each local profile. The color controls edit the selected mode, and each palette can be reset separately.

## Data rules

The campaign calendar has 13 months of 28 days, followed by one Year Day outside the months and weekdays (365 days total, no leap days). The DM can rename the months and Year Day through Calendar names on the Calendar page. The defaults are Month 1–13 and Year Day. Names are stored in the campaign and its backups. A new campaign starts its calendar view at year 1. The Interface and Calendar page share the same grid, including a Print month action that prints the displayed month, its moon symbols, and a dated list of events. The last month includes Year Day in the print view. Campaign date and event editors accept all thirteen months and Year Day. Session, news, transaction, and other real-world record dates retain their ordinary date fields.

Both calendar views show one moon with a continuous 28-day cycle, anchored to a new moon on year 1, month 1, day 1. Each date and Year Day show one of eight named phase symbols. A key below the grid shows the symbols in order. The selected date shows a larger moon with its exact illumination, its phase name, and percentage lit. The panel also lists the first new moon and full moon after the selected date. A circular Blackthorn frame surrounds the engraved dial. The illustration stacks above the phase text on phones. Year Day advances the cycle, so phases shift by one day in each following year. The original SVG illustrations and symbols are included in the bundle and dedicated to CC0.

Campaign dates use a `wp4:` prefix internally, so they can be distinguished from previous Gregorian dates. Existing calendar date strings are preserved in storage and backups, and are shown at the corresponding day number of their original year. For old leap years, days 365 and 366 both remain visible on Year Day. Editing one of those dates saves it in the new calendar format. Backup validation accepts the new format and previous valid dates; invalid month/day combinations are rejected.

- The WP4 campaign uses `wonderland-project-4:campaign:v1`. Wiki drafts, display settings, carts, and profile selection use separate WP4-prefixed keys.
- Earlier WP4 version 1 backups receive empty new sections. Original-site exports and malformed records are rejected.
- Plain-text wiki articles still render and can be edited as blocks. Drafts stay in this browser. Backups retain up to 12 earlier published versions per article. Old map sheets stay in backups. The Map page uses the primary campaign map.
- Shop access follows the default status unless a character has an override. Checkout saves stock, gold, inventory, and one receipt together. A stale checkout leaves the cart available after reload.
- Treasury shows the signed-in player's balance, transactions, and receipts paid from that account. The DM profile uses the party treasury. Existing loan records are preserved in campaign backups.
- The DM can return an item, refund an item, or do both from a receipt in **DM Area → Setup → Manage receipts**. Returns move eligible inventory back to the original stock listing. Refunds credit the original payer. Each adjustment is recorded on the receipt.
- The DM can record gold for a character in **DM Area → Players**. Party and character balances cannot become negative. Archived players retain their records for restoration.
- The DM can create, copy, assign, and arrange trees. New trees start unassigned. Earlier nodes use automatic layout until moved. Talent unlocks check prerequisites and points, then apply costs and grant up to three cards. Dashed visual links show paths on the diagram.
- The node editor remembers the last tree and zoom level for each tree in this browser. Undo is available for recent moves and visual link changes while editing a tree.
- Corrupt saved campaigns are preserved. Changes from another tab pause saving to prevent silent overwrites.
- No original character, account, world, wiki, ability pack, balance, map record, or score is copied.

## Local workspace limits

WP4 is a local campaign workspace. Content persists in the browser and can be moved with a WP4 JSON backup. The login selects a local profile for the tab session. Choosing DM enables management views in that browser. Shared multiplayer, server authentication, and online messaging would require a campaign backend.

General pages correspond to the main site. Individual sci-fi subsystems, firearm assemblies, original arcade games, and advanced graphical editors are replaced by simpler fantasy tools. Their original data is not used.

## Verification

- Production builds emit the original `dist/index.html` and separate `dist/wp4/index.html`.
- Isolation checks walk WP4 imports and reject original-store/API imports or direct network data calls.
- Tests cover empty sections, original-storage preservation, backup compatibility, Wiki drafts and version history, per-character shop access, atomic checkout, partial refunds and restocking, linked calendar events, node editing and progression, and 35 rendered routes.
- Appearance tests cover original player isolation, legacy themes, separate mode palettes, resets, CSS variables, WP4 persistence, and separate local profiles.
- Navigation tests cover the login starting page, session persistence/logout, direct-link handling, main-site section order, grouped tools, old URL redirects, player/DM views, and preservation of existing campaign data.
- Isolated browser checks cover profile scope, progression, sources, timed effects, checkout, inventory, crafting, salvage, loan offers and repayment, combat logging and audio, wiki editing and links, map layers and fog, evidence links, profile archive and restoration, and light and dark layouts.
- Original source/runtime, workshop, credits, node-tree, sticker, office-signal, evidence-board, dead-JSX, and dependency checks pass. The existing card-editor test has an unrelated SIN-description wording assertion failure; its ability pack and test were not modified.
- Foldout Ledger was checked in the browser at 320, 768, and 1280 pixels, in light and dark modes. Text-range checks found no text intersecting the decorative layout boxes and no horizontal page overflow on the home, Codex, Quests, Treasury, Workshop, Strongholds, Investigations, Customization, and login pages. Long unbroken quest titles and character names, expanded navigation/tools, and a narrow campaign-settings dialog were also checked.
- Browser download completion remains unverified because its download-event listener stalled. Backup parsing is tested. A View backup JSON fallback is available; its exported format and empty starting collections were verified through the browser.

Browser record tests use `localhost`, separate from the empty `127.0.0.1` preview. No live backend or original campaign records were read or changed during WP4 verification.

## Run and deploy

On Windows, double-click `Start-WP4.cmd` in the project folder, then open `http://127.0.0.1:5173/wp4/`. Keep its window open. This launcher uses the Node runtime already installed with Codex and does not require `pnpm` or `npm` in the terminal path.

If a package manager is available, `pnpm dev` (or `npm run dev`) also starts the site. Run `pnpm build` for both applications and `pnpm test:wp4` for WP4 checks.

The dedicated address is [wp4.voltengraad.com](https://wp4.voltengraad.com/). Vercel sends its entry requests to WP4 on that hostname. The main site also serves WP4 at [voltengraad.com/wp4](https://voltengraad.com/wp4/). The production project deploys from the repository's `main` branch.
## Foldout Ledger design

The design uses three book leaves with a chapter index, a wide reading page, and a narrow illustrated notes fold. The login page is the entry point. On smaller screens the index becomes a Contents disclosure. On phones the notes fold moves below the reading page. The right Blackthorn border grows with the page and repeats down to the lower paper edge. Its session link sits above the artwork. The heading vine, ribbon, illustration, and ruled areas occupy dedicated layout boxes outside text and control areas. Dialogs, editors, the nested tools, customization, and the remaining campaign pages share the paper and ink treatment.

The page header, side borders, and moon frame use Blackthorn artwork from Te Papa, which marks the source image No Known Copyright Restrictions. The site serves its own copies of the artwork and unmodified SIL Open Font License fonts. Copyright notices, license texts, source URLs, checksums, and the original WP4 artwork’s CC0 dedication ship in `public/wp4-assets/`. See `ATTRIBUTIONS.md`. Artist credits and an Artwork & licenses disclosure appear on the login and campaign pages.

The contents leaf has a broad flowering border beneath its navigation. Its artwork uses the same side padding as the notes fold on desktop. On smaller screens it becomes a horizontal band below Contents. Both borders scale with the space available in their own margins and preserve the proportions of the print. Each side blends several crops from John Henry Dearle’s 1892 *Blackthorn Wallpaper* into a long strip, with different starting points across the book. The moon phase is framed by a circular crop from the same print. To rebuild the artwork, run `node utils/create-wp4-blackthorn-tiles.mjs <path-to-source-image>` in a Node environment with Sharp available. The script accepts the Sharp module path as an optional second argument. The asset credits list the Te Papa source image.

New profiles start with the Foldout Ledger palettes. Returning profiles use their saved appearance settings.
