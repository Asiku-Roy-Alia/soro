/**
 * Q1b: how reachable are non-terminating relays in legal play, and can a
 * player be left with no terminating move at all?
 */
import { createBoard, legalStarts, pitKey, planMove, totalForPlayer } from "../app/game-engine.ts";
import { SIDE_OF, TRACKS, boardToCells, cellOf } from "../app/engine/position.ts";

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

const trackOf = (board, player) => {
  const cells = boardToCells(board);
  return TRACKS[SIDE_OF[player]].map((cell) => cells[cell]);
};
const trackIndexOf = (player, pit) =>
  TRACKS[SIDE_OF[player]].indexOf(cellOf(pit.row, pit.column));

function rng(seed) { let s = seed >>> 0; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 0x100000000; }

const GAMES = 2000;
let gamesWithHit = 0, positions = 0, movesTested = 0, badMoves = 0;
let deadlocks = 0, earliest = Infinity;
const witnesses = [], deadWitnesses = [];

for (let g = 0; g < GAMES; g += 1) {
  const random = rng(1000 + g * 7919);
  let board = createBoard();
  let player = "white";
  const first = { black: true, white: true };
  let hitThisGame = false;

  for (let ply = 0; ply < 200; ply += 1) {
    const legal = legalStarts(board, player, first[player]);
    if (legal.length === 0) break;
    positions += 1;

    let safe = legal;
    if (!first[player]) {
      const track = trackOf(board, player);
      const good = [], bad = [];
      for (const pit of legal) {
        movesTested += 1;
        (halts(track, trackIndexOf(player, pit)) ? good : bad).push(pit);
      }
      if (bad.length) {
        badMoves += bad.length;
        if (!hitThisGame) { hitThisGame = true; gamesWithHit += 1; earliest = Math.min(earliest, ply); }
        if (witnesses.length < 2) {
          witnesses.push({ g, ply, player, pit: pitKey(bad[0]), track: track.slice(),
            idx: trackIndexOf(player, bad[0]), beads: track.reduce((a, b) => a + b, 0),
            legal: legal.length, bad: bad.length });
        }
      }
      if (good.length === 0) {
        deadlocks += 1;
        if (deadWitnesses.length < 2) {
          deadWitnesses.push({ g, ply, player, track: track.slice(), legal: legal.length });
        }
        break; // no terminating move exists: the game cannot legally continue
      }
      safe = good;
    }

    const pick = safe[Math.floor(random() * safe.length)];
    board = planMove(board, player, pick, first[player]).board;
    first[player] = false;
    player = player === "white" ? "black" : "white";
    if (totalForPlayer(board, player) === 0) break;
  }
}

console.log(`games ${GAMES}   positions ${positions.toLocaleString()}   legal moves tested ${movesTested.toLocaleString()}`);
console.log(`games reaching a non-terminating legal move : ${gamesWithHit} (${(gamesWithHit / GAMES * 100).toFixed(1)}%)`);
console.log(`individual non-terminating legal moves      : ${badMoves.toLocaleString()} (${(badMoves / movesTested * 100).toFixed(2)}% of all legal moves)`);
console.log(`earliest ply at which one appeared          : ${earliest}`);
console.log(`positions with NO terminating move at all   : ${deadlocks}`);
for (const w of witnesses) {
  console.log(`\n  witness: game ${w.g} ply ${w.ply}, ${w.player} may lift ${w.pit}`);
  console.log(`  own track in sowing order: [${w.track.join(" ")}]  lift index ${w.idx}`);
  console.log(`  ${w.beads} beads on the track; ${w.bad} of ${w.legal} legal moves never halt`);
}
for (const d of deadWitnesses) {
  console.log(`\n  DEADLOCK: game ${d.g} ply ${d.ply}, ${d.player} has ${d.legal} legal moves, none terminate`);
  console.log(`  track: [${d.track.join(" ")}]`);
}
