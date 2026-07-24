import assert from "node:assert/strict";
import test from "node:test";
import {
  createBoard,
  legalStarts,
  pitKey,
  planMove,
  totalForPlayer,
  type Board,
  type Player,
} from "../app/game-engine.ts";
import {
  BLACK,
  SIDE_OF,
  WHITE,
  applyMove,
  boardToCells,
  cellOf,
  cellsToBoard,
  generateMoves,
  pitRefOfCell,
  totalFor,
  type Side,
} from "../app/engine/position.ts";

/** Deterministic PRNG so a failure can be reproduced from the seed alone. */
function makeRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

const boardsEqual = (a: Board, b: Board) =>
  (["A", "B", "C", "D"] as const).every((row) =>
    a[row].every((seeds, index) => seeds === b[row][index])
  );

test("cell indexing round-trips through the rules board", () => {
  const board = createBoard();
  board.A[2] = 7;
  board.D[7] = 3;
  const cells = boardToCells(board);
  assert.equal(cells[cellOf("A", 3)], 7);
  assert.equal(cells[cellOf("D", 8)], 3);
  assert.ok(boardsEqual(cellsToBoard(cells), board));
});

test("move generation matches legalStarts in every reachable position", () => {
  const random = makeRandom(20260725);
  const buffer = new Int8Array(16);
  let checked = 0;

  for (let game = 0; game < 60; game += 1) {
    let board = createBoard();
    let player: Player = "white";
    const firstTurns: Record<Player, boolean> = { black: true, white: true };

    for (let ply = 0; ply < 40; ply += 1) {
      const expected = legalStarts(board, player, firstTurns[player])
        .map(pitKey)
        .sort();

      const side = SIDE_OF[player];
      const count = generateMoves(
        boardToCells(board),
        side,
        firstTurns[player],
        buffer
      );
      const actual = Array.from({ length: count }, (_, index) =>
        pitKey(pitRefOfCell(buffer[index]))
      ).sort();

      assert.deepEqual(actual, expected, `game ${game} ply ${ply} (${player})`);
      checked += 1;

      if (expected.length === 0) break;

      const choice = legalStarts(board, player, firstTurns[player])[
        Math.floor(random() * expected.length)
      ];
      board = planMove(board, player, choice, firstTurns[player]).board;
      firstTurns[player] = false;
      player = player === "white" ? "black" : "white";
      if (totalForPlayer(board, player) === 0) break;
    }
  }

  assert.ok(checked > 500, `expected a broad sweep, only checked ${checked}`);
});

test("applying a move matches planMove's board and capture count", () => {
  const random = makeRandom(987654321);
  const buffer = new Int8Array(16);
  let moves = 0;
  let captures = 0;

  for (let game = 0; game < 120; game += 1) {
    let board = createBoard();
    let player: Player = "white";
    const firstTurns: Record<Player, boolean> = { black: true, white: true };

    for (let ply = 0; ply < 60; ply += 1) {
      const legal = legalStarts(board, player, firstTurns[player]);
      if (legal.length === 0) break;

      const start = legal[Math.floor(random() * legal.length)];
      const plan = planMove(board, player, start, firstTurns[player]);

      const side: Side = SIDE_OF[player];
      const cells = boardToCells(board);
      const count = generateMoves(cells, side, firstTurns[player], buffer);
      const startCell = cellOf(start.row, start.column);
      assert.ok(
        Array.from({ length: count }, (_, i) => buffer[i]).includes(startCell),
        "the fast generator dropped a move the rules allow"
      );

      const result = applyMove(cells, side, startCell, firstTurns[player]);

      assert.ok(
        boardsEqual(cellsToBoard(cells), plan.board),
        `board diverged at game ${game} ply ${ply}: ${pitKey(start)} as ${player}`
      );
      assert.equal(
        result.captured,
        plan.captured,
        `capture count diverged at game ${game} ply ${ply}`
      );
      assert.equal(
        pitKey(pitRefOfCell(result.landing)),
        pitKey(plan.landing),
        `landing hole diverged at game ${game} ply ${ply}`
      );

      moves += 1;
      if (plan.captured > 0) captures += 1;

      board = plan.board;
      firstTurns[player] = false;
      player = player === "white" ? "black" : "white";
      if (totalForPlayer(board, player) === 0) break;
    }
  }

  assert.ok(moves > 2000, `expected a deep sweep, only played ${moves} moves`);
  assert.ok(captures > 100, `expected captures to be exercised, saw ${captures}`);
});

test("material totals agree with the rules module", () => {
  const random = makeRandom(4242);
  let board = createBoard();
  let player: Player = "white";
  const firstTurns: Record<Player, boolean> = { black: true, white: true };

  for (let ply = 0; ply < 40; ply += 1) {
    const legal = legalStarts(board, player, firstTurns[player]);
    if (legal.length === 0) break;
    board = planMove(
      board,
      player,
      legal[Math.floor(random() * legal.length)],
      firstTurns[player]
    ).board;
    firstTurns[player] = false;
    player = player === "white" ? "black" : "white";

    const cells = boardToCells(board);
    assert.equal(totalFor(cells, BLACK), totalForPlayer(board, "black"));
    assert.equal(totalFor(cells, WHITE), totalForPlayer(board, "white"));
  }
});

test("the capture gate is honoured by the fast path", () => {
  // White stops on an empty C-row hole whose opposite B hole is empty:
  // the column is protected and nothing is taken.
  const board = createBoard();
  for (const row of ["A", "B", "C", "D"] as const) board[row].fill(0);
  board.C[1] = 1; // C2 -> one bead sows into C1
  board.A[0] = 5; // A1 holds beads
  board.B[0] = 0; // the gate is empty, so A1 is protected

  const cells = boardToCells(board);
  const result = applyMove(cells, WHITE, cellOf("C", 2), false);

  assert.equal(result.captured, 0);
  assert.equal(cells[cellOf("A", 1)], 5);

  const plan = planMove(board, "white", { row: "C", column: 2 }, false);
  assert.equal(plan.captured, 0);
  assert.equal(plan.captureBlocked, true);
});
