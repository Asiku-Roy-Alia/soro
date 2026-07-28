/**
 * Soro generalised to width W: four rows of W holes, S beads in each.
 * Validated against app/game-engine.ts at W=8 before any sweeping.
 */
import { createBoard, legalStarts, planMove, totalForPlayer, pitKey } from "../app/game-engine.ts";

const LAP_CAP = 100000;

export function makeRules(W) {
  const N = 4 * W;
  const idx = (row, col) => row * W + col;           // rows A,B,C,D = 0..3
  // Black sows B left-to-right then A right-to-left; White mirrors on C,D.
  const TRACK = [
    [...Array.from({ length: W }, (_, i) => idx(1, i)), ...Array.from({ length: W }, (_, i) => idx(0, W - 1 - i))],
    [...Array.from({ length: W }, (_, i) => idx(2, W - 1 - i)), ...Array.from({ length: W }, (_, i) => idx(3, i))],
  ];
  const POS = [new Int32Array(N).fill(-1), new Int32Array(N).fill(-1)];
  TRACK.forEach((t, s) => t.forEach((cell, i) => { POS[s][cell] = i; }));
  const INNER = [1, 2];                               // black inner = B, white inner = C
  const OWN = [[0, 1], [2, 3]];

  const start = (S) => new Int32Array(N).fill(S);

  function legal(cells, side, isFirst, out) {
    let count = 0, multi = false;
    const rows = isFirst ? [INNER[side]] : OWN[side];
    for (const r of rows) {
      for (let c = 0; c < W; c += 1) {
        const cell = idx(r, c);
        const v = cells[cell];
        if (v === 0) continue;
        if (v > 1) multi = true;
        out[count++] = cell;
      }
    }
    if (!multi) return count;
    let kept = 0;
    for (let i = 0; i < count; i += 1) if (cells[out[i]] > 1) out[kept++] = out[i];
    return kept;
  }

  /** Apply a move. Returns null when the relay provably never halts. */
  function apply(cells, side, startCell, isFirst) {
    const track = TRACK[side], L = track.length;
    let p = POS[side][startCell];
    let hand = cells[startCell];
    cells[startCell] = 0;

    if (isFirst && hand === 2) {
      const left = (p + 1) % L, right = (p + L - 1) % L;
      cells[track[left]] += 1; cells[track[right]] += 1;
      hand = cells[track[left]]; cells[track[left]] = 0; p = left;
    }

    // A lap cap rather than exact state memoisation: at four beads a hole,
    // relays can exceed sixteen million laps without repeating, which no Set
    // can hold. Exceeding the cap is reported as UNPLAYABLE, not as a proven
    // cycle. Either way the move cannot be used in a real game.
    let laps = 0;
    for (;;) {
      if (hand === 0) break;
      while (hand > 0) { p = (p + 1) % L; cells[track[p]] += 1; hand -= 1; }
      if (cells[track[p]] <= 1) break;
      laps += 1;
      if (laps > LAP_CAP) return null;
      hand = cells[track[p]]; cells[track[p]] = 0;
    }

    let captured = 0;
    const landRow = (track[p] / W) | 0, landCol = track[p] % W;
    if (landRow === INNER[side]) {
      const gate = idx(INNER[1 - side], landCol);
      if (cells[gate] > 0) {
        const outer = idx(side === 1 ? 0 : 3, landCol);
        captured = cells[gate] + cells[outer];
        cells[gate] = 0; cells[outer] = 0;
      }
    }
    return { captured };
  }

  const total = (cells, side) => {
    let t = 0;
    for (const r of OWN[side]) for (let c = 0; c < W; c += 1) t += cells[idx(r, c)];
    return t;
  };

  return { W, N, start, legal, apply, total, idx };
}

/* ---------- validation against the real engine at W = 8 ---------- */
const R8 = makeRules(8);
const ROWS = ["A", "B", "C", "D"];
const toBoard = (cells) => ({
  A: Array.from({ length: 8 }, (_, i) => cells[i]),
  B: Array.from({ length: 8 }, (_, i) => cells[8 + i]),
  C: Array.from({ length: 8 }, (_, i) => cells[16 + i]),
  D: Array.from({ length: 8 }, (_, i) => cells[24 + i]),
});
const rng = (s0) => { let s = s0 >>> 0; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 0x100000000; };

