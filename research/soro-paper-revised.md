# Perpetual Relay Sowing in a Lugbara Soro Ruleset

## Exact families, minimal mass, legal reachability, and loopy play

**Research manuscript — revised working paper**

### Abstract

We study a precisely specified four-row, eight-column mancala ruleset known in
the software project that motivated this paper as **Soro**. The name *soro* is
documented for Lugbara, Alur, Madi, and Kakwa mancala boards, but the available
ethnographic literature does not establish that one ruleset is shared under
that name. Accordingly, our object is the formal ruleset stated here, not every
traditional practice called Soro.

The mathematical core of a move is deterministic relay sowing on a cyclic
track: lift a pit, sow its contents one by one, and lift the landing pit if it
now contains at least two counters. Perpetual sowing is not new in the mancala
literature; it was previously analysed for Omweso and Bao. Our contribution is
an exact analysis of the present ruleset and of a sparse class of relay
dynamics.

For every odd track length \(n=2k+1\), the configuration
\((0,1)^k,2\) is perpetual with period \(n\). This is a special case, up to
rotation, of a previously reported triangular family. For every even track
length \(n=2k\), we prove that \((0,1)^{k-1},3,1\) is perpetual with exact
period \(2k^2=n^2/2\). An exact, rotation-reduced exhaustive search with no lap
cutoff establishes, for every \(1\leq n\leq16\), that the minimum mass
supporting perpetual sowing is

\[
\mu(n)=
\begin{cases}
(n+3)/2,&n\text{ odd},\\
n/2+3,&n\text{ even}.
\end{cases}
\]

At the minimum mass there is, for every tested \(n\), exactly one perpetual
orbit up to rotation and phase. In particular, the 16-pit Soro track has
minimum mass 11 and period 128; 2,042,975 lower-mass normalized configurations
were checked.

The phenomenon is legally reachable. The four-move prefix
\(\mathrm{C2},\mathrm{B8},\mathrm{D2},\mathrm{B5}\) reaches a position in
which White's legal move \(\mathrm{D4}\) has period 2,398. Under a stated
Monte Carlo exploration policy, 97 of 2,000 trajectories encountered at least
one perpetual legal option. Separately, a certified reachable position admits
a 22-move no-capture loop, so the whole game is loopy even after perpetual
single moves are excluded. We give exact state-space bounds, implementation
consequences, rule-completion options, and a programme of open problems.

**Keywords:** mancala; Soro; Lugbara; relay sowing; perpetual sowing;
termination; finite dynamical systems; combinatorial game theory.

---

## 1. Introduction

Mancala games turn an elementary local operation—lifting counters and sowing
them one by one—into large, structured changes of state. This has made them
natural objects for combinatorics, artificial intelligence, ethnomathematics,
and the psychology of expertise. Mathematical work has nevertheless been
unevenly distributed. Solitaire constructions such as Tchoukaillon, solved or
strongly analysed two-player variants, and the game of Bao have received much
more attention than many locally named rulesets.

The question that motivated this paper was whether a Soro move must terminate.
It does not. The important qualification is that perpetual relay sowing itself
is established prior art. Donkers, Uiterwijk, and de Voogt studied perpetual
sowings abstractly and in relation to Bao; Wernham reported them in Omweso;
and Kronenburg, Donkers, and de Voogt exhibited a never-ending move reached in
actual Bao play. The present work therefore does **not** claim to discover
perpetual sowing as a mancala phenomenon.

The sharper questions are these:

1. What is the exact deterministic system induced by this Soro ruleset?
2. Can one construct perpetual relays for every track length and prove their
   periods?
3. What is the least number of counters that can sustain one?
4. Are the minimum configurations unique?
5. Can a perpetual option occur in legal play from the initial position?
6. If perpetual moves are forbidden or adjudicated, can the game itself still
   continue indefinitely?
7. Which additions are required to turn the ruleset into a total mathematical
   specification?

We answer Questions 1–6, some by proof and some by reproducible exhaustive
computation. Question 7 has both mathematical and ethnographic components.

### 1.1 Contributions

The principal results are:

- a quotient-remainder formula for one relay lap, including hands that make
  one or more full circuits;
- a finite-state decision bound and two necessary modular conditions for a
  periodic relay;
- exact odd- and even-track perpetual families, including a proof of the
  previously conjectured even period \(n^2/2\);
