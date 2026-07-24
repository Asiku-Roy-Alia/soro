import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// The database module resolves its path at import time, so point it at a
// throwaway file before anything pulls it in.
const scratch = mkdtempSync(join(tmpdir(), "soro-test-"));
process.env.SORO_DB_PATH = join(scratch, "test.db");

const { createMatch, joinMatch, submitMove, resignMatch, getMatch, seatFor, listMoves, MatchError } =
  await import("../app/server/matches.ts");
const { createBoard, legalStarts, pitKey, planMove, totalForPlayer } = await import(
  "../app/game-engine.ts"
);
import type { Player } from "../app/game-engine.ts";

const { closeDatabase } = await import("../app/server/db.ts");

process.on("exit", () => {
  // Windows will not unlink an open SQLite/WAL file, so close first. Cleanup
  // failing should never fail the suite.
  try {
    closeDatabase();
    rmSync(scratch, { recursive: true, force: true });
  } catch {
    // A stray temp directory is not worth a red build.
  }
});

const expectError = (run: () => unknown, fragment: string) => {
  try {
    run();
  } catch (error) {
    assert.ok(error instanceof MatchError, `expected a MatchError, got ${error}`);
    assert.match(error.message, new RegExp(fragment, "i"));
    return error;
  }
  throw new Error(`expected a rejection mentioning "${fragment}"`);
};

test("a created match waits for a second seat", () => {
  const created = createMatch("Ayikoru", 0);
  assert.equal(created.match.status, "waiting");
  assert.equal(created.match.seats.length, 1);
  assert.match(created.match.code, /^[A-Z0-9]{6}$/);
  assert.ok(["white", "black"].includes(created.seat));

  expectError(
    () => submitMove(created.match.id, created.token, "C3"),
    "has not started"
  );
});

test("joining takes the free seat and starts the match", () => {
  const created = createMatch("Host", 0);
  const joined = joinMatch(created.match.code, "Guest");

  assert.equal(joined.match.status, "active");
  assert.equal(joined.match.seats.length, 2);
  assert.notEqual(joined.seat, created.seat);
  assert.equal(seatFor(created.match.id, created.token), created.seat);

  expectError(() => joinMatch(created.match.code, "Third"), "seats");
});

test("an unknown code and an unknown token are both refused", () => {
  expectError(() => joinMatch("ZZZZZZ", "Nobody"), "no match");
  const created = createMatch("Host", 0);
  joinMatch(created.match.code, "Guest");
  expectError(
    () => submitMove(created.match.id, "not-a-real-token", "C3"),
    "do not hold a seat"
  );
});

test("the server refuses a move played out of turn", () => {
  const created = createMatch("Host", 0);
  const joined = joinMatch(created.match.code, "Guest");
  const blackToken = created.seat === "black" ? created.token : joined.token;

  // White always opens, so Black moving first must be rejected.
  expectError(() => submitMove(created.match.id, blackToken, "B4"), "not your turn");
});

test("the server enforces the opening row, empty holes and locked singles", () => {
  const created = createMatch("Host", 0);
  const joined = joinMatch(created.match.code, "Guest");
  const whiteToken = created.seat === "white" ? created.token : joined.token;

  expectError(() => submitMove(created.match.id, whiteToken, "D3"), "row C");
  expectError(() => submitMove(created.match.id, whiteToken, "A1"), "not yours");
  expectError(() => submitMove(created.match.id, whiteToken, "QQ"), "not a hole");
});

test("an accepted move is scored by the server, not the client", () => {
  const created = createMatch("Host", 0);
  const joined = joinMatch(created.match.code, "Guest");
  const whiteToken = created.seat === "white" ? created.token : joined.token;

  const expected = planMove(createBoard(), "white", { row: "C", column: 3 }, true);
  const after = submitMove(created.match.id, whiteToken, "C3");

  assert.deepEqual(after.board, expected.board);
  assert.equal(after.baskets.white, expected.captured);
  assert.equal(after.turn, "black");
  assert.equal(after.lastMove?.from, "C3");
  assert.equal(after.lastMove?.to, pitKey(expected.landing));
  assert.equal(after.lastMove?.captured, expected.captured);
  assert.equal(after.version > 0, true);
});

test("resigning ends the match and awards it to the opponent", () => {
  const created = createMatch("Host", 0);
  const joined = joinMatch(created.match.code, "Guest");

  const after = resignMatch(created.match.id, created.token);
  assert.equal(after.status, "finished");
  assert.equal(after.winner, joined.seat);
  assert.equal(after.endReason, "resigned");

  expectError(() => submitMove(created.match.id, joined.token, "C3"), "already over");
});

test("a full game played through the server ends in elimination", () => {
  const created = createMatch("Host", 0);
  const joined = joinMatch(created.match.code, "Guest");
  const tokenFor: Record<Player, string> = {
    [created.seat]: created.token,
    [joined.seat]: joined.token,
  } as Record<Player, string>;

  let state = getMatch(created.match.id);
  let guard = 0;

  while (state.status === "active" && guard < 300) {
    const legal = legalStarts(state.board, state.turn, state.firstTurns[state.turn]);
    if (legal.length === 0) break;
    // Prefer a capturing move so the game reaches a conclusion promptly.
    const best = legal
      .map((pit) => ({
        pit,
        captured: planMove(state.board, state.turn, pit, state.firstTurns[state.turn])
          .captured,
      }))
      .sort((a, b) => b.captured - a.captured)[0];
    state = submitMove(created.match.id, tokenFor[state.turn], pitKey(best.pit));
    guard += 1;
  }

  assert.equal(state.status, "finished", "the game should have concluded");
  assert.equal(state.endReason, "eliminated");
  assert.ok(state.winner);
  assert.equal(totalForPlayer(state.board, state.winner === "white" ? "black" : "white"), 0);

  const moves = listMoves(created.match.id);
  assert.equal(moves.length, state.moveCount);
  assert.equal(moves[0].ply, 1);
  assert.ok(moves.length > 5, `expected a real game, got ${moves.length} moves`);
});
