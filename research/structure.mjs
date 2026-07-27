import { createBoard, legalStarts, pitKey, planMove, totalForPlayer } from "../app/game-engine.ts";

/* ---------- 1. The two minimal cycle families, verified up to n = 24 ---------- */
function relayPeriod(track, startIdx, cap = 20000) {
  const n = track.length, c = track.slice();
  let p = startIdx; const seen = new Map();
  for (let lap = 0; lap < cap; lap += 1) {
    const key = c.join(",") + "|" + p;
    if (seen.has(key)) return { cyclic: true, enter: seen.get(key), period: lap - seen.get(key) };
    seen.set(key, lap);
    let hand = c[p];
    if (hand === 0) return { cyclic: false };
    c[p] = 0;
    while (hand-- > 0) { p = (p + 1) % n; c[p] += 1; }
    if (c[p] <= 1) return { cyclic: false };
  }
  return { cyclic: true, capped: true };
}

const oddFamily = (n) => { const m = (n - 1) / 2; const t = []; for (let i = 0; i < m; i++) t.push(0, 1); t.push(2); return { track: t, lift: n - 1 }; };
const evenFamily = (n) => { const m = n / 2 - 1; const t = []; for (let i = 0; i < m; i++) t.push(0, 1); t.push(3, 1); return { track: t, lift: n - 2 }; };

console.log("=== Conjectured minimal families: do they cycle, and with what period? ===");
console.log("   n  beads  family    cyclic  period");
for (let n = 3; n <= 24; n += 1) {
  const f = n % 2 ? oddFamily(n) : evenFamily(n);
  const beads = f.track.reduce((a, b) => a + b, 0);
  const r = relayPeriod(f.track, f.lift);
  console.log(`  ${String(n).padStart(2)}  ${String(beads).padStart(5)}  ${(n % 2 ? "odd " : "even")}      ${r.cyclic ? "yes" : "NO "}     ${r.period ?? "-"}`);
}

/* ---------- 2. The real board: n = 16 ---------- */
const f16 = evenFamily(16);
console.log(`\n=== n = 16 (a SORO player's own track) ===`);
console.log(`  minimal witness: [${f16.track.join(" ")}]  lift index ${f16.lift}`);
console.log(`  beads: ${f16.track.reduce((a, b) => a + b, 0)}   period: ${relayPeriod(f16.track, f16.lift).period}`);

/* ---------- 3. Q2: can a GAME repeat a position? ---------- */
function rng(seed) { let s = seed >>> 0; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 0x100000000; }
const key = (b, p) => `${b.A}|${b.B}|${b.C}|${b.D}|${p}`;

let repeats = 0, longestNoCapture = 0, gamesChecked = 0;
for (let g = 0; g < 600; g += 1) {
  const random = rng(50000 + g * 7919);
  let board = createBoard(); let player = "white";
  const first = { black: true, white: true };
  const seen = new Set(); let sinceCapture = 0;
  gamesChecked += 1;

  for (let ply = 0; ply < 400; ply += 1) {
    const k = key(board, player);
    if (seen.has(k)) { repeats += 1; break; }
    seen.add(k);
    const legal = legalStarts(board, player, first[player]);
    if (!legal.length) break;
    // Prefer non-capturing moves: the search is for a materially static loop.
    const scored = legal.map((pit) => { try { return { pit, cap: planMove(board, player, pit, first[player]).captured }; } catch { return null; } }).filter(Boolean);
    if (!scored.length) break;
    const quiet = scored.filter((s) => s.cap === 0);
    const pool = quiet.length ? quiet : scored;
    const pick = pool[Math.floor(random() * pool.length)];
    board = planMove(board, player, pick.pit, first[player]).board;
    sinceCapture = pick.cap === 0 ? sinceCapture + 1 : 0;
    longestNoCapture = Math.max(longestNoCapture, sinceCapture);
    first[player] = false;
    player = player === "white" ? "black" : "white";
    if (totalForPlayer(board, player) === 0) break;
  }
}
console.log(`\n=== Q2: position repetition under capture-avoiding play ===`);
console.log(`  games ${gamesChecked}   games that repeated a position: ${repeats}`);
console.log(`  longest observed run of consecutive non-capturing moves: ${longestNoCapture}`);

/* ---------- 4. State-space bounds ---------- */
function C(n, k) { let r = 1n; for (let i = 0n; i < BigInt(k); i++) r = r * (BigInt(n) - i) / (i + 1n); return r; }
let total = 0n;
for (let k = 0; k <= 64; k += 1) total += C(k + 31, 31);
console.log(`\n=== State space ===`);
console.log(`  configurations of 0..64 beads over 32 holes : ${total.toString()}`);
console.log(`  x2 side to move, x4 opening flags           : ${(total * 8n).toString()}`);
console.log(`  digits: ${(total * 8n).toString().length}`);
