import { EventEmitter } from "node:events";
import { randomUUID } from "node:crypto";
import { database } from "./db.ts";
import {
  createBoard,
  innerRow,
  legalStarts,
  pitKey,
  planMove,
  totalForPlayer,
  type Board,
  type PitRef,
  type Player,
  type RowName,
} from "../game-engine.ts";

/**
 * The server owns the board.
 *
 * Clients send only the hole they lifted; every rule check, the resulting
 * board, and the capture count are computed here with the same engine the
 * interface uses. A client cannot invent a move, play out of turn, or claim a
 * capture it did not earn — which matters, because a staked match pays out on
 * the result stored in this table.
 */

export type MatchStatus = "waiting" | "active" | "finished";
export type EndReason = "eliminated" | "resigned" | null;

export type PublicSeat = {
  seat: Player;
  name: string;
  paid: boolean;
  connected: boolean;
};

export type PublicMove = {
  ply: number;
  seat: Player;
  from: string;
  to: string;
  sown: number;
  captured: number;
};

export type PublicMatch = {
  id: string;
  code: string;
  stake: number;
  status: MatchStatus;
  board: Board;
  turn: Player;
  firstTurns: Record<Player, boolean>;
  baskets: Record<Player, number>;
  winner: Player | null;
  endReason: EndReason;
  version: number;
  seats: PublicSeat[];
  lastMove: PublicMove | null;
  moveCount: number;
};

type MatchRow = {
  id: string;
  code: string;
  stake: number;
  status: string;
  board: string;
  turn: string;
  first_turns: string;
  baskets: string;
  winner: string | null;
  end_reason: string | null;
  version: number;
  created_at: number;
  updated_at: number;
};

type SeatRow = {
  match_id: string;
  seat: string;
  token: string;
  name: string;
  paid: number;
  last_seen: number;
};

export class MatchError extends Error {
  readonly status: number;

  // Written out rather than using a parameter property: Node's type-stripping
  // runs this file directly for the tests and does not support that shorthand.
  constructor(message: string, status: number) {
    super(message);
    this.name = "MatchError";
    this.status = status;
  }
}

/** In-process fan-out so SSE subscribers wake the moment a match changes. */
type Globals = typeof globalThis & { __soroBus?: EventEmitter };

function bus(): EventEmitter {
  const globals = globalThis as Globals;
  if (!globals.__soroBus) {
    const emitter = new EventEmitter();
    emitter.setMaxListeners(0);
    globals.__soroBus = emitter;
  }
  return globals.__soroBus;
}

/** How long a seat may go without polling before it reads as disconnected. */
const PRESENCE_WINDOW_MS = 15_000;

const CODE_ALPHABET = "ACDEFGHJKLMNPQRTUVWXY3456789"; // no look-alikes

