/**
 * A search-speed mirror of the rules in `app/game-engine.ts`.
 *
 * The rules module is written for the interface: it records every pickup, drop
 * and capture so the board can replay a run bead by bead. A search visits tens
 * of thousands of positions per move and cannot afford that bookkeeping, so
 * this module applies the same rules over a flat 32-cell array with no step
 * recording and no object allocation per move.
 *
 * Because it is a second implementation of the same rules, it is pinned to the
 * first by `tests/soro-position.test.ts`, which cross-checks both against each
 * other over thousands of randomly reached positions. Any divergence is a bug
 * here, never a licence for the AI to play differently from the board.
 */

import {
  ROWS,
  createBoard,
  type Board,
  type PitRef,
  type Player,
  type RowName,
} from "../game-engine.ts";

/** Cell index = row * 8 + (column - 1), with rows ordered A, B, C, D. */
export type Cells = Uint8Array;

export const BLACK = 0;
export const WHITE = 1;
export type Side = typeof BLACK | typeof WHITE;

export const SIDE_OF: Record<Player, Side> = { black: BLACK, white: WHITE };
export const PLAYER_OF: Record<Side, Player> = { [BLACK]: "black", [WHITE]: "white" };

const ROW_INDEX: Record<RowName, number> = { A: 0, B: 1, C: 2, D: 3 };

export const cellOf = (row: RowName, column: number) =>
  ROW_INDEX[row] * 8 + (column - 1);

export const rowOfCell = (cell: number) => (cell / 8) | 0;
export const columnOfCell = (cell: number) => (cell % 8) + 1;

export const pitRefOfCell = (cell: number): PitRef => ({
  row: ROWS[rowOfCell(cell)],
  column: columnOfCell(cell),
});

/** Each side sows along its own left, exactly as TRACKS does in the rules. */
const TRACK_BLACK = [8, 9, 10, 11, 12, 13, 14, 15, 7, 6, 5, 4, 3, 2, 1, 0];
const TRACK_WHITE = [23, 22, 21, 20, 19, 18, 17, 16, 24, 25, 26, 27, 28, 29, 30, 31];

export const TRACKS: readonly number[][] = [TRACK_BLACK, TRACK_WHITE];

/** TRACK_POSITION[side][cell] = where that cell sits on the side's route. */
const TRACK_POSITION: Int8Array[] = [new Int8Array(32).fill(-1), new Int8Array(32).fill(-1)];
for (const side of [BLACK, WHITE] as Side[]) {
  TRACKS[side].forEach((cell, position) => {
    TRACK_POSITION[side][cell] = position;
  });
}

/** Precomputed successor and predecessor along each side's route. */
const NEXT_CELL: Int8Array[] = [new Int8Array(32).fill(-1), new Int8Array(32).fill(-1)];
const PREV_CELL: Int8Array[] = [new Int8Array(32).fill(-1), new Int8Array(32).fill(-1)];
for (const side of [BLACK, WHITE] as Side[]) {
  const track = TRACKS[side];
  track.forEach((cell, position) => {
    NEXT_CELL[side][cell] = track[(position + 1) % 16];
    PREV_CELL[side][cell] = track[(position + 15) % 16];
  });
}

/** Inner row: the row a run must stop in for a capture to be possible. */
const INNER_ROW: Record<Side, number> = { [BLACK]: 1, [WHITE]: 2 };

export const ownsCell = (side: Side, cell: number) =>
  side === BLACK ? cell < 16 : cell >= 16;

export function boardToCells(board: Board): Cells {
  const cells = new Uint8Array(32);
  for (const row of ROWS) {
    for (let column = 1; column <= 8; column += 1) {
      cells[cellOf(row, column)] = board[row][column - 1];
    }
  }
  return cells;
}

export function cellsToBoard(cells: Cells): Board {
  const board = createBoard();
  for (const row of ROWS) {
    for (let column = 1; column <= 8; column += 1) {
      board[row][column - 1] = cells[cellOf(row, column)];
    }
  }
  return board;
}

