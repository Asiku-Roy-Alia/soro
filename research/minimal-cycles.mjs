/** Trace a relay, returning the full lap-by-lap history. */
function trace(cells, start, cap = 200) {
  const n = cells.length, c = cells.slice();
  let p = start; const seen = new Map(); const hist = [];
  for (let lap = 0; lap < cap; lap += 1) {
    const key = c.join(",") + "|" + p;
    if (seen.has(key)) return { cyclic: true, enters: seen.get(key), lap, hist };
    seen.set(key, lap);
    hist.push({ lap, cfg: c.slice(), p });
    let hand = c[p];
    if (hand === 0) return { cyclic: false, hist };
    c[p] = 0;
    while (hand-- > 0) { p = (p + 1) % n; c[p] += 1; }
    if (c[p] <= 1) return { cyclic: false, hist };
  }
  return { cyclic: true, capped: true, hist };
}

function halts(cells, start, cap = 5000) {
  const n = cells.length, c = cells.slice();
  let p = start; const seen = new Set();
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
  return false;
}

function* compositions(n, N) {
  const parts = new Array(n).fill(0);
  function* go(i, left) {
    if (i === n - 1) { parts[i] = left; yield parts; return; }
    for (let v = 0; v <= left; v += 1) { parts[i] = v; yield* go(i + 1, left - v); }
  }
  yield* go(0, N);
}

console.log("=== The 7-hole, 5-bead cycle, lap by lap ===");
const t = trace([0,1,0,1,0,1,2], 6);
for (const h of t.hist) console.log(`  lap ${String(h.lap).padStart(2)}  [${h.cfg.join(" ")}]  lift hole ${h.p}`);
console.log(`  -> state at lap ${t.lap} repeats lap ${t.enters}: period ${t.lap - t.enters}\n`);

console.log("=== Minimum beads admitting a non-terminating relay, per track length ===");
console.log("  n   minN  witness");
for (let n = 3; n <= 12; n += 1) {
  let found = null;
  for (let N = 1; N <= 16 && !found; N += 1) {
    let count = 0;
    for (const cfg of compositions(n, N)) {
      if (++count > 400000) break;
      for (let s = 0; s < n; s += 1) {
        if (cfg[s] === 0) continue;
        if (!halts(cfg, s)) { found = { N, cfg: cfg.slice(), s }; break; }
      }
      if (found) break;
    }
  }
  console.log(found
    ? `  ${String(n).padStart(2)}  ${String(found.N).padStart(4)}   [${found.cfg.join(" ")}] lift ${found.s}`
    : `  ${String(n).padStart(2)}      -   none found`);
}