function makeCode(): string {
  let code = "";
  for (let index = 0; index < 6; index += 1) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

const isPlayer = (value: string): value is Player =>
  value === "white" || value === "black";

const other = (player: Player): Player =>
  player === "white" ? "black" : "white";

function readMatch(id: string): MatchRow {
  const row = database()
    .prepare("SELECT * FROM matches WHERE id = ?")
    .get(id) as MatchRow | undefined;
  if (!row) throw new MatchError("That match does not exist.", 404);
  return row;
}

function readSeats(matchId: string): SeatRow[] {
  return database()
    .prepare("SELECT * FROM seats WHERE match_id = ?")
    .all(matchId) as unknown as SeatRow[];
}

function toPublic(row: MatchRow): PublicMatch {
  const now = Date.now();
  const seats = readSeats(row.id);
  const lastMove = database()
    .prepare(
      "SELECT ply, seat, from_pit, to_pit, sown, captured FROM moves WHERE match_id = ? ORDER BY ply DESC LIMIT 1"
    )
    .get(row.id) as
    | {
        ply: number;
        seat: string;
        from_pit: string;
        to_pit: string;
        sown: number;
        captured: number;
      }
    | undefined;

  const moveCount = (
    database()
      .prepare("SELECT COUNT(*) AS n FROM moves WHERE match_id = ?")
      .get(row.id) as { n: number }
  ).n;

  return {
    id: row.id,
    code: row.code,
    stake: row.stake,
    status: row.status as MatchStatus,
    board: JSON.parse(row.board) as Board,
    turn: row.turn as Player,
    firstTurns: JSON.parse(row.first_turns) as Record<Player, boolean>,
    baskets: JSON.parse(row.baskets) as Record<Player, number>,
    winner: row.winner && isPlayer(row.winner) ? row.winner : null,
    endReason: (row.end_reason as EndReason) ?? null,
    version: row.version,
    seats: seats
      .map((seat) => ({
        seat: seat.seat as Player,
        name: seat.name,
        paid: seat.paid === 1,
        connected: now - seat.last_seen < PRESENCE_WINDOW_MS,
      }))
      .sort((a, b) => (a.seat === "white" ? -1 : b.seat === "white" ? 1 : 0)),
    lastMove: lastMove
      ? {
          ply: lastMove.ply,
          seat: lastMove.seat as Player,
          from: lastMove.from_pit,
          to: lastMove.to_pit,
          sown: lastMove.sown,
          captured: lastMove.captured,
        }
      : null,
    moveCount,
  };
}

function authorise(matchId: string, token: string): Player {
  const seat = database()
    .prepare("SELECT * FROM seats WHERE match_id = ? AND token = ?")
    .get(matchId, token) as SeatRow | undefined;
  if (!seat) throw new MatchError("You do not hold a seat in this match.", 403);
  return seat.seat as Player;
}

function publish(matchId: string) {
  bus().emit(matchId, toPublic(readMatch(matchId)));
}

export function subscribe(
  matchId: string,
  listener: (match: PublicMatch) => void
): () => void {
  bus().on(matchId, listener);
  return () => {
    bus().off(matchId, listener);
  };
}

export function createMatch(name: string, stake: number) {
  const db = database();
  const id = randomUUID();
  const now = Date.now();

  let code = makeCode();
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const clash = db.prepare("SELECT 1 FROM matches WHERE code = ?").get(code);
    if (!clash) break;
    code = makeCode();
  }

  // Seat the creator at random: White opens, which is worth something.
  const seat: Player = Math.random() < 0.5 ? "white" : "black";
  const token = randomUUID();

  db.prepare(
    `INSERT INTO matches (id, code, stake, status, board, turn, first_turns, baskets, version, created_at, updated_at)
     VALUES (?, ?, ?, 'waiting', ?, 'white', ?, ?, 0, ?, ?)`
  ).run(
    id,
    code,
    stake,
    JSON.stringify(createBoard()),
    JSON.stringify({ black: true, white: true }),
    JSON.stringify({ black: 0, white: 0 }),
    now,
    now
  );

  db.prepare(
    "INSERT INTO seats (match_id, seat, token, name, paid, last_seen) VALUES (?, ?, ?, ?, 0, ?)"
  ).run(id, seat, token, name.slice(0, 24) || "Player", now);

  return { match: toPublic(readMatch(id)), token, seat };
}

export function joinMatch(code: string, name: string) {
  const db = database();
  const row = db
    .prepare("SELECT * FROM matches WHERE code = ?")
    .get(code.toUpperCase().trim()) as MatchRow | undefined;
  if (!row) throw new MatchError("No match with that code.", 404);

  const seats = readSeats(row.id);
  if (seats.length >= 2) {
    throw new MatchError("Both seats in that match are taken.", 409);
  }

  const seat: Player = seats[0]?.seat === "white" ? "black" : "white";
  const token = randomUUID();
  const now = Date.now();

  db.prepare(
    "INSERT INTO seats (match_id, seat, token, name, paid, last_seen) VALUES (?, ?, ?, ?, 0, ?)"
  ).run(row.id, seat, token, name.slice(0, 24) || "Player", now);

  db.prepare(
    "UPDATE matches SET status = 'active', updated_at = ?, version = version + 1 WHERE id = ?"
  ).run(now, row.id);

  publish(row.id);
  return { match: toPublic(readMatch(row.id)), token, seat };
}

export function getMatch(id: string): PublicMatch {
  return toPublic(readMatch(id));
}

export function touchSeat(matchId: string, token: string) {
  database()
    .prepare("UPDATE seats SET last_seen = ? WHERE match_id = ? AND token = ?")
    .run(Date.now(), matchId, token);
}

export function seatFor(matchId: string, token: string): Player {
  return authorise(matchId, token);
}

/**
 * Play `from` for the seat holding `token`. Every rule is checked here; the
 * client's opinion of the board is never trusted.
 */
