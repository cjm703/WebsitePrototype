declare module "@wp4-arcade/*" {
  type Game = import("react").ComponentType<{ onBack: () => void; onScoreSave?: (score: number) => void; solo?: boolean }>;
  export const SnakeGame: Game;
  export const RunnerGame: Game;
  export const PartyColor: Game;
  export const OsuGame: Game;
  export const BossFightLauncher: Game;
  export const DoodleJumpGame: Game;
}