- exact minimum mass and uniqueness up to rotation and phase for
  \(1\leq n\leq16\);
- a four-ply legal reachability certificate for a period-2,398 move;
- an exact restatement of the Monte Carlo experiment, correcting the earlier
  use of a 3,000-lap cutoff;
- a reachable 22-move whole-game loop; and
- separate ambient state-space counts for board-only and capture-accounting
  states.

### 1.2 Epistemic status of the claims

We use four labels deliberately.

**Theorem** means a mathematical proof is supplied.

**Computer-assisted theorem** means a finite exhaustive computation is part of
the proof. The search space, reduction, algorithm, and verifier are stated.

**Experiment** means a reproducible sample generated by a stated policy. It is
not a statement about uniform random games or expert play.

**Conjecture** means evidence is supplied but no proof is claimed.

This separation matters. A finite sample cannot prove reachability unless it
also supplies a replayable witness; a capped simulation cannot prove
termination; and absence from a web search cannot prove historical novelty.

---

## 2. Cultural scope and prior work

### 2.1 What the name *Soro* establishes—and what it does not

Nsimbi's 1970 survey lists *soro* as the name of the board or game among the
Alur, Lugbara, Madi, and Kakwa, alongside *omweso* in Luganda and related names
elsewhere in Uganda. This establishes the name's use, not the identity of all
rules played under it. Nsimbi explicitly gives detailed rules for Buganda
Omweso rather than for a Lugbara variant.

Townshend's survey of mancala games in Zaire, Rwanda, and Burundi documents
multiple Lugbara games and terminologies, including Baruma, Otu, and *mbili*,
and notes Nsimbi's use of *Soro* for Ugandan Lugbara. The described starting
arrays and captures vary. That evidence warns against treating a game name as
a globally unique ruleset.

The rules analysed below came to the software project through three
hand-recorded reference runs and were encoded independently in two game
engines. The manuscript currently lacks the field metadata required for a
strong ethnographic claim: informant identities or anonymized descriptors,
location, date, language of elicitation, variation among players, scans or
transcriptions of the complete field notes, and consent for publication.

**Publication dependency.** Before journal submission, the authors should
archive the primary rule evidence (subject to consent), document its provenance,
and ask knowledgeable Lugbara players how they adjudicate a relay that does not
end and a board position that repeats. Until then, “the specified Soro
ruleset” is more accurate than “the rules of Soro.”

### 2.2 Mathematics of mancala and perpetual sowing

Erickson placed sowing games explicitly within combinatorial game theory.
Broline and Loeb analysed Ayo endgames through Tchoukaillon and obtained the
well-known \(n^2/\pi\) asymptotic. De Voogt and later Donkers, Uiterwijk, and
de Voogt surveyed structural and computational questions across mancala
variants.

The closest antecedents to this paper are the latter authors' treatment of
perpetual sowing and Kronenburg, Donkers, and de Voogt's “Never-Ending Moves
in Bao.” That work already supplies:

- the finite composition space for a fixed number of counters;
- the use of an extended state recording the pit to be played;
- periodicity of an infinite relay;
- simple perpetual classes, including a triangular family;
- large-period Omweso examples and the Mayer sufficient test; and
- an actual Bao position with a never-ending move, followed by discussion of
  rule amendments.

Our odd family is the \(g=1\) case of the reported triangular construction,
after rotation. The even family in Theorem 5 was not found in the sources
reviewed for this paper, but that is a scoped literature statement rather than
an absolute novelty claim.

---

## 3. The specified Soro ruleset

### 3.1 Board and ownership

The board has four rows \(A,B,C,D\) and eight columns. Black owns \(A,B\);
White owns \(C,D\). Rows \(B,C\) are inner rows and \(A,D\) are outer rows.
The initial board contains two counters in every pit, hence 64 counters.
White moves first.

Each player sows only through that player's own 16 pits:

\[
T_{\mathrm{Black}}
=(B_1,B_2,\ldots,B_8,A_8,A_7,\ldots,A_1),
\]

\[
T_{\mathrm{White}}
=(C_8,C_7,\ldots,C_1,D_1,D_2,\ldots,D_8).
\]

The tracks are disjoint. Counters cross from one player's material account to
the other's capture basket only through capture; they are never sown into the
opponent's pits.

