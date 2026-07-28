/**
 * Mayer's endless-move test (Steven P. Mayer, 2001; appendix to Wernham 2001).
 *
 * On an n-hole board, number the hole to be lifted 0 and the rest 1..n-1.
 * A move is endless if, for all i in 0..n-1 and j in 0..n-1-i, modulo n+1:
 *   A: y_i     !~ i + 1
 *   B: y_i     !~ i - 1
 *   C: y_(i+j) !~ y_i + j + 1
 *   D: y_(i+j) !~ y_i + j - 1
 * The test is sufficient, not proved complete. Wernham lists completeness as
 * an open question: "Does Mayer's theorem cover all Complex cases?"
 */
const mod = (a, m) => ((a % m) + m) % m;

function mayerPasses(y) {
  const n = y.length, M = n + 1;
  const fails = [];
  for (let i = 0; i < n; i += 1) {
    if (mod(y[i], M) === mod(i + 1, M)) fails.push(`A(i=${i})`);
    if (mod(y[i], M) === mod(i - 1, M)) fails.push(`B(i=${i})`);
    for (let j = 0; j <= n - 1 - i; j += 1) {
      if (mod(y[i + j], M) === mod(y[i] + j + 1, M)) fails.push(`C(i=${i},j=${j})`);
      if (mod(y[i + j], M) === mod(y[i] + j - 1, M)) fails.push(`D(i=${i},j=${j})`);
    }
  }
  return { passes: fails.length === 0, fails };
}

/** Is this relay endless? Exact state repetition. */
function endless(cells, start, cap = 20000) {
  const n = cells.length, c = cells.slice(); let p = start; const seen = new Set();
  for (let lap = 0; lap < cap; lap += 1) {
    const key = c.join(",") + "|" + p;
    if (seen.has(key)) return true;
    seen.add(key);
    let hand = c[p]; if (hand === 0) return false;
    c[p] = 0;
    while (hand-- > 0) { p = (p + 1) % n; c[p] += 1; }
    if (c[p] <= 1) return false;
  }
  return true;
}

/* --- validate the implementation on Wernham's own positive example --- */
// "Wernham's 28", 264 iterations. Mayer indexes hole 0 = lifted hole, then
// clockwise; sowing runs the other way.
const top = [1, 2, 1, 0, 1, 4, 3, 1];
const bottom = [10, 0, 3, 0, 1, 0, 1, 0];
const w28 = [bottom[0], ...top, ...[7, 6, 5, 4, 3, 2, 1].map((k) => bottom[k])];
console.log(`Wernham's 28: y = [${w28.join(" ")}]  sum=${w28.reduce((a, b) => a + b, 0)}`);
const vw = mayerPasses(w28);
console.log(`  Mayer test: ${vw.passes ? "PASSES (endless)" : "fails: " + vw.fails.slice(0, 4).join(", ")}\n`);

/* --- our two families --- */
const oddFam  = (n) => { const m = (n - 1) / 2; const t = []; for (let i = 0; i < m; i++) t.push(0, 1); t.push(2); return { t, lift: n - 1 }; };
const evenFam = (n) => { const m = n / 2 - 1;  const t = []; for (let i = 0; i < m; i++) t.push(0, 1); t.push(3, 1); return { t, lift: n - 2 }; };

console.log("family   n  endless?  Mayer(with sowing)  Mayer(against sowing)");
for (const n of [8, 12, 16, 20, 24]) {
  for (const [name, f] of [["even", evenFam(n)]]) {
    const cells = f.t, lift = f.lift;
    const withSow    = Array.from({ length: n }, (_, i) => cells[(lift + i) % n]);
    const againstSow = Array.from({ length: n }, (_, i) => cells[mod(lift - i, n)]);
    const a = mayerPasses(withSow), b = mayerPasses(againstSow);
    console.log(
      `${name.padEnd(6)} ${String(n).padStart(3)}  ${String(endless(cells, lift)).padStart(8)}` +
      `  ${(a.passes ? "PASSES" : "fails: " + a.fails[0]).padEnd(19)} ${b.passes ? "PASSES" : "fails: " + b.fails[0]}`
    );
  }
}
for (const n of [7, 11, 15, 19]) {
  const f = oddFam(n), cells = f.t, lift = f.lift;
  const withSow    = Array.from({ length: n }, (_, i) => cells[(lift + i) % n]);
  const againstSow = Array.from({ length: n }, (_, i) => cells[mod(lift - i, n)]);
  const a = mayerPasses(withSow), b = mayerPasses(againstSow);
  console.log(
    `odd    ${String(n).padStart(3)}  ${String(endless(cells, lift)).padStart(8)}` +
    `  ${(a.passes ? "PASSES" : "fails: " + a.fails[0]).padEnd(19)} ${b.passes ? "PASSES" : "fails: " + b.fails[0]}`
  );
}
