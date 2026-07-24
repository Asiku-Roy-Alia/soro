import assert from "node:assert/strict";
import test from "node:test";
import { createBoard } from "../app/game-engine.ts";
import {
  BLACK,
  WHITE,
  applyMove,
  boardToCells,
  cellOf,
  generateMoves,
  opponent,
  totalFor,
  type Cells,
  type Side,
} from "../app/engine/position.ts";
import {
  LEVELS,
  WIN_SCORE,
  chooseMove,
  evaluate,
  levelById,
  type Level,
} from "../app/engine/search.ts";

function makeRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

/** Test-speed levels: same logic, budgets small enough to run many games. */
const fast = (id: number, timeMs: number, maxDepth?: number): Level => ({
  ...levelById(id),
  timeMs,
  maxDepth: maxDepth ?? levelById(id).maxDepth,
});

type GameResult = { winner: Side | null; plies: number };

function playGame(
  whiteLevel: Level,
  blackLevel: Level,
  random: () => number,
  maxPlies = 200
): GameResult {
  const cells = boardToCells(createBoard());
  let side: Side = WHITE; // White always opens
  let flags = 0b11;

  for (let ply = 0; ply < maxPlies; ply += 1) {
    const level = side === WHITE ? whiteLevel : blackLevel;
    const outcome = chooseMove(cells, side, flags, level, random);
    if (!outcome) return { winner: opponent(side), plies: ply };

    applyMove(cells, side, outcome.move, (flags & (1 << side)) !== 0);
    flags &= ~(1 << side);

    const them = opponent(side);
    if (totalFor(cells, them) === 0) return { winner: side, plies: ply + 1 };
    side = them;
  }
  return { winner: null, plies: maxPlies };
}

/** Colour-balanced match: each pairing plays both sides of every seed. */
function playMatch(strong: Level, weak: Level, games: number, seed: number) {
  const tally = { strong: 0, weak: 0, drawn: 0 };
  for (let game = 0; game < games; game += 1) {
    const random = makeRandom(seed + game * 7919);
    const strongIsWhite = game % 2 === 0;
    const result = playGame(
      strongIsWhite ? strong : weak,
      strongIsWhite ? weak : strong,
      random
    );
    if (result.winner === null) tally.drawn += 1;
    else if ((result.winner === WHITE) === strongIsWhite) tally.strong += 1;
    else tally.weak += 1;
  }
  return tally;
}

test("every level returns a legal move from the opening position", () => {
  const cells = boardToCells(createBoard());
  const buffer = new Int8Array(16);
  const legal = new Set(
    Array.from(
      { length: generateMoves(cells, WHITE, true, buffer) },
      (_, index) => buffer[index]
    )
  );

  for (const level of LEVELS) {
    const random = makeRandom(11 + level.id);
    const outcome = chooseMove(cells.slice(), WHITE, 0b11, level, random);
    assert.ok(outcome, `${level.name} returned no move`);
    assert.ok(
      legal.has(outcome.move),
      `${level.name} chose an illegal opening move (${outcome.move})`
    );
  }
});

test("a level never returns a move the rules would reject, over a long game", () => {
  const random = makeRandom(31337);
  const cells = boardToCells(createBoard());
  const buffer = new Int8Array(16);
  let side: Side = WHITE;
  let flags = 0b11;

  for (let ply = 0; ply < 120; ply += 1) {
    const count = generateMoves(cells, side, (flags & (1 << side)) !== 0, buffer);
    if (count === 0) break;
    const legal = new Set(Array.from({ length: count }, (_, i) => buffer[i]));

    const outcome = chooseMove(cells, side, flags, fast(3, 40, 3), random);
    assert.ok(outcome && legal.has(outcome.move), `illegal move at ply ${ply}`);

    applyMove(cells, side, outcome.move, (flags & (1 << side)) !== 0);
    flags &= ~(1 << side);
    side = opponent(side);
    if (totalFor(cells, side) === 0) break;
  }
});

