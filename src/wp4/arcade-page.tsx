import { lazy, Suspense, useCallback, useLayoutEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { ArrowLeft, Gamepad2, Trophy } from "lucide-react";
import { arcadeGames, recordArcadeScore, type ArcadeGameId } from "./arcade-model";
import { attachArcade } from "./arcade-runtime";
import { ArcadeShop } from "./arcade-shop";
import { DiceGame, MemoryGame } from "./arcade-small-games";
import { useWP4Cloud } from "./cloud-context";
import { ARCADE_MANAGER } from "./navigation";
import { Action, dateLabel, EditorDialog, EmptyState, localDate, PageActions, Panel, SetupLink, type PageProps } from "./ui";
import { choicesFrom, FilterSelect, SubTabs } from "./workspace";
import "./arcade.css";
import "./arcade-games.css";

const components = {
  snake: lazy(() => import("@wp4-arcade/snake").then(module => ({ default: module.SnakeGame }))),
  runner: lazy(() => import("@wp4-arcade/runner").then(module => ({ default: module.RunnerGame }))),
  partycolor: lazy(() => import("@wp4-arcade/partycolor").then(module => ({ default: module.PartyColor }))),
  osu: lazy(() => import("@wp4-arcade/osu").then(module => ({ default: module.OsuGame }))),
  bossfight: lazy(() => import("@wp4-arcade/bossfight").then(module => ({ default: module.BossFightLauncher }))),
  doodlejump: lazy(() => import("@wp4-arcade/doodlejump").then(module => ({ default: module.DoodleJumpGame }))),
};

const tabs = ["Games", "Customization shop", "Scores"];

export function ArcadePage({ campaign, update }: PageProps) {
  const [params, setParams] = useSearchParams();
  const [characterId, setCharacterId] = useState("");
  const tab = tabs.find(name => params.get("tab") === name) ?? tabs[0];
  const games = arcadeGames.filter(game => !campaign.arcade.hiddenGames.includes(game.title));
  const active = games.find(game => game.id === params.get("game"));
  const close = () => setParams({}, { replace: true });
  return <>
    <SubTabs label="Arcade sections" options={tabs} value={tab} onChange={name => {
      setParams(name === "Games" ? {} : { tab: name }, { replace: true });
    }}/>
    {tab === "Games" && <>
      {active ? <GameSession key={active.id} campaign={campaign} update={update} game={active} characterId={characterId} close={close}/> :
        <>
          <PageActions>
            <FilterSelect label="Score profile" value={characterId} onChange={setCharacterId}
              options={[{ value: "", label: "DM" }, ...choicesFrom(campaign.characters)]}/>
            <SetupLink to={ARCADE_MANAGER}>Manage arcade</SetupLink>
          </PageActions>
          {games.length ? <div className="wp-arcade-directory">{games.map(game => {
            const high = campaign.scores.find(row => row.characterId === characterId && row.game === game.title);
            return <button key={game.id} className="wp-record-button wp-arcade-game-card" type="button" onClick={() => setParams({ game: game.id })}>
              <Gamepad2 size={19} aria-hidden="true"/>
              <div><h2>{game.title}</h2><p>{game.description}</p>
                {high && <small><Trophy size={13} aria-hidden="true"/>Best score {high.score.toLocaleString()}</small>}
              </div>
            </button>;
          })}</div> : <EmptyState title="No games enabled">Enable games in Arcade Manager.</EmptyState>}
        </>}
    </>}
    {tab === "Customization shop" && <ArcadeShop campaign={campaign} update={update}/>}
    {tab === "Scores" && <ArcadeScores campaign={campaign}/>}
  </>;
}

function GameSession({ game, characterId, campaign, update, close }: PageProps & {
  game: (typeof arcadeGames)[number]; characterId: string; close: () => void;
}) {
  const { connection } = useWP4Cloud();
  const [attached, setAttached] = useState<typeof connection>(null);
  const [promptOpen, setPromptOpen] = useState(false);
  useLayoutEffect(() => {
    if (!connection) return;
    const detach = attachArcade(connection, characterId);
    setAttached(connection);
    return detach;
  }, [connection, characterId]);
  const record = useCallback((score: number) => {
    update(state => recordArcadeScore(state, game.id, score, characterId, localDate()));
  }, [characterId, game.id, update]);
  const sharedGame = game.id === "memory" || game.id === "highlow" ? null : components[game.id];
  const Game = sharedGame;
  const ready = !!connection && attached === connection;
  return <>
    <PageActions><Action secondary onClick={close}><ArrowLeft size={15} aria-hidden="true"/>All games</Action>
      {game.id === "partycolor" && <Action secondary onClick={() => setPromptOpen(true)}>Edit drawing prompt</Action>}
    </PageActions>
    {game.id === "memory" && <MemoryGame record={record}/>}
    {game.id === "highlow" && <DiceGame record={record}/>}
    {Game && <section className="wp-arcade-game" aria-label={game.title} data-game={game.id}>
      <Suspense fallback={<p className="wp-help" role="status">Loading game…</p>}>
        {ready ? <Game onBack={close} onScoreSave={record} solo={game.id === "partycolor"}/> : <p className="wp-help" role="status">Loading game…</p>}
      </Suspense>
    </section>}
    {promptOpen && <EditorDialog title="Drawing prompt" fields={[{ key: "prompt", label: "Prompt", maxLength: 500 }]}
      record={campaign.arcade.partyColor} close={() => setPromptOpen(false)} save={({ prompt }) => update(state => ({
        ...state, arcade: { ...state.arcade, partyColor: { ...state.arcade.partyColor, prompt } },
      }))}/>}
  </>;
}

function ArcadeScores({ campaign }: Pick<PageProps, "campaign">) {
  const [game, setGame] = useState("");
  const scores = campaign.scores.filter(score => !game || score.game === game).slice().sort((a, b) => b.score - a.score);
  const names = new Map([...campaign.characters, ...campaign.archivedCharacters].map(row => [row.id, row.name]));
  const games = [...new Set([...arcadeGames.filter(entry => entry.rate > 0).map(entry => entry.title), ...campaign.scores.map(row => row.game)])];
  return <Panel title="Best scores" actions={<FilterSelect label="Game" value={game} onChange={setGame}
    options={[{ value: "", label: "All games" }, ...games.map(value => ({ value, label: value }))]}/>}>
    {scores.length ? <div className="wp-table-scroll"><table className="wp-table">
      <thead><tr><th>Profile</th><th>Game</th><th>Best score</th><th>Date</th></tr></thead><tbody>{scores.map(row => <tr key={row.id}>
        <td>{row.characterId ? names.get(row.characterId) ?? "Archived profile" : "DM"}</td>
        <td>{row.game}</td><td>{row.score.toLocaleString()}</td><td>{dateLabel(row.date)}</td></tr>)}
      </tbody>
    </table></div> : <p className="wp-help">No scores yet.</p>}
  </Panel>;
}
