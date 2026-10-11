# Cases and Evidence Boards

**Cases** is a DM-only archive. Open **Cases** from the DM interface (`/interface/cases`), create a titled case, or open an existing one. Each case has its own Evidence Board (`/interface/cases/:caseId`), with separate notes, strings, and save history. The archive supports up to 100 cases.

The existing Evidence Board is preserved as the `default` case, including its notes, connections, authors, and revision history. The old `/interface/evidence-board` link redirects to Cases; the old API endpoints remain DM-only aliases for that default board. Players cannot list or access cases, including by entering a direct URL or calling an old endpoint. Access is checked against the server-resolved DM session, not a role supplied by the browser.

## Using the wall

- Add a note with a title and clue text, choose its paper color, and save it.
- Drag a note's pin strip to arrange suspects, locations, timelines, or theories. A focused pin strip also moves with the arrow keys: 20 pixels normally, or 50 with Shift.
- Choose the String tool or a string color, then click two different notes to connect them. Use colors to distinguish confirmed connections, suspicions, or competing theories.
- Click a string on the wall or in the index to change its color or label, or remove it.
- Open a note to edit its text and save explicitly. Deleting a note removes its attached strings.
- Drag the empty wall to pan. Ctrl/Command + scroll zooms; Shift + scroll moves horizontally. **Fit all** fits the notes into view.
- Search the index to find a clue and center it on the wall. In String mode, selecting an index note chooses a string endpoint.

Changes save to the selected case's server board, and an open board refreshes periodically. Moving a note changes its position without replacing a text edit from another DM tab or session. If another session edits a note while its editor is open, the older edit is rejected so the newer text is preserved. Review the latest note before explicitly saving your draft over it. Each note retains its original author.

If a board save cannot be confirmed, the failed change is retained on the DM's device for that case, including across reloads. **Retry** submits the same request safely; **Discard** removes the pending change and reloads that case's board. A discarded pending change may already have reached the server if only its response was interrupted, so the refreshed board is the source of truth. Changing cases does not send a pending change to the newly opened case.

An interrupted case creation can be resumed from the archive. Retrying uses the original case and request IDs; it does not create a second case or replace the contents of an existing one. Case names can be changed through the board title after opening a case.

## Deployment

The pages need the frontend update, database migrations, and updated Edge Function. Deploying only the frontend is insufficient. These commands are deployment instructions; running the regression checks does not apply migrations or deploy anything.

1. Apply pending migrations to the linked Supabase project with `npm run supabase:db:push`. The original board schema is `supabase/migrations/20261010000000_evidence_board.sql`; the additive Cases upgrade is `supabase/migrations/20261010010000_evidence_cases.sql`. Both are required on a project that has not yet received the board schema. A project with the original schema only needs the pending Cases upgrade; it preserves its existing default board and operation receipts.
2. Deploy the updated `make-server-8a5950b5` Edge Function with `npm run supabase:functions:deploy`.
3. Build and publish the frontend through the site's usual deployment process.

The tables and database functions do not allow direct browser access. The Edge Function verifies the existing session and requires the actual DM before listing, loading, creating, or changing a case. Revision checks preserve concurrent changes. Durable operation receipts are bound to their case and make repeated requests safe after an interrupted response, even when the local replay history has expired.

Run `npm run test:evidence-board` for focused checks of case isolation, case creation retries, concurrent note edits/moves, string validation and cleanup, session and DM-only boundaries (including legacy endpoints), wrong-case response rejection, and migration preservation guards. Run `npm run test:repairs` for the repository's repair checks. The focused suite uses the real model, server mutation and route code, and browser API with a mocked atomic database; it does not connect to a live Supabase project or execute SQL against one.
