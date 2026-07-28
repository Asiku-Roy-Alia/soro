# Revision notes for the Soro mathematics paper

## What materially changed

1. **The novelty claim was narrowed.** Perpetual relay sowing was already
   studied for Omweso and Bao. The revised paper claims an exact analysis of
   this specified Soro ruleset, not the discovery of never-ending mancala
   moves.
2. **Cultural attribution was qualified.** Published sources document *soro*
   as a Lugbara name, but they do not establish that the project's exact
   rules are universal under that name. The field-note provenance is now a
   stated publication dependency.
3. **The relay definition was repaired.** When a hand makes a full circuit,
   the landing pit can receive an earlier counter during the same lap. The
   revised quotient-remainder formula handles this case exactly.
4. **The even-family conjecture became a theorem.** The configuration
   \((0,1)^{n/2-1},3,1\) has exact period \(n^2/2\), with a direct block-rotation
   proof.
5. **Minimality was extended to the real board.** Exact search now covers
   every track length through \(n=16\), with no lap cap. For \(n=16\), all
   2,042,975 lower-mass normalized configurations terminate, so 11 counters
   is proved minimal.
6. **Minimum cycles were classified computationally.** Through \(n=16\),
   there is exactly one minimum-mass perpetual orbit up to rotation and phase.
7. **Reachability was strengthened.** A perpetual legal option occurs after
   the four-move prefix `C2, B8, D2, B5`; White's `D4` then has period 2,398.
8. **The Monte Carlo totals were corrected.** Exact detection gives 97/2,000
   trajectories and 109 perpetual moves, not 94 and 106. The old 3,000-lap
   cutoff created false negatives.
9. **Whole-game non-termination received a compact certificate.** A reachable
   sparse position has a verified 22-move returning cycle.
10. **State-space accounting was separated.** The paper now distinguishes
    board-only states from states that include both capture baskets.
11. **Gameplay strategy was formalized.** The revised paper now defines
    completed strategic states, history-dependent and positional strategies,
    adjudication-relative payoffs, winning attractors, exact solver and
    certificate requirements, convention-dependent tactical features, and
    the distinction between an available cycle and a forced draw.

## Publication work still required

- Identify the authors and target journal, then restyle the manuscript to that
  journal's format.
- Archive or transcribe the three handwritten reference runs and add date,
  place, language, informant/consent, and variation metadata.
- Ask Lugbara players how perpetual relays and repeated positions are handled
  in practice.
- Have an independent mathematician audit the even-family proof and an
  independent programmer reimplement the finite searches.
- Deposit a tagged source release plus the machine-readable JSON output of
  `research/certify-analysis.mjs`.
- Decide and state a perpetual-move and repetition convention before making
  game-value or real-stakes claims.