export function submitMove(matchId: string, token: string, from: string) {
  const db = database();
  const row = readMatch(matchId);
  const seat = authorise(matchId, token);

  if (row.status === "finished") {
    throw new MatchError("That match is already over.", 409);
  }
  if (row.status !== "active" || readSeats(matchId).length < 2) {
    throw new MatchError("The match has not started yet.", 409);
  }
  if (row.turn !== seat) {
    throw new MatchError("It is not your turn.", 409);
  }

  const pit = parsePit(from);
  const board = JSON.parse(row.board) as Board;
  const firstTurns = JSON.parse(row.first_turns) as Record<Player, boolean>;
  const baskets = JSON.parse(row.baskets) as Record<Player, number>;

  const legal = legalStarts(board, seat, firstTurns[seat]);
  if (!legal.some((candidate) => pitKey(candidate) === from)) {
    throw new MatchError(describeIllegal(board, seat, pit, firstTurns[seat]), 422);
  }

  const plan = planMove(board, seat, pit, firstTurns[seat]);
  const opponentSeat = other(seat);
  const eliminated = totalForPlayer(plan.board, opponentSeat) === 0;
  const now = Date.now();

  const nextBaskets = { ...baskets, [seat]: baskets[seat] + plan.captured };
  const nextFirstTurns = { ...firstTurns, [seat]: false };

  db.prepare(
    `UPDATE matches
        SET board = ?, turn = ?, first_turns = ?, baskets = ?,
            status = ?, winner = ?, end_reason = ?,
            version = version + 1, updated_at = ?
      WHERE id = ?`
  ).run(
    JSON.stringify(plan.board),
    eliminated ? row.turn : opponentSeat,
    JSON.stringify(nextFirstTurns),
    JSON.stringify(nextBaskets),
    eliminated ? "finished" : "active",
    eliminated ? seat : null,
    eliminated ? "eliminated" : null,
    now,
    matchId
  );

  const ply =
    (
      db
        .prepare("SELECT COUNT(*) AS n FROM moves WHERE match_id = ?")
        .get(matchId) as { n: number }
    ).n + 1;

  db.prepare(
    `INSERT INTO moves (match_id, ply, seat, from_pit, to_pit, sown, captured, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    matchId,
    ply,
    seat,
    from,
    pitKey(plan.landing),
    plan.sownCount,
    plan.captured,
    now
  );

  publish(matchId);
  return toPublic(readMatch(matchId));
}

export function resignMatch(matchId: string, token: string) {
  const db = database();
  const row = readMatch(matchId);
  const seat = authorise(matchId, token);
  if (row.status === "finished") return toPublic(row);

  db.prepare(
    `UPDATE matches SET status = 'finished', winner = ?, end_reason = 'resigned',
            version = version + 1, updated_at = ? WHERE id = ?`
  ).run(other(seat), Date.now(), matchId);

  publish(matchId);
  return toPublic(readMatch(matchId));
}

export function markSeatPaid(matchId: string, token: string) {
  database()
    .prepare("UPDATE seats SET paid = 1 WHERE match_id = ? AND token = ?")
    .run(matchId, token);
  database()
    .prepare("UPDATE matches SET version = version + 1, updated_at = ? WHERE id = ?")
    .run(Date.now(), matchId);
  publish(matchId);
  return toPublic(readMatch(matchId));
}

/** Used only after a server-to-server payment reconciliation succeeds. */
export function markSeatPaidBySeat(matchId: string, seat: Player) {
  const result = database()
    .prepare("UPDATE seats SET paid = 1 WHERE match_id = ? AND seat = ?")
    .run(matchId, seat);
  if (result.changes !== 1) {
    throw new MatchError("The funded seat no longer exists.", 404);
  }
  database()
    .prepare("UPDATE matches SET version = version + 1, updated_at = ? WHERE id = ?")
    .run(Date.now(), matchId);
  publish(matchId);
  return toPublic(readMatch(matchId));
}

export function listMoves(matchId: string): PublicMove[] {
  return (
    database()
      .prepare(
        "SELECT ply, seat, from_pit, to_pit, sown, captured FROM moves WHERE match_id = ? ORDER BY ply ASC"
      )
      .all(matchId) as unknown as {
      ply: number;
      seat: string;
      from_pit: string;
      to_pit: string;
      sown: number;
      captured: number;
    }[]
  ).map((row) => ({
    ply: row.ply,
    seat: row.seat as Player,
    from: row.from_pit,
    to: row.to_pit,
    sown: row.sown,
    captured: row.captured,
  }));
}

function parsePit(value: string): PitRef {
  const match = /^([ABCD])([1-8])$/.exec(value.toUpperCase().trim());
  if (!match) throw new MatchError(`${value} is not a hole on the board.`, 422);
  return { row: match[1] as RowName, column: Number(match[2]) };
}

/** Turn an illegal choice into the specific rule it broke. */
function describeIllegal(
  board: Board,
  seat: Player,
  pit: PitRef,
  isFirstTurn: boolean
): string {
  const owned = seat === "black" ? ["A", "B"] : ["C", "D"];
  if (!owned.includes(pit.row)) return "That hole is not yours to play.";
  if (board[pit.row][pit.column - 1] === 0) return "That hole is empty.";
  if (isFirstTurn && pit.row !== innerRow(seat)) {
    return `Your first run must start in row ${innerRow(seat)}.`;
  }
  if (board[pit.row][pit.column - 1] === 1) {
    return "A one-bead hole is locked while you still hold a hole with two or more.";
  }
  return "That move is not legal.";
}
