/**
 * The SORO search: a negamax alpha-beta engine with iterative deepening, a
 * transposition table, killer moves and capture-ordered children.
 *
 * It is deliberately plain. There is no opening book and no endgame table
 * because no body of SORO theory exists to build them from; strength comes
 * from search depth and an evaluation that understands the capture gate.
 */

import {
  BLACK,
  WHITE,
  applyMove,
  generateMoves,
  opponent,
  positionKey,
  totalFor,
  type Cells,
  type Side,
} from "./position.ts";

export const WIN_SCORE = 1_000_000;

/** Row bases in the flat cell array. */
const INNER_BASE: Record<Side, number> = { [BLACK]: 8, [WHITE]: 16 };
const OUTER_BASE: Record<Side, number> = { [BLACK]: 0, [WHITE]: 24 };

/**
 * Evaluation, from the perspective of `side`.
 *
 * Material dominates, because a bead taken is gone for good and the match ends
 * when a player has none. The positional terms encode the capture gate: a hole
 * on your inner row is a door. While it holds beads the opponent can land
 * opposite and sweep both your holes in that column; empty it and the column
 * behind it is sealed.
 */
export function evaluate(cells: Cells, side: Side): number {
  const them = opponent(side);
  const mine = totalFor(cells, side);
  const theirs = totalFor(cells, them);

  if (theirs === 0) return WIN_SCORE;
  if (mine === 0) return -WIN_SCORE;

  let score = (mine - theirs) * 12;

  const myInner = INNER_BASE[side];
  const myOuter = OUTER_BASE[side];
  const theirInner = INNER_BASE[them];
  const theirOuter = OUTER_BASE[them];

  for (let column = 0; column < 8; column += 1) {
    const myGate = cells[myInner + column];
    const myBack = cells[myOuter + column];
    if (myGate === 0) {
      score += myBack * 3; // sealed column: those beads cannot be taken
    } else {
      score -= (myGate + myBack) * 2; // both holes are on offer
    }

    const theirGate = cells[theirInner + column];
    const theirBack = cells[theirOuter + column];
    if (theirGate === 0) {
      score -= theirBack * 3;
    } else {
      score += (theirGate + theirBack) * 2;
    }
  }

  return score;
}

type TableEntry = {
  depth: number;
  score: number;
  flag: 0 | 1 | 2; // exact | lower bound | upper bound
  best: number;
};

const MAX_PLY = 48;
const MAX_MOVES = 16;

/** Scratch space, allocated once per search rather than per node. */
class Scratch {
  readonly moves: Int8Array[] = [];
  readonly children: Uint8Array[][] = [];
  readonly captured: Int16Array[] = [];
  readonly order: Int16Array[] = [];
  readonly killers: Int16Array;

  constructor() {
    for (let ply = 0; ply < MAX_PLY; ply += 1) {
      this.moves.push(new Int8Array(MAX_MOVES));
      this.captured.push(new Int16Array(MAX_MOVES));
      this.order.push(new Int16Array(MAX_MOVES));
      const row: Uint8Array[] = [];
      for (let index = 0; index < MAX_MOVES; index += 1) row.push(new Uint8Array(32));
      this.children.push(row);
    }
    this.killers = new Int16Array(MAX_PLY * 2).fill(-1);
  }
}

type Context = {
  scratch: Scratch;
  table: Map<string, TableEntry> | null;
  deadline: number;
  nodes: number;
  stopped: boolean;
};

const clearFirst = (flags: number, side: Side) => flags & ~(1 << side);
const isFirst = (flags: number, side: Side) => (flags & (1 << side)) !== 0;

