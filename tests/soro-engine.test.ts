import assert from "node:assert/strict";
import test from "node:test";
import {
  createBoard,
  pitSeeds,
  planMove,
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