test("evaluation understands the capture gate", () => {
  // Two positions with identical material. In the first, White's inner row
  // (C) is empty in every column, sealing all of D behind it. In the second,
  // the gates are open, so the same beads are capturable.
  const sealed = new Uint8Array(32);
  const open = new Uint8Array(32);
  for (let column = 0; column < 8; column += 1) {
    sealed[cellOf("D", column + 1)] = 4;
    sealed[cellOf("C", column + 1)] = 0;
    open[cellOf("D", column + 1)] = 2;
    open[cellOf("C", column + 1)] = 2;
    sealed[cellOf("A", column + 1)] = 2;
    open[cellOf("A", column + 1)] = 2;
    sealed[cellOf("B", column + 1)] = 2;
    open[cellOf("B", column + 1)] = 2;
  }

  assert.equal(totalFor(sealed, WHITE), totalFor(open, WHITE));
  assert.ok(
    evaluate(sealed, WHITE) > evaluate(open, WHITE),
    "sealing the inner row should be preferred to leaving it loaded"
  );
});

test("a forced capture is taken rather than declined", () => {
  // White has a single bead on C2; sowing it lands on the empty C1, whose
  // opposite gate B1 is loaded. That sweeps A1 + B1.
  const cells = new Uint8Array(32);
  cells[cellOf("C", 2)] = 1;
  cells[cellOf("D", 4)] = 1; // an alternative, non-capturing move
  cells[cellOf("B", 1)] = 6;
  cells[cellOf("A", 1)] = 6;

  const outcome = chooseMove(cells.slice(), WHITE, 0b00, levelById(3), makeRandom(5));
  assert.ok(outcome);
  assert.equal(outcome.move, cellOf("C", 2));

  const after = cells.slice();
  const result = applyMove(after, WHITE, outcome.move, false);
  assert.equal(result.captured, 12);
});

test("search reports a mate score when the opponent can be wiped out", () => {
  const cells = new Uint8Array(32);
  cells[cellOf("C", 2)] = 1;
  cells[cellOf("D", 4)] = 1; // a quiet alternative, so the search has a choice
  cells[cellOf("B", 1)] = 3; // the opponent's only beads, both in column 1
  cells[cellOf("A", 1)] = 2;

  const outcome = chooseMove(cells.slice(), WHITE, 0b00, levelById(3), makeRandom(9));
  assert.ok(outcome);
  assert.ok(
    outcome.score >= WIN_SCORE - 100,
    `expected a winning score, got ${outcome.score}`
  );
});

test("time budgets are respected", () => {
  const cells = boardToCells(createBoard());
  const budget = 250;
  const started = Date.now();
  chooseMove(cells, WHITE, 0b11, fast(4, budget), makeRandom(2));
  const elapsed = Date.now() - started;
  assert.ok(
    elapsed < budget * 4 + 500,
    `search overran its budget badly: ${elapsed}ms for a ${budget}ms limit`
  );
});

test("Strong beats Novice decisively over a colour-balanced match", () => {
  const tally = playMatch(fast(3, 60, 4), levelById(1), 20, 777);
  assert.ok(
    tally.strong >= 16,
    `Strong should dominate Novice, got ${JSON.stringify(tally)}`
  );
});

test("Strong outscores Casual over a colour-balanced match", () => {
  const tally = playMatch(fast(3, 80, 5), fast(2, 30, 3), 20, 4242);
  assert.ok(
    tally.strong > tally.weak,
    `Strong should outscore Casual, got ${JSON.stringify(tally)}`
  );
});

test("Casual outscores Novice over a colour-balanced match", () => {
  const tally = playMatch(fast(2, 40, 3), levelById(1), 20, 90210);
  assert.ok(
    tally.strong > tally.weak,
    `Casual should outscore Novice, got ${JSON.stringify(tally)}`
  );
});

test("deeper search does not change the side to move's legality contract", () => {
  const cells = boardToCells(createBoard());
  const deep = chooseMove(cells.slice(), WHITE, 0b11, fast(4, 400), makeRandom(1));
  const shallow = chooseMove(cells.slice(), WHITE, 0b11, fast(3, 60, 3), makeRandom(1));
  assert.ok(deep && shallow);
  assert.ok(deep.depth >= shallow.depth, "the deeper budget should reach further");
  assert.ok(deep.nodes > 0);
});