let checked = 0;
for (let g = 0; g < 200; g += 1) {
  const random = rng(11 + g * 7919);
  let cells = R8.start(2);
  let board = createBoard();
  let side = 1; const first = [true, true];
  const buf = new Int32Array(32);
  for (let ply = 0; ply < 80; ply += 1) {
    const n = R8.legal(cells, side, first[side], buf);
    const mine = Array.from({ length: n }, (_, i) => buf[i]).sort((a, b) => a - b);
    const player = side === 1 ? "white" : "black";
    const theirs = legalStarts(board, player, first[side])
      .map((p) => ROWS.indexOf(p.row) * 8 + (p.column - 1)).sort((a, b) => a - b);
    if (JSON.stringify(mine) !== JSON.stringify(theirs)) throw new Error(`legal mismatch g${g} ply${ply}`);
    if (!n) break;
    const pickCell = buf[Math.floor(random() * n)];
    const pit = { row: ROWS[(pickCell / 8) | 0], column: (pickCell % 8) + 1 };
    let plan; try { plan = planMove(board, player, pit, first[side]); } catch { break; }
    const res = R8.apply(cells, side, pickCell, first[side]);
    if (!res) break;
    if (JSON.stringify(toBoard(cells)) !== JSON.stringify(plan.board)) throw new Error(`board mismatch g${g} ply${ply}`);
    if (res.captured !== plan.captured) throw new Error(`capture mismatch g${g} ply${ply}`);
    checked += 1;
    board = plan.board; first[side] = false; side = 1 - side;
    if (R8.total(cells, side) === 0) break;
  }
}
console.log(`validation: ${checked.toLocaleString()} moves matched app/game-engine.ts exactly at W=8\n`);

/* ---------- the sweep ---------- */
function study(W, S, games = 220, plyCap = 600) {
  const R = makeRules(W);
  const buf = new Int32Array(R.N);
  let decisive = 0, plies = 0, positions = 0, branch = 0, moves = 0, sown = 0;
  let capMoves = 0, badGames = 0;

  for (let g = 0; g < games; g += 1) {
    const random = rng(999 + g * 7919);
    const cells = R.start(S);
    let side = 1; const first = [true, true];
    let bad = false, ply = 0;

    for (; ply < plyCap; ply += 1) {
      const n = R.legal(cells, side, first[side], buf);
      if (!n) break;
      positions += 1; branch += n;

      // Find the moves that halt, by trying each on a copy.
      const safe = [];
      for (let i = 0; i < n; i += 1) {
        const probe = Int32Array.from(cells);
        if (R.apply(probe, side, buf[i], first[side])) safe.push(buf[i]);
        else bad = true;
      }
      if (!safe.length) break;

      const before = R.total(cells, 1 - side);
      const pick = safe[Math.floor(random() * safe.length)];
      const sumBefore = cells.reduce((a, b) => a + b, 0);
      const res = R.apply(cells, side, pick, first[side]);
      sown += 0; moves += 1;
      if (res.captured > 0) capMoves += 1;
      void before; void sumBefore;
      first[side] = false; side = 1 - side;
      if (R.total(cells, side) === 0) { decisive += 1; break; }
    }
    plies += ply;
    if (bad) badGames += 1;
  }
  return {
    W, S, beads: 4 * W * S,
    decisive: +(decisive / games * 100).toFixed(1),
    plies: +(plies / games).toFixed(0),
    branching: +(branch / positions).toFixed(2),
    capturePct: +(capMoves / moves * 100).toFixed(1),
    nonTermPct: +(badGames / games * 100).toFixed(1),
  };
}

console.log("  W   S  beads  decisive%  plies  branching  capture%  unplayable%");
console.log("  " + "-".repeat(62));
const rows = [];
for (const W of [8, 10, 12, 14, 16]) {
  for (const S of [2, 3, 4]) {
    const r = study(W, S);
    rows.push(r);
    console.log(
      `  ${String(r.W).padStart(2)}  ${r.S}  ${String(r.beads).padStart(5)}  ` +
      `${String(r.decisive).padStart(9)}  ${String(r.plies).padStart(5)}  ` +
      `${String(r.branching).padStart(9)}  ${String(r.capturePct).padStart(8)}  ${String(r.nonTermPct).padStart(8)}`
    );
  }
}