export function totalFor(cells: Cells, side: Side): number {
  let total = 0;
  const start = side === BLACK ? 0 : 16;
  for (let cell = start; cell < start + 16; cell += 1) total += cells[cell];
  return total;
}

/**
 * Legal starting holes, written into `out` to avoid allocating per node.
 * Returns how many were written.
 *
 * Mirrors legalStarts(): on a side's first run only the inner row is eligible,
 * and a one-bead hole cannot be chosen while any eligible hole holds two or
 * more.
 */
export function generateMoves(
  cells: Cells,
  side: Side,
  isFirstTurn: boolean,
  out: Int8Array
): number {
  let count = 0;
  let hasMultiBead = false;

  if (isFirstTurn) {
    const base = INNER_ROW[side] * 8;
    for (let cell = base; cell < base + 8; cell += 1) {
      const seeds = cells[cell];
      if (seeds === 0) continue;
      if (seeds > 1) hasMultiBead = true;
      out[count] = cell;
      count += 1;
    }
  } else {
    const base = side === BLACK ? 0 : 16;
    for (let cell = base; cell < base + 16; cell += 1) {
      const seeds = cells[cell];
      if (seeds === 0) continue;
      if (seeds > 1) hasMultiBead = true;
      out[count] = cell;
      count += 1;
    }
  }

  if (!hasMultiBead) return count;

  // Drop the singles: they are only playable when nothing else is.
  let kept = 0;
  for (let index = 0; index < count; index += 1) {
    if (cells[out[index]] > 1) {
      out[kept] = out[index];
      kept += 1;
    }
  }
  return kept;
}

export type MoveResult = {
  /** Beads taken from the opponent by this run. */
  captured: number;
  /** The hole the final bead landed in. */
  landing: number;
};

const SAFETY_LIMIT = 4096;

/**
 * Sow `startCell` in place. `cells` is mutated, so callers that need the prior
 * position must copy it first.
 */
export function applyMove(
  cells: Cells,
  side: Side,
  startCell: number,
  isFirstTurn: boolean
): MoveResult {
  const next = NEXT_CELL[side];
  let current = startCell;
  let hand = cells[startCell];
  cells[startCell] = 0;

  // The opening pair splits to both neighbours, then the hole on the player's
  // left is lifted and the ordinary relay begins.
  if (isFirstTurn && hand === 2) {
    const left = next[startCell];
    const right = PREV_CELL[side][startCell];
    cells[left] += 1;
    cells[right] += 1;
    hand = cells[left];
    cells[left] = 0;
    current = left;
  }

  let guard = 0;
  while (hand > 0 && guard < SAFETY_LIMIT) {
    while (hand > 0) {
      current = next[current];
      cells[current] += 1;
      hand -= 1;
    }
    if (cells[current] > 1) {
      hand = cells[current];
      cells[current] = 0;
    }
    guard += 1;
  }

  let captured = 0;

  if (rowOfCell(current) === INNER_ROW[side]) {
    const column = current % 8;
    // The opponent's inner hole in this column is the gate: empty means the
    // whole column is protected.
    const gate = side === WHITE ? 8 + column : 16 + column;
    if (cells[gate] > 0) {
      const outer = side === WHITE ? column : 24 + column;
      captured = cells[gate] + cells[outer];
      cells[gate] = 0;
      cells[outer] = 0;
    }
  }

  return { captured, landing: current };
}

export const opponent = (side: Side): Side => (side === BLACK ? WHITE : BLACK);

export const isFirstTurnBit = (flags: number, side: Side) =>
  (flags & (1 << side)) !== 0;

export const clearFirstTurnBit = (flags: number, side: Side) =>
  flags & ~(1 << side);

export const BOTH_FIRST_TURNS = 0b11;

/** Exact transposition key: 32 cells plus side to move plus the opening flags. */
export function positionKey(cells: Cells, side: Side, flags: number): string {
  return String.fromCharCode(...cells, side, flags);
}
