import { legalStarts, pitKey, planMove } from "../app/game-engine.ts";

// The reached witness from §5: White's track (1,0,1,0,1,3,1,2,1,0,1,0,1,0,1,0)
// in sowing order C8..C1,D1..D8 becomes this board.
const board = {
  A: [1, 1, 1, 1, 1, 1, 1, 1],
  B: [1, 1, 1, 1, 1, 1, 1, 1],
  C: [2, 1, 3, 1, 0, 1, 0, 1],
  D: [1, 0, 1, 0, 1, 0, 1, 0],
};

const legal = legalStarts(board, "white", false).map(pitKey);
console.log("White to move. Legal moves:", legal.join(", "));
console.log("C3 holds", board.C[2], "beads — the maximum, so lifting it is legal.\n");

for (const key of legal) {
  const pit = { row: key[0], column: Number(key[1]) };
  try {
    const plan = planMove(board, "white", pit, false);
    console.log(`  ${key}: halts after ${plan.steps.length} steps, lands ${pitKey(plan.landing)}`);
  } catch (error) {
    console.log(`  ${key}: THROWS -> "${error.message}"`);
  }
}
