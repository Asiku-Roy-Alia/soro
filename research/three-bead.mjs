/**
 * What does starting with 3 beads per hole do to Soro?
 * Compared against the traditional 2 on identical seeds.
 */
import { legalStarts, pitKey, planMove, totalForPlayer } from "../app/game-engine.ts";
import { SIDE_OF, TRACKS, boardToCells, cellOf } from "../app/engine/position.ts";

const board = (n) => ({ A: Array(8).fill(n), B: Array(8).fill(n), C: Array(8).fill(n), D: Array(8).fill(n) });

function halts(track, startIdx, cap = 3000) {
  const n = track.length, c = track.slice();
  let p = startIdx; const seen = new Set();
  for (let lap = 0; lap < cap; lap += 1) {
    const key = c.join(",") + "|" + p;
    if (seen.has(key)) return false;
    seen.add(key);
    let hand = c[p];
    if (hand === 0) return true;
    c[p] = 0;
    while (hand-- > 0) { p = (p + 1) % n; c[p] += 1; }
    if (c[p] <= 1) return true;
  }
  return true;
}
const trackOf = (b, pl) => { const cells = boardToCells(b); return TRACKS[SIDE_OF[pl]].map((x) => cells[x]); };
const idxOf = (pl, pit) => TRACKS[SIDE_OF[pl]].indexOf(cellOf(pit.row, pit.column));
const rng = (s0) => { let s = s0 >>> 0; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 0x100000000; };

function study(startBeads, games = 700, plyCap = 400) {
  let decisive = 0, totalPlies = 0, totalCaptures = 0, capturingMoves = 0;
  let branchSum = 0, positions = 0, sownSum = 0, moves = 0;
  let gamesWithBadMove = 0, badMoves = 0, firstMoveSplits = 0;
  const lengths = [];

  for (let g = 0; g < games; g += 1) {
    const random = rng(4242 + g * 7919);
    let b = board(startBeads);
    let player = "white";
    const first = { black: true, white: true };
    let bad = false, ply = 0;

    for (; ply < plyCap; ply += 1) {
      const legal = legalStarts(b, player, first[player]);
      if (!legal.length) break;
      positions += 1; branchSum += legal.length;

      // Ask the engine itself: it throws precisely when the relay will not
      // halt. halts() cannot be used on a first move, whose opening split
      // changes the dynamics.
      const safe = [];
      for (const pit of legal) {
        try {
          planMove(b, player, pit, first[player]);
          safe.push(pit);
        } catch {
          badMoves += 1;
          bad = true;
        }
      }
      if (!safe.length) break;

      const pick = safe[Math.floor(random() * safe.length)];
      const plan = planMove(b, player, pick, first[player]);
      if (first[player] && plan.openingSplit) firstMoveSplits += 1;
      totalCaptures += plan.captured;
      if (plan.captured > 0) capturingMoves += 1;
      sownSum += plan.sownCount; moves += 1;
      b = plan.board;
      first[player] = false;
      player = player === "white" ? "black" : "white";
      if (totalForPlayer(b, player) === 0) { decisive += 1; break; }
    }
    totalPlies += ply; lengths.push(ply);
    if (bad) gamesWithBadMove += 1;
  }

  lengths.sort((x, y) => x - y);
  return {
    startBeads,
    beadsInPlay: startBeads * 32,
    decisivePct: (decisive / games * 100).toFixed(1),
    meanPlies: (totalPlies / games).toFixed(1),
    medianPlies: lengths[Math.floor(lengths.length / 2)],
    meanBranching: (branchSum / positions).toFixed(2),
    meanBeadsSownPerMove: (sownSum / moves).toFixed(1),
    capturingMovePct: (capturingMoves / moves * 100).toFixed(1),
    meanCapturedPerGame: (totalCaptures / games).toFixed(1),
    gamesHittingNonTerminating: `${gamesWithBadMove} (${(gamesWithBadMove / games * 100).toFixed(1)}%)`,
    openingSplitsUsed: firstMoveSplits,
  };
}

const two = study(2), three = study(3);
const keys = Object.keys(two);
console.log("metric".padEnd(28) + "2 beads".padStart(16) + "3 beads".padStart(16));
console.log("-".repeat(60));
for (const k of keys) console.log(k.padEnd(28) + String(two[k]).padStart(16) + String(three[k]).padStart(16));
