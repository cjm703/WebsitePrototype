# Evidence Board

The Evidence Board is a shared case wall for the DM and logged-in players. Open **Evidence Board** from the main interface (`/interface/evidence-board`). Everyone works on the same board and can edit its notes and strings, so a clue added by one player is available to the others. Each note records its original author.

## Using the wall

- Add a note with a title and clue text, choose its paper color, and save it.
- Drag a note's pin strip to arrange suspects, locations, timelines, or theories. A focused pin strip also moves with the arrow keys: 20 pixels normally, or 50 with Shift.
- Choose the String tool or a string color, then click two different notes to connect them. Use colors to distinguish confirmed connections, suspicions, or competing theories.
- Click a string on the wall or in the index to change its color or label, or remove it.
- Open a note to edit its text and save explicitly. Deleting a note removes its attached strings.
- Drag the empty wall to pan. Ctrl/Command + scroll zooms; Shift + scroll moves horizontally. **Fit all** fits the notes into view.
- Search the index to find a clue and center it on the wall. In String mode, selecting an index note chooses a string endpoint.

Changes save to the shared server board, and open boards refresh periodically. Moving a note changes its position without replacing someone else's text edit. If another player edits a note while its editor is open, the older edit is rejected so the newer text is preserved. Review the latest note before explicitly saving your draft over it.

If a save cannot be confirmed, the failed change is retained on that player's device, including across reloads. **Retry** submits the same request safely; **Discard** removes the pending change and reloads the shared board. A discarded pending change may already have reached the server if only its response was interrupted, so the refreshed board is the source of truth.

## Deployment

The page needs both the frontend update and the new database and Edge Function changes. Deploying only the frontend is insufficient.

1. Apply `supabase/migrations/20261010000000_evidence_board.sql` to the linked Supabase project with `npm run supabase:db:push`.
2. Deploy the updated `make-server-8a5950b5` Edge Function with `npm run supabase:functions:deploy`.
3. Build and publish the frontend through the site's usual deployment process.

The board table does not allow direct browser writes. The Edge Function verifies the player's existing session and applies individual operations through a service-role database function. Revision checks preserve concurrent changes, and operation IDs make repeated requests safe after an interrupted response.

Run `npm run test:evidence-board` for the board's focused regression checks, or `npm run test:repairs` for the repository's repair checks.
