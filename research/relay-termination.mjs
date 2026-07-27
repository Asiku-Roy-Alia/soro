/**
 * Q1: does a single SORO relay always terminate?
 *
 * Abstraction: sowing never leaves the mover's own 16 holes and no bead leaves
 * the board mid-run, so one move is a deterministic map on a cyclic array of
 * n holes holding a fixed N beads. Pick up all beads at p, sow one each into
 * p+1..p+m; if the landing hole then holds >1, lift it and continue; stop when
 * the last bead falls into a hole that was empty.
 *
 * The state (configuration, position) space is finite and the map is
 * deterministic, so the run either halts or enters a cycle. We look for cycles.
 */

/** Run one relay. Returns {laps, sown, halted} — halted:false means a cycle. */
function relay(cells, start, capLaps = 1_000_000) {
  const n = cells.length;
  const c = cells.slice();
  let p = start;
  let laps = 0;
  let sown = 0;
  const seen = new Set();

  for (;;) {
    // Cycle detection on the full state, which is what non-termination means.
    const key = c.join(",") + "|" + p;
    if (seen.has(key)) return { laps, sown, halted: false };
    seen.add(key);

    let hand = c[p];
    if (hand === 0) return { laps, sown, halted: true, degenerate: true };
    c[p] = 0;
    while (hand > 0) {
      p = (p + 1) % n;
      c[p] += 1;
      hand -= 1;
      sown += 1;
    }
    laps += 1;
    if (c[p] <= 1) return { laps, sown, halted: true };
    if (laps > capLaps) return { laps, sown, halted: false, capped: true };
  }
}

/** All compositions of N into exactly n non-negative parts. */
function* compositions(n, N) {
  const parts = new Array(n).fill(0);
  function* go(i, left) {
    if (i === n - 1) { parts[i] = left; yield parts; return; }
    for (let v = 0; v <= left; v += 1) { parts[i] = v; yield* go(i + 1, left - v); }
  }
  yield* go(0, N);
}

console.log("=== Exhaustive: every configuration, every starting hole ===");
console.log(" n    N        configs     runs   maxLaps   maxSown  nonTerminating");
let grandRuns = 0;
let anyBad = 0;
for (let n = 2; n <= 8; n += 1) {
  for (let N = 1; N <= (n <= 6 ? 14 : 11); N += 1) {
    let configs = 0, runs = 0, maxLaps = 0, maxSown = 0, bad = 0;
    for (const cfg of compositions(n, N)) {
      configs += 1;
      for (let s = 0; s < n; s += 1) {
        if (cfg[s] === 0) continue;
        const r = relay(cfg, s);
        runs += 1;
        if (!r.halted) { bad += 1; if (bad === 1) console.log("  COUNTEREXAMPLE", n, N, cfg.join(","), "start", s); }
        if (r.laps > maxLaps) maxLaps = r.laps;
        if (r.sown > maxSown) maxSown = r.sown;
      }
    }
    grandRuns += runs; anyBad += bad;
    console.log(
      String(n).padStart(2), String(N).padStart(4), String(configs).padStart(14),
      String(runs).padStart(8), String(maxLaps).padStart(9), String(maxSown).padStart(9),
      String(bad).padStart(15)
    );
  }
}
console.log(`\nTotal relays run: ${grandRuns.toLocaleString()}; non-terminating: ${anyBad}`);
