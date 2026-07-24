import assert from "node:assert/strict";
import test from "node:test";
import {
  cloneBoard,
  createBoard,
  legalStarts,
  pitKey,
  pitSeeds,
  planMove,
  totalForPlayer,
  type PitRef,
} from "../app/game-engine.ts";

const pit = (row: PitRef["row"], column: number): PitRef => ({ row, column });

test("handwritten run 1: Player B opens from C3 and captures A3 + B3", () => {
  const result = planMove(createBoard(), "white", pit("C", 3), true);

  assert.equal(`${result.landing.row}${result.landing.column}`, "C3");
  assert.equal(result.openingSplit, true);
  assert.equal(result.captured, 4);
  assert.equal(pitSeeds(result.board, pit("A", 3)), 0);
  assert.equal(pitSeeds(result.board, pit("B", 3)), 0);
  assert.deepEqual(result.board.D, [3, 0, 3, 3, 0, 3, 3, 0]);
  assert.deepEqual(result.board.C, [3, 0, 1, 4, 3, 0, 3, 3]);
});

test("handwritten run 2: Player A opens from B4 and stops in A3", () => {
  const first = planMove(createBoard(), "white", pit("C", 3), true);
  const result = planMove(first.board, "black", pit("B", 4), true);

  assert.equal(`${result.landing.row}${result.landing.column}`, "A3");
  assert.equal(result.captured, 0);
  assert.equal(pitSeeds(result.board, pit("B", 3)), 1);
  assert.equal(pitSeeds(result.board, pit("A", 3)), 1);
});

test("handwritten run 3: Player B starts C5 and captures A2 + B2", () => {
  const first = planMove(createBoard(), "white", pit("C", 3), true);
  const second = planMove(first.board, "black", pit("B", 4), true);
  const result = planMove(second.board, "white", pit("C", 5), false);

  assert.equal(`${result.landing.row}${result.landing.column}`, "C2");
  assert.equal(result.captured, 4);
  assert.equal(pitSeeds(result.board, pit("A", 2)), 0);
  assert.equal(pitSeeds(result.board, pit("B", 2)), 0);
});

test("capture is blocked when the opponent's inner hole is empty", () => {
  const first = planMove(createBoard(), "white", pit("C", 3), true);
  const second = planMove(first.board, "black", pit("B", 4), true);
  const board = cloneBoard(second.board);
  board.A[1] = 5;
  board.B[1] = 0;

  const result = planMove(board, "white", pit("C", 5), false);

  assert.equal(`${result.landing.row}${result.landing.column}`, "C2");
  assert.equal(result.captureBlocked, true);
  assert.equal(pitKey(result.captureGate!), "B2");
  assert.equal(result.captured, 0);
  assert.equal(pitSeeds(result.board, pit("A", 2)), 5);
  assert.equal(pitSeeds(result.board, pit("B", 2)), 0);
});

test("after the opening, a player may start from either owned row", () => {
  const board = createBoard();
  board.C.fill(0);
  board.D.fill(0);
  board.D[2] = 3;

  assert.deepEqual(
    legalStarts(board, "white", false).map(pitKey),
    ["D3"]
  );
  assert.doesNotThrow(() => planMove(board, "white", pit("D", 3), false));
});

test("first move remains restricted to the inner row", () => {
  const starts = legalStarts(createBoard(), "white", true);

  assert.equal(starts.length, 8);
  assert.ok(starts.every(({ row }) => row === "C"));
  assert.throws(
    () => planMove(createBoard(), "white", pit("D", 3), true),
    /first SORO run/
  );
});

test("one-bead holes unlock only when no multi-bead owned hole remains", () => {
  const board = createBoard();
  board.C.fill(0);
  board.D.fill(0);
  board.C[0] = 1;
  board.D[0] = 2;

  assert.deepEqual(
    legalStarts(board, "white", false).map(pitKey),
    ["D1"]
  );
  assert.throws(
    () => planMove(board, "white", pit("C", 1), false),
    /one-bead hole/
  );

  board.D[0] = 1;
  assert.deepEqual(
    legalStarts(board, "white", false).map(pitKey),
    ["C1", "D1"]
  );
});

test("a player is eliminated only when both owned rows have no beads", () => {
  const board = createBoard();
  board.C.fill(0);
  board.D.fill(0);

  assert.equal(totalForPlayer(board, "white"), 0);
  board.D[7] = 1;
  assert.equal(totalForPlayer(board, "white"), 1);
});