### 3.2 Ordinary relay

For the mathematical core, identify a track with the cyclic group
\(\mathbb Z_n\). A configuration is
\(c=(c_0,\ldots,c_{n-1})\in\mathbb Z_{\geq0}^n\), and its mass is
\(|c|=\sum_i c_i=N\).

An **extended relay state** is \((c,p)\), where \(p\) is the pit to be lifted.
Let \(m=c_p>0\). One lap:

1. sets \(c_p\leftarrow0\);
2. deposits one counter into \(p+1,p+2,\ldots,p+m\), with indices modulo
   \(n\); and
3. sets the next current pit to \(q=p+m\pmod n\).

If the resulting \(c_q\geq2\), the pit \(q\) is lifted and another lap begins.
If the resulting \(c_q=1\), the move stops.

This definition includes the lifted pit when a hand makes a full circuit. It
also corrects a common but unsafe paraphrase. “The final counter lands in a pit
that was already occupied” is equivalent to continuation only when
\(m<n\). If \(m\geq n\), the landing pit may have received an earlier counter
during the same lap.

Write \(m=an+r\) with \(0\leq r<n\), and let
\([P]\) be 1 when proposition \(P\) is true and 0 otherwise. If
\(d_i=(i-p)\bmod n\in\{0,\ldots,n-1\}\), then the post-lap configuration is

\[
(S_pc)_i
=c_i-m[i=p]+a+[1\leq d_i\leq r],
\tag{1}
\]

and the landing pit is \(q=p+r\pmod n\). Equation (1) gives a constant-time
implementation per pit rather than per counter, although the reference
verifier uses literal sowing for transparency.

### 3.3 Legal starts, opening move, and capture

On a player's first move, only that player's inner row is eligible. An
original pair is split, one counter to each adjacent track pit; the pit on the
player's left is then lifted and ordinary relay begins. On later moves either
owned row is eligible.

A one-counter pit is locked while any eligible pit contains at least two
counters. When all eligible occupied pits are singletons, any occupied pit may
be chosen.

If a completed move stops in the mover's inner row at column \(j\), the
opponent's inner pit at column \(j\) is the **gate**. If that gate is occupied,
both opponent pits in the column are captured and removed from the board. If
the gate is empty, the outer pit behind it is protected. A move stopping in an
outer row does not capture.

The game ends when the player to move has no counters in either owned row, or
when a player resigns. The supplied rules contain no express perpetual-move or
position-repetition clause.

---

## 4. Relay dynamics on a finite state space

### Proposition 1 (Mass conservation)

An ordinary relay lap preserves \(N=|c|\).

**Proof.** Exactly \(m\) counters are removed from \(p\), and exactly \(m\)
counters are deposited. \(\square\)

### Theorem 2 (Halting-periodic dichotomy and decision bound)

Every ordinary relay either stops after finitely many laps or eventually
repeats an extended state. Consequently, termination is decidable by exact
state-repetition detection.

After the first continued lap, every current pit contains at least two
counters. The number of possible continuing extended states is at most

\[
M(n,N)=n\binom{N+n-3}{n-1}
\quad(N\geq2).
\tag{2}
\]

Thus a relay must stop or repeat within one initial state plus \(M(n,N)\)
continuing states.

