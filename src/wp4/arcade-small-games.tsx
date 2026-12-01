import { useEffect, useRef, useState } from "react";
import { Dices, Gem } from "lucide-react";
import { Action, Notice, Panel } from "./ui";

function shuffledTiles() {
  const runes = ["⚔", "♜", "♞", "♛", "✦", "☽", "⚑", "✧"];
  const order = crypto.getRandomValues(new Uint32Array(runes.length * 2));
  return [...runes, ...runes].map((rune, index) => ({ rune, order: order[index] }))
    .sort((a, b) => a.order - b.order).map(tile => tile.rune);
}

const memoryScore = (moves: number) => Math.max(1, 1000 - moves * 10);

export function MemoryGame({ record }: { record: (score: number) => void }) {
  const [tiles, setTiles] = useState(shuffledTiles);
  const [shown, setShown] = useState<number[]>([]);
  const [matched, setMatched] = useState<number[]>([]);
  const [moves, setMoves] = useState(0);
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(timer.current), []);

  const reset = () => {
    clearTimeout(timer.current);
    setTiles(shuffledTiles());
    setShown([]);
    setMatched([]);
    setMoves(0);
    setBusy(false);
  };
  const reveal = (index: number) => {
    if (busy || shown.includes(index) || matched.includes(index)) return;
    if (!shown.length) { setShown([index]); return; }
    const pair = [shown[0], index];
    setMoves(moves + 1);
    if (tiles[pair[0]] === tiles[pair[1]]) {
      const next = [...matched, ...pair];
      setMatched(next);
      setShown([]);
      if (next.length === tiles.length) record(memoryScore(moves + 1));
      return;
    }
    setShown(pair);
    setBusy(true);
    timer.current = setTimeout(() => { setShown([]); setBusy(false); }, 850);
  };

  return <Panel className="wp-game-board" title="Rune memory" actions={
    <span className="wp-game-plate" aria-hidden="true"><Gem size={22}/></span>
  }>
    <p className="wp-help">Find the eight matching pairs. Fewer turns give a higher score.</p>
    <div className="wp-game-stats"><span>{moves} {moves === 1 ? "turn" : "turns"}</span><span>{matched.length / 2} / 8 pairs</span></div>
    <div className="wp-memory-grid">{tiles.map((tile, index) => {
      const found = matched.includes(index);
      const revealed = shown.includes(index);
      const label = found ? `Matched ${tile}` : revealed ? `Revealed ${tile}` : `Reveal tile ${index + 1}`;
      return <button key={index} className={found ? "matched" : ""} aria-label={label}
        disabled={found || busy} onClick={() => reveal(index)}>{found || revealed ? tile : "?"}</button>;
    })}</div>
    {matched.length === tiles.length && <Notice>Complete. Score {memoryScore(moves)}.</Notice>}
    <Action secondary onClick={reset}>New game</Action>
  </Panel>;
}

const diceRollDuration = 2600;

export function DiceGame({ record }: { record: (score: number) => void }) {
  const [roll, setRoll] = useState<number | null>(null);
  const [preview, setPreview] = useState<number | null>(null);
  const [streak, setStreak] = useState(0);
  const [result, setResult] = useState("Choose low (1–10) or high (11–20), then roll.");
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const rolling = preview !== null;
  const face = preview ?? roll ?? "?";
  useEffect(() => () => clearTimeout(timer.current), []);

  const guess = (high: boolean) => {
    if (timer.current !== undefined) return;
    const value = Math.floor(crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32 * 20) + 1;
    const finish = () => {
      timer.current = undefined;
      setPreview(null);
      setRoll(value);
      if ((value > 10) === high) {
        const next = streak + 1;
        setStreak(next);
        setResult(`Correct. Current streak ${next}.`);
        record(next);
      } else {
        setResult(`Incorrect. Final streak ${streak}. Try again.`);
        setStreak(0);
      }
    };
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      finish();
      return;
    }
    const start = performance.now();
    const spin = () => {
      const elapsed = performance.now() - start;
      if (elapsed >= diceRollDuration) { finish(); return; }
      setPreview(previous => ((previous ?? roll ?? 0) % 20) + 1);
      const interval = 55 + 185 * (elapsed / diceRollDuration) ** 2;
      timer.current = setTimeout(spin, Math.min(interval, diceRollDuration - elapsed));
    };
    spin();
  };
  return <Panel className="wp-game-board" title="High or low" actions={
    <span className="wp-game-plate" aria-hidden="true"><Dices size={22}/></span>
  }>
    <p className="wp-help">Guess which half of a d20 the next roll will land in.</p>
    <div className="wp-dice-result">
      <Dices size={35} aria-hidden="true"/>
      <strong className="wp-high-low-reel" data-state={rolling ? "spinning" : roll === null ? "ready" : "landed"} aria-hidden="true">
        <span key={face}>{face}</span>
      </strong>
      <span role="status">
        {!rolling && roll !== null && <span className="wp-sr-only">Rolled {roll}. </span>}
        {rolling ? "Rolling…" : result}
      </span>
    </div>
    <div className="wp-inline-actions">
      <Action secondary disabled={rolling} onClick={() => guess(false)}>Low · 1–10</Action>
      <Action disabled={rolling} onClick={() => guess(true)}>High · 11–20</Action>
    </div>
  </Panel>;
}