function negamax(
  cells: Cells,
  side: Side,
  flags: number,
  depth: number,
  ply: number,
  alphaIn: number,
  beta: number,
  context: Context
): number {
  context.nodes += 1;
  if ((context.nodes & 1023) === 0 && Date.now() > context.deadline) {
    context.stopped = true;
    return 0;
  }

  const them = opponent(side);
  if (totalFor(cells, them) === 0) return WIN_SCORE - ply;
  if (totalFor(cells, side) === 0) return -WIN_SCORE + ply;

  if (depth <= 0 || ply >= MAX_PLY - 1) return evaluate(cells, side);

  let alpha = alphaIn;
  const key = context.table ? positionKey(cells, side, flags) : "";
  let tableBest = -1;

  if (context.table) {
    const hit = context.table.get(key);
    if (hit && hit.depth >= depth) {
      if (hit.flag === 0) return hit.score;
      if (hit.flag === 1 && hit.score > alpha) alpha = hit.score;
      else if (hit.flag === 2 && hit.score < beta) beta = hit.score;
      if (alpha >= beta) return hit.score;
    }
    if (hit) tableBest = hit.best;
  }

  const moves = context.scratch.moves[ply];
  const count = generateMoves(cells, side, isFirst(flags, side), moves);
  if (count === 0) return -WIN_SCORE + ply; // stuck: treated as a loss

  const children = context.scratch.children[ply];
  const captured = context.scratch.captured[ply];
  const order = context.scratch.order[ply];
  const killerA = context.scratch.killers[ply * 2];
  const killerB = context.scratch.killers[ply * 2 + 1];

  for (let index = 0; index < count; index += 1) {
    const child = children[index];
    child.set(cells);
    const result = applyMove(child, side, moves[index], isFirst(flags, side));
    captured[index] = result.captured;

    // Try the table's move first, then killers, then the biggest captures.
    let rank = result.captured * 4;
    if (moves[index] === tableBest) rank += 10_000;
    else if (moves[index] === killerA || moves[index] === killerB) rank += 500;
    order[index] = rank;
  }

  // Insertion sort by rank: count is at most 16.
  const indices: number[] = [];
  for (let index = 0; index < count; index += 1) indices.push(index);
  indices.sort((a, b) => order[b] - order[a]);

  const childFlags = clearFirst(flags, side);
  let best = -Infinity;
  let bestMove = moves[indices[0]];

  for (const index of indices) {
    const score = -negamax(
      children[index],
      them,
      childFlags,
      depth - 1,
      ply + 1,
      -beta,
      -alpha,
      context
    );
    if (context.stopped) return 0;

    if (score > best) {
      best = score;
      bestMove = moves[index];
    }
    if (score > alpha) alpha = score;
    if (alpha >= beta) {
      // A quiet move that causes a cutoff is worth trying first next time.
      if (captured[index] === 0) {
        context.scratch.killers[ply * 2 + 1] = context.scratch.killers[ply * 2];
        context.scratch.killers[ply * 2] = moves[index];
      }
      break;
    }
  }

  if (context.table) {
    const flag: 0 | 1 | 2 = best <= alphaIn ? 2 : best >= beta ? 1 : 0;
    context.table.set(key, { depth, score: best, flag, best: bestMove });
  }

  return best;
}

export type Level = {
  id: number;
  name: string;
  blurb: string;
  maxDepth: number;
  timeMs: number;
  /** Noise added to root scores, in centi-bead units. Makes weak levels err. */
  jitter: number;
  /** Chance of ignoring the search entirely and playing a legal move at random. */
  randomness: number;
  useTable: boolean;
};

export const LEVELS: Level[] = [
  {
    id: 1,
    name: "Novice",
    blurb: "Plays almost at random and misses most captures. A gentle first game.",
    maxDepth: 1,
    timeMs: 80,
    jitter: 0,
    randomness: 0.75,
    useTable: false,
  },
  {
    id: 2,
    name: "Casual",
    blurb: "Looks a move or two ahead. Takes what is offered but overlooks replies.",
    maxDepth: 3,
    timeMs: 350,
    jitter: 90,
    randomness: 0.08,
    useTable: false,
  },
  {
    id: 3,
    name: "Strong",
    blurb: "Searches several moves deep and defends its inner row. A real test.",
    maxDepth: 8,
    timeMs: 1200,
    jitter: 0,
    randomness: 0,
    useTable: true,
  },
  {
    id: 4,
    name: "Master",
    blurb:
      "Thinks for up to three seconds with a transposition table and move ordering.",
    maxDepth: 20,
    timeMs: 3000,
    jitter: 0,
    randomness: 0,
    useTable: true,
  },
];