**Proof.** Proposition 1 confines the orbit to a finite set. A deterministic
map on a finite set either reaches a stopping state or repeats; after a repeated
extended state its future is periodic. For a fixed current pit \(p\), requiring
\(c_p\geq2\) and substituting \(c'_p=c_p-2\) leaves a weak composition of
\(N-2\) into \(n\) parts, counted by
\(\binom{N+n-3}{n-1}\). Multiply by \(n\). \(\square\)

For a Soro track, \(n=16\) and \(N\leq32\), so (2) gives the very loose
worst-case bound

\[
16\binom{45}{15}=5{,}517{,}878{,}809{,}344.
\]

This number explains why a hardcoded lap cap is not a proof of termination.
Floyd's or Brent's algorithm gives constant-memory cycle detection; a hash set
gives the first repeated state directly but may use linear memory.

### Definition 1 (Period)

If \((c_t,p_t)\) first returns to itself after \(L>0\) laps, \(L\) is the
**period**. A relay that never stops is **perpetual**.

### Proposition 3 (Two modular obstructions)

Let \(m_t=c_t(p_t)\) be the hand size in a period-\(L\) relay. Then

\[
\sum_{t=0}^{L-1}m_t\equiv0\pmod n,
\tag{3}
\]

and

\[
\sum_{t=0}^{L-1}\frac{m_t(m_t+1)}2\equiv0\pmod n.
\tag{4}
\]

**Proof.** Since \(p_{t+1}=p_t+m_t\pmod n\), returning to \(p_0\) gives
(3). Define the cyclic first moment
\(B(c)=\sum_{i=0}^{n-1}i\,c_i\pmod n\). During a lap of size \(m\), the
successive counters advance \(1,2,\ldots,m\) positions, so
\(B(S_pc)-B(c)\equiv m(m+1)/2\pmod n\). Summing around a period gives
(4). \(\square\)

These congruences are necessary, not sufficient. They are useful as quick
filters and as checks on computed cycle certificates.

### 4.1 Rotational symmetry

Let \(\rho_s\) rotate pit labels by \(s\). Relay sowing is equivariant:
rotating both the configuration and the current pit rotates every later state
by the same amount. Exhaustive search may therefore fix the current pit at
0 and enumerate only configurations with \(c_0>0\).

---

## 5. Two exact perpetual families

We write concatenation exponentially: \((0,1)^k\) means \(k\) copies of the
pair \(0,1\).

### Theorem 4 (Odd travelling double)

For \(n=2k+1\), \(k\geq0\), let

\[
O_{2k+1}=((0,1)^k,2),
\]

with the pit containing 2 current. The relay is perpetual with exact period
\(2k+1=n\).

**Proof.** The next pit after the current 2 is empty and the following pit
contains 1. Sowing the 2 makes the first pit a singleton and the second pit a
new double. The entire extended state is therefore rotated forward by two
pits after each lap. The unique double marks the state, and rotation by two
has order \(n/\gcd(n,2)=n\) because \(n\) is odd. \(\square\)

This family is, up to rotation, the \(g=1\) instance of the triangular class
reported in the earlier perpetual-sowing literature.

### Theorem 5 (Even travelling defect)

For \(n=2k\), \(k\geq1\), let

\[
E_{2k}=((0,1)^{k-1},3,1),
\]

with the pit containing 3 current. The relay is perpetual with exact period

\[
k(2k)=2k^2=\frac{n^2}{2}.
\]

**Proof.** Label the current 3 as pit \(2k-2\). Its first lap deposits into
pits \(2k-1,0,1\). The landing pit 1 becomes a double. There follow
\(k-1\) laps of size 2, with current pits

\[
1,3,5,\ldots,2k-3.
\]

Each such lap fills the intervening even pit and turns the next odd singleton
into a double. On the last size-2 lap, the landing pit \(2k-1\), which already
received a counter from the size-3 lap, becomes a 3. After exactly \(k\) laps,
the complete extended state is \(E_{2k}\) rotated forward by one pit.

The lap-size word of a block is \(3,2^{k-1}\). At non-boundary phases the
current pit contains 2; at a boundary it contains the unique 3. Hence any
return must occur after a whole number of \(k\)-lap blocks. After \(b\)
blocks the state is rotated by \(b\), and the unique 3 rules out a nontrivial
rotational stabilizer. Exactly \(2k\) blocks are required. The period is
\(k\cdot2k=2k^2\). For \(k=1\), the block contains only the size-3 lap and
the same rotation argument gives period 2. \(\square\)

### Corollary 5.1 (A 16-pit witness)

For a Soro track,

\[
E_{16}=(0,1,0,1,0,1,0,1,0,1,0,1,0,1,3,1)
\]

is perpetual from the 3-pit and has period 128. It contains 11 counters.

---

## 6. Minimum mass and uniqueness through 16 pits

Let \(\mu(n)\) be the least mass \(N\) for which some extended \(n\)-pit
state is perpetual.

### 6.1 Exact search

For each \(n\), rotational symmetry fixes the current pit at 0. For each mass
\(N\), the verifier enumerates every weak composition with \(c_0>0\). It
simulates the exact relay until either the landing pit contains one counter or
an extended state repeats. There is no lap cap. At the proposed minimum it
also enumerates all configurations and constructs a canonical signature under
phase and rotation.

For a fixed \(n,N\), the normalized search contains

\[
\binom{N+n-2}{n-1}
\]

configurations. The source is `research/certify-analysis.mjs`.

### Theorem 6 (Computer-assisted minimum and uniqueness)

For every \(1\leq n\leq16\),

\[
\mu(n)=
\begin{cases}
(n+3)/2,& n\text{ odd},\\[2mm]
n/2+3,& n\text{ even}.
\end{cases}
\tag{5}
\]

At mass \(\mu(n)\), there is exactly one perpetual orbit up to rotation and
phase. Its period is \(n\) for odd \(n\) and \(n^2/2\) for even \(n\).

| \(n\) | \(\mu(n)\) | states below \(\mu(n)\) | normalized perpetual states at \(\mu(n)\) | period | rotation/phase classes |
|---:|---:|---:|---:|---:|---:|
| 1 | 2 | 1 | 1 | 1 | 1 |
| 2 | 4 | 6 | 1 | 2 | 1 |
| 3 | 3 | 4 | 1 | 3 | 1 |
| 4 | 5 | 35 | 2 | 8 | 1 |
| 5 | 4 | 21 | 1 | 5 | 1 |
| 6 | 6 | 210 | 3 | 18 | 1 |
| 7 | 5 | 120 | 1 | 7 | 1 |
| 8 | 7 | 1,287 | 4 | 32 | 1 |
| 9 | 6 | 715 | 1 | 9 | 1 |
| 10 | 8 | 8,008 | 5 | 50 | 1 |
| 11 | 7 | 4,368 | 1 | 11 | 1 |
| 12 | 9 | 50,388 | 6 | 72 | 1 |
| 13 | 8 | 27,132 | 1 | 13 | 1 |
| 14 | 10 | 319,770 | 7 | 98 | 1 |
| 15 | 9 | 170,544 | 1 | 15 | 1 |
| 16 | 11 | 2,042,975 | 8 | 128 | 1 |

**Proof.** Theorems 4 and 5 provide a witness at the value in (5). The exact
enumeration finds no perpetual state at any lower mass. At the minimum, the
canonical signatures of all perpetual normalized states form a singleton for
each \(n\). The full counts and witnesses are emitted by the verifier.
\(\square\)

For \(n=16\), the search additionally examined all 3,268,760 normalized
configurations of mass 11. Exactly eight were perpetual, all with period 128;
they are the eight normalized phases of the single even-family orbit. Among
lower-mass states, the longest terminating relay took 17 laps and 34 individual
drops. Among mass-11 states that terminate, the maximum was 24 laps.

### Conjecture 1 (General minimum and uniqueness)

Equation (5) and uniqueness up to rotation and phase hold for every
\(n\geq1\).

The construction half is proved. The missing part is a general lower bound
and classification of equality. A promising route is to encode a periodic
relay by its circular word of hand sizes and combine local conservation at
each pit with the congruences (3)–(4).

---

## 7. Legal reachability

An abstract 16-pit cycle is relevant to Soro only if the full rules permit the
position and the starting pit.

### Theorem 7 (Four-ply reachable perpetual option)

From the initial board, the legal move prefix

\[
\mathrm{C2},\ \mathrm{B8},\ \mathrm{D2},\ \mathrm{B5}
\tag{6}
\]

reaches the following position with White to move:

| row | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
|:---:|---:|---:|---:|---:|---:|---:|---:|---:|
| A | 3 | 0 | 4 | 4 | 1 | 0 | 4 | 1 |
| B | 0 | 1 | 3 | 0 | 1 | 4 | 1 | 1 |
| C | 0 | 1 | 4 | 3 | 0 | 3 | 0 | 1 |
| D | 3 | 0 | 1 | 4 | 0 | 1 | 0 | 4 |

White's legal move \(\mathrm{D4}\) is perpetual with period 2,398.

**Proof.** Replaying (6) through the rules gives the displayed board and clears
both opening flags. White's track is

\[
(1,0,3,0,3,4,1,0,3,0,1,4,0,1,0,4).
\]

\(\mathrm{D4}\) is index 11 and contains 4, so it is legal under the
multiple-counter priority rule. Exact extended-state detection returns to the
initial relay state after 2,398 laps with no preperiod. The certificate is
replayed and rechecked by `research/certify-analysis.mjs`. \(\square\)

This witness is stronger than an endgame construction: White still has 25
counters, and it appears after only four completed moves.

### 7.1 A scoped Monte Carlo experiment

The experiment uses 2,000 deterministic pseudorandom seeds and a limit of 200
plies per trajectory. At each post-opening position it tests every legal
ordinary move with exact cycle detection. To allow exploration to continue, it
then chooses uniformly among the **terminating** legal moves. It is therefore
not uniform over complete games, and it is not a model of expert play.

| quantity | result |
|:--|--:|
| trajectories | 2,000 |
| positions visited | 213,893 |
| ordinary legal moves tested | 654,731 |
| perpetual legal moves | 109 (0.01665%) |
| trajectories encountering at least one perpetual option | 97 (4.85%) |
| Wilson 95% interval for trajectory hit rate | 3.99%–5.88% |
| earliest hit | after 4 completed moves |
| sampled positions with no terminating legal move | 0 |

The earlier draft reported 94 trajectories and 106 moves because its detector
declared a relay terminating after a 3,000-lap cutoff. Exact repetition
detection finds three additional trajectory hits and three additional
perpetual moves. This correction illustrates why cutoffs must not be used as
mathematical termination tests.

### Conjecture 2 (Escape)

Every legally reachable Soro position with at least one legal start has at
least one terminating legal move.

The sample found no counterexample, but 213,893 positions are negligible
relative to the ambient state space. A proof or explicit counterexample is
needed before a rule can safely define perpetual moves as simply illegal.

---

## 8. The whole game is loopy

Removing perpetual single moves does not by itself guarantee that a game ends.
Captures make total on-board material non-increasing, but any interval without
a capture evolves inside a finite constant-material state graph and may contain
a directed cycle.

### Theorem 8 (Reachable 22-move game cycle)

A legally reachable state has Black to move, both opening flags cleared,
capture baskets \((30,30)\), and board

| row | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
|:---:|---:|---:|---:|---:|---:|---:|---:|---:|
| A | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| B | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| C | 0 | 1 | 0 | 0 | 1 | 0 | 0 | 0 |
| D | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |

From this state, the following 22 legal moves return to the identical board,
side to move, opening flags, and baskets:

\[
\begin{aligned}
&\mathrm{A1},\mathrm{C5},\mathrm{B2},\mathrm{C4},
\mathrm{B4},\mathrm{C3},\mathrm{B6},\mathrm{C1},\\
&\mathrm{A8},\mathrm{D2},\mathrm{A7},\mathrm{D4},
\mathrm{B8},\mathrm{D6},\mathrm{A8},\mathrm{D8},\\
&\mathrm{A7},\mathrm{C7},\mathrm{A5},\mathrm{C4},
\mathrm{A3},\mathrm{C3}.
\end{aligned}
\tag{7}
\]

No move in (7) captures. Repeating (7) gives an infinite legal play.

**Proof.** The accompanying verifier first replays a 243-move prefix from the
initial board to the displayed state. It then verifies each move in (7), the
absence of capture, and exact equality after the final move. A breadth-first
search of 3,675 states shows that 22 is the shortest returning no-capture
cycle from this particular state. Since capture strictly decreases board
material, any returning cycle from the state must be no-capture. \(\square\)

The theorem should be read precisely: the directed state graph is finite, but
legal play is not guaranteed to have finite duration. In combinatorial-game
language the rules define a loopy game, not a short game.

---

## 9. Ambient state spaces

### Proposition 9 (Board-only state bound)

The number of nonnegative 32-pit arrays containing at most 64 counters is

\[
\sum_{k=0}^{64}\binom{k+31}{31}
=\binom{96}{32}
=29{,}701{,}747{,}773{,}016{,}666{,}409{,}906{,}415.
\tag{8}
\]

Including side to move and two opening flags gives the upper bound

\[
8\binom{96}{32}
=237{,}613{,}982{,}184{,}133{,}331{,}279{,}251{,}320.
\tag{9}
\]

**Proof.** Stars and bars followed by the hockey-stick identity; then multiply
by \(2\cdot2^2\). \(\square\)

These are ambient counts, not reachability counts.

### Proposition 10 (Capture-accounting state bound)

If the two capture baskets are included and all 64 counters are assigned among
32 pits and two baskets, the ambient material state count is

\[
\binom{97}{33}
=87{,}305{,}137{,}393{,}412{,}625{,}507{,}906{,}735.
\tag{10}
\]

With side and opening flags:

\[
8\binom{97}{33}
=698{,}441{,}099{,}147{,}301{,}004{,}063{,}253{,}880.
\tag{11}
\]

**Proof.** Apply stars and bars to 34 locations with total mass exactly 64.
\(\square\)

For future play under the elimination rule, basket counts do not alter legal
moves. They do matter to a full accounting state, a displayed match record,
or any settlement rule based on captured material.

---

## 10. Structural consequences

### 10.1 Empty inner pits as gates

The gate rule gives an empty inner pit a dual role. It contains no material,
but it immunizes the outer pit behind it against capture. This creates a
strategic tension absent from a simple material count:

- an occupied inner pit can enable the player to attack from that row;
- the same occupation opens the column to the opponent; and
- emptying the gate may preserve outer material at the price of reducing
  immediate mobility.

This is a promising subject for retrograde analysis on reduced boards. The
present paper does not claim that the gate mechanism is unique among all
mancala games; that would require a substantially broader ethnographic review.

### 10.2 Disjoint tracks and coupled captures

During sowing, the two 16-pit systems are dynamically independent. They couple
only at move completion through capture and at the game level through turn
alternation. This suggests a decomposition:

1. solve or classify the one-track relay map;
2. annotate stopping states by landing row and column;
3. treat capture as a coupling operator between two track states.

The perpetual-move analysis is almost entirely in layer 1. The 22-move game
cycle uses all three layers but avoids the coupling operator along the cycle.

---

## 11. Completing the rules

Mathematics can identify where the rules are partial; it cannot decide which
adjudication is culturally or normatively correct.

### 11.1 Perpetual moves

Plausible conventions include:

1. **Illegal-move convention.** A starting pit whose relay is perpetual may
   not be chosen.
2. **Mover-loss convention.** Beginning a perpetual relay loses the game or
   the move.
3. **Draw or annulment convention.** A proven perpetual relay ends the game
   without a winner.
4. **Clock convention.** A move not completed within a tournament time limit
   receives a prescribed adjudication.

Related mancala traditions and tournament descriptions have used more than one
of these approaches. The choice should be established with players before it
is imposed by software.

The illegal-move convention is mathematically clean only if Conjecture 2 is
resolved or the no-terminating-move case is separately specified.

### 11.2 Repetition between moves

Theorem 8 requires a second clause. Options include threefold repetition,
automatic draw after a fixed number of no-capture moves, or a tournament
adjudication. A staked implementation must also say what a draw does to stakes.

Position identity should include at least:

- all 32 pit counts;
- the side to move;
- both opening flags; and
- basket counts if they affect settlement or the recorded state.

### 11.3 Software semantics

A safety limit is an engineering guard, not a game rule. If an implementation
stops after 4,096 laps, it must either:

- have already proved a repeated extended state;
- state that 4,096 is an explicit adjudication threshold; or
- return “undetermined” rather than silently completing the move.

For the fixed 16-pit board, exact hash-based detection is straightforward for
ordinary positions, although the theoretical worst-case bound is large.
Production code should record a cycle certificate: first repeated extended
state, preperiod, period, and total drops.

---

## 12. Open problems

1. **General minimum.** Prove or refute Conjecture 1.
2. **Equality classification.** Prove that the odd and even constructions are
   the only minimum-mass cycles up to rotation and phase.
3. **Escape.** Prove or refute Conjecture 2.
4. **All perpetual states.** Classify periodic orbits for fixed \((n,N)\),
   not only the minimum layer.
5. **Density.** Determine the proportion of extended configurations that are
   perpetual as \(N\), \(n\), or both grow.
6. **Period spectrum.** Which integers occur as periods? How large can the
   period be for fixed \((n,N)\)?
7. **Decision complexity.** With \(n\) and pit counts encoded as input, locate
   relay termination in the standard complexity classes and separate unary
   from binary encodings.
8. **Reachability.** Find the earliest legal perpetual option from the initial
   Soro board, or prove the four-ply certificate optimal.
9. **Shortest game loop.** Find the shortest reachable between-move cycle from
   the initial board under a completed perpetual-move rule.
10. **Game-theoretic value.** Determine the value of the initial position only
    after perpetual-move and repetition conventions are fixed.
11. **Gate strategy.** Characterize when deliberately emptying an inner gate
    is optimal.
12. **Ethnographic adjudication.** Document how Lugbara and neighbouring
    players identify and resolve exceptionally long or perpetual relays.

---

## 13. Conclusion

The specified Soro ruleset contains two distinct sources of non-termination.
Within a move, relay sowing can be perpetual. Between moves, the game graph has
reachable directed cycles. Neither phenomenon is a defect in a traditional
practice; both are signs that a verbal ruleset and a total formal specification
serve different purposes.

The mathematical picture is sharper than the initial draft suggested.
Perpetual sowing has important prior art in Bao and Omweso, so the contribution
must be positioned comparatively. Within that corrected frame, the results are
strong: an exact even family with period \(n^2/2\), minimum mass and uniqueness
through the actual 16-pit track, a four-ply reachable period-2,398 option, and a
reachable 22-move whole-game loop.

The next decisive step is twofold. Mathematically, prove the general minimum
and escape conjectures. Ethnographically, establish the provenance and
adjudication of the rules with players whose practice the name Soro invokes.

---

## Appendix A. Reproducibility protocol

Use Node.js 22.5 or later from the repository root:

```text
node research/certify-analysis.mjs
```

The script emits one JSON object containing:

- exact minimum-mass searches for \(1\leq n\leq16\);
- complete enumeration of the minimum layer and cycle-class signatures;
- family checks through \(n=128\);
- the four-ply legal reachability certificate and Monte Carlo totals;
- the reachable game-repetition prefix and 22-move cycle; and
- state-space calculations.

The ordinary relay verifier is independent of the interface move planner. Legal
reachability is replayed through `app/game-engine.ts`; a second implementation
in `app/engine/position.ts` is cross-checked against it in
`tests/soro-position.test.ts`.

Recommended verification commands:

```text
node --test "tests/**/*.test.ts"
node research/certify-analysis.mjs
```

No exhaustive claim in this paper depends on a lap cutoff.

---

## References

Broline, D. M., and D. E. Loeb. 1995. “The Combinatorics of Mancala-Type
Games: Ayo, Tchoukaillon, and \(1/\pi\).” *UMAP Journal* 16(1): 21–36.
[arXiv:math/9502225](https://arxiv.org/abs/math/9502225).

de Voogt, A. J. 1997. *Mancala Board Games*. London: British Museum Press.
ISBN 978-0-7141-2536-7.

Donkers, H. H. L. M., J. W. H. M. Uiterwijk, and A. J. de Voogt. 2002.
“Mancala Games—Topics in Artificial Intelligence and Mathematics.” In
*Step by Step: Proceedings of the 4th Colloquium Board Games in Academia*,
edited by J. Retschitzki and R. Haddad-Zubel, 133–146. Fribourg: Editions
Universitaires.
[Maastricht University record](https://cris.maastrichtuniversity.nl/en/publications/mancala-games-topics-in-artificial-intelligence-and-mathematics/).

Erickson, J. 1996. “Sowing Games.” In *Games of No Chance*, edited by
R. J. Nowakowski, 287–298. MSRI Publications 29. Cambridge University Press.
[MSRI PDF](https://library.slmath.org/books/Book29/files/ericsowing.pdf).

Kronenburg, T., H. H. L. M. Donkers, and A. J. de Voogt. 2006.
“Never-Ending Moves in Bao.” *ICGA Journal* 29(2): 74–78.
[https://doi.org/10.3233/ICG-2006-29204](https://doi.org/10.3233/ICG-2006-29204).

Nsimbi, M. B. 1970. *Omweso, a Game People Play in Uganda*. UCLA African
Studies Center, Occasional Paper 6.
[eScholarship permalink](https://escholarship.org/uc/item/2th8b363).

Townshend, P. 1977. *Les jeux de mankala au Zaïre, au Rwanda et au Burundi*.
Les Cahiers du CEDAF 3/1977.
[Digital scan](https://urem.ulb.ac.be/IMG/pdf/1582-pdf-mancala_zaire_townshend_cedaf_1977.pdf).

Wernham, B. 2001. “Omweso: The Royal Mancala Game of Uganda.” Paper
presented at the Fifth Board Game Studies Colloquium, Barcelona, 21–25 April.