export const levelById = (id: number): Level =>
  LEVELS.find((level) => level.id === id) ?? LEVELS[2];

export type SearchOutcome = {
  move: number;
  score: number;
  depth: number;
  nodes: number;
  elapsedMs: number;
};

/**
 * Choose a move. Always returns a legal one; `random` is injected so a level's
 * deliberate mistakes are reproducible in tests.
 */
export function chooseMove(
  cells: Cells,
  side: Side,
  flags: number,
  level: Level,
  random: () => number = Math.random
): SearchOutcome | null {
  const started = Date.now();
  const rootMoves = new Int8Array(MAX_MOVES);
  const count = generateMoves(cells, side, isFirst(flags, side), rootMoves);
  if (count === 0) return null;

  if (count === 1) {
    return { move: rootMoves[0], score: 0, depth: 0, nodes: 0, elapsedMs: 0 };
  }

  if (level.randomness > 0 && random() < level.randomness) {
    return {
      move: rootMoves[Math.floor(random() * count) % count],
      score: 0,
      depth: 0,
      nodes: 0,
      elapsedMs: Date.now() - started,
    };
  }

  const context: Context = {
    scratch: new Scratch(),
    table: level.useTable ? new Map() : null,
    deadline: started + level.timeMs,
    nodes: 0,
    stopped: false,
  };

  const childFlags = clearFirst(flags, side);
  const them = opponent(side);
  const children: Uint8Array[] = [];
  for (let index = 0; index < count; index += 1) {
    const child = new Uint8Array(32);
    child.set(cells);
    applyMove(child, side, rootMoves[index], isFirst(flags, side));
    children.push(child);
  }

  let bestMove = rootMoves[0];
  let bestScore = -Infinity;
  let reachedDepth = 0;

  for (let depth = 1; depth <= level.maxDepth; depth += 1) {
    let alpha = -Infinity;
    let depthBest = -Infinity;
    let depthMove = bestMove;
    let completed = true;

    // Search last iteration's best move first.
    const order = [...children.keys()].sort((a, b) =>
      rootMoves[a] === bestMove ? -1 : rootMoves[b] === bestMove ? 1 : 0
    );

    for (const index of order) {
      let score = -negamax(
        children[index],
        them,
        childFlags,
        depth - 1,
        1,
        -Infinity,
        -alpha,
        context
      );
      if (context.stopped) {
        completed = false;
        break;
      }
      if (level.jitter > 0) {
        score += Math.round((random() * 2 - 1) * level.jitter);
      }
      if (score > depthBest) {
        depthBest = score;
        depthMove = rootMoves[index];
      }
      if (score > alpha) alpha = score;
    }

    if (completed) {
      bestMove = depthMove;
      bestScore = depthBest;
      reachedDepth = depth;
      // A forced win is not going to be improved on by searching deeper.
      if (bestScore >= WIN_SCORE - MAX_PLY) break;
    } else if (depthBest > -Infinity) {
      // Keep a partial result only if it beat the previous iteration outright.
      if (depthBest > bestScore) {
        bestMove = depthMove;
        bestScore = depthBest;
      }
    }

    if (context.stopped || Date.now() > context.deadline) break;
  }

  return {
    move: bestMove,
    score: bestScore === -Infinity ? 0 : bestScore,
    depth: reachedDepth,
    nodes: context.nodes,
    elapsedMs: Date.now() - started,
  };
}
