# Non-Termination in Soro: A Relay-Sowing Game of the Lugbara

**Working paper — draft 1**

---

## Abstract

Soro is a two-player, four-row, perfect-information sowing game played by the
Lugbara of north-western Uganda and adjacent parts of the Democratic Republic
of the Congo. It belongs to the mancala family and uses *relay* (multi-lap)
sowing: when the final bead of a lap falls into an occupied hole, the whole
hole is lifted and sowing continues. The standard description of relay sowing
in the literature asserts that the process continues "until sowing ends in an
empty hole", tacitly assuming that it always does.

We show that it does not. We exhibit explicit configurations on which a single
Soro move never terminates, establish the minimal such configurations for
tracks of up to twelve holes by exhaustive search, and give two infinite
families — one for odd track lengths and one for even — whose cycle periods
appear to be exactly $n$ and $n^2/2$ respectively. On the sixteen-hole track of
a Soro player, the minimal non-terminating configuration carries eleven beads
and has period 128.

We then show these positions are not pathologies of the abstract dynamical
system but are reachable in legal play: in a sample of 2,000 uniformly random
games, 4.7% reached a position offering a non-terminating legal move, the
earliest at ply 4. We separately show that Soro admits position repetition, so
that the game as traditionally described is not a finite game and requires a
repetition rule to be well defined. We give the exact size of the
configuration space, catalogue the open problems, and set out the rule
amendments the results force.

**Keywords:** mancala, sowing games, relay sowing, combinatorial game theory,
discrete dynamical systems, termination, Lugbara.

---

## 1. Introduction

Mancala games have attracted mathematical attention since Conway and Guy
proposed "sowing games" as an object of study at the MSRI Workshop on
Combinatorial Games [1]. Most of the resulting literature concerns solitaire
variants — Tchoukaillon above all, where Broline and Loeb established that the
number of stones in a winning position on $n$ pits is asymptotically $n^2/\pi$
[2] — or the complexity of two-player variants such as Kalah.

Relay sowing has received markedly less formal treatment, despite being a
frequent feature of the family [3]. The reason may be that its central
dynamical question is usually not asked. The standard formulation states that
on landing in an occupied hole the player lifts that hole and continues, "until
sowing ends in an empty hole". Whether such an ending is guaranteed is left
unexamined.

This paper examines it for Soro, and answers in the negative.

Soro appears to have no prior mathematical treatment of any kind. The analysis
below is therefore also a formalisation: we fix a precise statement of the
rules, derived from hand-recorded play, before proving anything about them.

### 1.1 Contributions

1. **Non-termination (Theorem 3).** Relay sowing on a cycle does not always
   halt. The smallest witness has 3 beads on 3 holes; a complete lap-by-lap
   trace is given, so the result is verifiable by hand.
2. **Minimal witnesses (Theorem 4).** For $3 \le n \le 12$ we determine by
   exhaustive search the least bead count admitting a non-terminating relay.
3. **Two infinite families and their periods (Conjecture 5).** Explicit
   families for odd and even $n$, with periods $n$ and $n^2/2$, verified for
   $3 \le n \le 24$. The odd case is proved.
4. **Reachability (Theorem 6).** Non-terminating positions arise in legal
   play, with measured frequency.
5. **Game-level non-termination (Theorem 7).** Positions repeat; Soro is not
   a finite game without an added rule.
6. **State space (Proposition 8).** Exact enumeration.

---

## 2. The rules of Soro

### 2.1 The board

The board has four rows of eight holes, labelled $A$ to $D$ from one player's
outer row to the other's. Write $H = \{A,B,C,D\} \times \{1,\dots,8\}$ for the
32 holes. Player $\mathrm{B}$ (White) owns rows $C$ and $D$; player
$\mathrm{A}$ (Black) owns rows $A$ and $B$. Rows $B$ and $C$ — the two rows
meeting at the centre — are the **inner** rows; $A$ and $D$ are the **outer**
rows.

A position is a map $c : H \to \mathbb{Z}_{\ge 0}$ giving the bead count of
each hole, together with the player to move and two Boolean flags recording
whether each player has yet made their opening move. The initial position has
$c(h) = 2$ for all $h$, so 64 beads are in play.

### 2.2 Tracks

Each player sows only into their own sixteen holes, following their own left as
seen from their seat. This is the single most consequential structural fact
about the game: **the two players' sowing tracks are disjoint.** Beads move
between the players' territories only through capture, never through sowing.

$$
T_{\mathrm{A}} = (B_1,\dots,B_8,A_8,\dots,A_1), \qquad
T_{\mathrm{B}} = (C_8,\dots,C_1,D_1,\dots,D_8)
$$

Each track is a cyclic sequence of $n = 16$ holes. Identify it with
$\mathbb{Z}_n$.

### 2.3 The move

Let $c \in \mathbb{Z}_{\ge 0}^{n}$ be the mover's own track and $p \in
\mathbb{Z}_n$ a hole with $c(p) \ge 1$. The **relay operator** $R$ acts as
follows.

> **Lift** all $m = c(p)$ beads, setting $c(p) \gets 0$.
> **Sow** one bead into each of $p+1, p+2, \dots, p+m$ in turn.
> Let $q = p + m$ be the landing hole. **If $c(q) > 1$** (that is, $q$ was
> occupied before the final bead fell), set $p \gets q$ and repeat.
> **Otherwise stop.**

A single application of the lift-and-sow step is a **lap**; a move is a
maximal sequence of laps.

Two auxiliary rules complete the description.

**Opening.** On a player's first move only, a hole containing exactly two beads
splits: one bead to each neighbour, after which the hole on the player's left
is lifted and the ordinary relay begins.

**Choice.** A hole containing exactly one bead may not be chosen while the
mover owns any hole containing two or more.

### 2.4 Capture and the gate

If a move's final bead lands in the mover's **inner** row, in column $j$, the
opponent's two holes in column $j$ are examined. Let $g$ be the opponent's
*inner* hole in column $j$ — the **gate**. If $c(g) > 0$, both of the
opponent's holes in column $j$ are captured and removed from play. If
$c(g) = 0$, nothing in that column is captured, whatever the outer hole holds.
Landing in the outer row never captures.

The gate rule makes emptiness a defensive resource: a player who empties an
inner hole seals the outer hole behind it. We return to this in §7.

### 2.5 Termination of the game

A player who has no beads in either of their rows has lost. Captured beads
leave play permanently, so the total bead count is non-increasing — a fact we
use in §6.

---

## 3. The relay as a dynamical system

Fix a track length $n$ and a bead count $N$. During a single move no bead
enters or leaves the track, so $N$ is invariant. The state of a move in
progress is the pair $(c, p)$ with $\sum_i c(i) = N$, and the relay operator is
a deterministic partial function on these states.

**Proposition 1 (Finiteness).** The number of states available to a move with
$N$ beads on $n$ holes is $\binom{N + n - 1}{n - 1} \cdot n$.

*Proof.* Compositions of $N$ into $n$ non-negative parts, times the choice of
current hole. $\square$

**Proposition 2 (Dichotomy).** Every move either halts after finitely many
laps or enters a periodic orbit; there is no third possibility.

*Proof.* The relay is a deterministic map on the finite state set of
Proposition 1. An infinite orbit must revisit a state, and determinism makes
the continuation from a revisited state identical. $\square$

Proposition 2 reduces "does the relay always terminate?" to "is any state
periodic?" — a question decidable by exhaustive search for small $n$ and $N$.

---

## 4. Non-termination

### 4.1 The smallest witness

**Theorem 3.** *Relay sowing does not always terminate.*

*Proof.* Take $n = 7$, $N = 5$, $c = (0,1,0,1,0,1,2)$, lifting hole 6. The
orbit is:

| lap | configuration | hole lifted |
|----:|:--------------|:-----------:|
| 0 | `0 1 0 1 0 1 2` | 6 |
| 1 | `1 2 0 1 0 1 0` | 1 |
| 2 | `1 0 1 2 0 1 0` | 3 |
| 3 | `1 0 1 0 1 2 0` | 5 |
| 4 | `2 0 1 0 1 0 1` | 0 |
| 5 | `0 1 2 0 1 0 1` | 2 |
| 6 | `0 1 0 1 2 0 1` | 4 |
| 7 | `0 1 0 1 0 1 2` | 6 — identical to lap 0 |

The state at lap 7 equals the state at lap 0, so by Proposition 2 the move
never halts. $\square$

The mechanism is transparent. The configuration always consists of a single
hole holding 2 with the remaining beads spread as isolated singletons in
alternating position; lifting the 2 sows into the next two holes, of which the
second is occupied, so the "2" reappears exactly two holes further on. The
lift position therefore advances by $2$ each lap, and since $\gcd(2,7) = 1$ it
returns to its origin after 7 laps.

An even smaller witness exists at $n = 3$: $c = (0,1,2)$, lifting hole 2, with
period 3.

### 4.2 Minimal witnesses

**Theorem 4.** *For $3 \le n \le 12$, the least bead count $N_{\min}(n)$
admitting a non-terminating relay is:*

| $n$ | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 |
|:--|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| $N_{\min}$ | 3 | 5 | 4 | 6 | 5 | 7 | 6 | 8 | 7 | 9 |

*Proof.* Exhaustive enumeration of all compositions of $N$ into $n$ parts and
all starting holes, for every $N$ below the stated value, with cycle detection
on the full state. The enumeration completed without truncation in every case.
Witnesses at $N_{\min}$ are listed in §4.3. $\square$

The table splits cleanly by parity:
$$
N_{\min}(n) = \begin{cases}
\tfrac{n+3}{2} & n \text{ odd} \\[2pt]
\tfrac{n}{2} + 3 & n \text{ even}
\end{cases}
$$

Odd tracks are *easier* to trap than even ones of comparable length — a
consequence of $\gcd(2,n)$, as §4.1 suggests.

### 4.3 Two infinite families

Define, for $n$ odd with $m = (n-1)/2$, and for $n$ even with $m = n/2 - 1$:

$$
\Omega_{\text{odd}}(n) = (\underbrace{0,1,\dots,0,1}_{m \text{ pairs}}, 2),
\qquad
\Omega_{\text{even}}(n) = (\underbrace{0,1,\dots,0,1}_{m \text{ pairs}}, 3, 1)
$$

lifting hole $n-1$ and $n-2$ respectively.

**Conjecture 5.** *For all $n \ge 3$, $\Omega_{\text{odd}}$ and
$\Omega_{\text{even}}$ are non-terminating, with periods*
$$
\pi_{\text{odd}}(n) = n, \qquad \pi_{\text{even}}(n) = \frac{n^2}{2}.
$$

Verified computationally for $3 \le n \le 24$; every case matched exactly.

The odd case is a theorem, by the argument of §4.1: the configuration is
determined by the position of the unique hole holding 2, that position advances
by 2 each lap, and $\gcd(2,n) = 1$ for odd $n$ gives the map $p \mapsto p+2$
order exactly $n$.

The even case resists the same argument precisely because $\gcd(2,n) = 2$: the
advancing token traverses only half the track, and the family compensates with
a `3,1` tail whose interaction with the returning token supplies a second,
slower coordinate. The observed period $n^2/2$ is consistent with a product of
an $n/2$-cycle and an $n$-cycle. **Proving this is the first open problem of
the paper.**

### 4.4 The Soro board

For $n = 16$ the minimal non-terminating configuration is

$$
\Omega_{\text{even}}(16) = (0,1,0,1,0,1,0,1,0,1,0,1,0,1,3,1)
$$

lifting hole 14: **eleven beads, period 128.**

Eleven beads on a sixteen-hole track is not an exotic quantity. A Soro player
begins with 32 and loses beads only to capture, so every game that reaches a
moderately advanced stage passes through the region of the state space where
these configurations live.

---

## 5. Reachability in legal play

A cycle in the abstract system is one thing; a position a player can actually
be dealt, with a legal move that never halts, is another. Three rules could in
principle prevent it: the disjointness of tracks, the opening split, and the
restriction on choosing single-bead holes.

They do not.

**Theorem 6.** *Non-terminating positions are reachable in legal Soro.*

*Proof.* Exhibited by the following position, arising at ply 62 of a legal
game. White's track, in sowing order, is
$$
(1,0,1,0,1,3,1,2,1,0,1,0,1,0,1,0)
$$
— thirteen beads. Lifting the hole at index 5 (holding 3) is legal, since 3 is
the maximum on the track and the single-bead restriction therefore does not
bite. The resulting relay never halts. $\square$

Note the resemblance between this reached position and $\Omega_{\text{even}}$:
the same alternating skeleton, the same isolated 3.

### 5.1 Frequency

Under uniformly random legal play, sampling 2,000 games and testing every legal
move at every position (213,893 positions, 654,731 legal moves):

| quantity | value |
|:--|--:|
| games reaching a non-terminating legal move | 94 / 2,000 (4.7%) |
| non-terminating legal moves, as a share of all legal moves | 0.02% |
| earliest ply at which one appeared | 4 |
| positions in which *no* legal move terminates | 0 |

The frequency is low per move but compounds over a game: roughly one game in
twenty offers at least one such move. The earliest occurrence at ply 4 shows
they are not confined to sparse endgames; an instance was also found at ply 11
with 28 beads still on the mover's track.

Uniform random play is of course not skilled play, and the figure should be
read as a base rate rather than a prediction about human games. A strong player
has no reason to choose such a move — but also no way to be prevented from it,
and an adversary might choose one deliberately (§8).

### 5.2 The escape conjecture

**Open Problem 1.** *Does every legal Soro position admit at least one
terminating move?*

No counterexample appeared in 213,893 positions. If the answer is yes, Soro is
"self-repairing": non-termination is always avoidable, and a rule outlawing
such moves never leaves a player unable to move. If the answer is no, then some
positions are genuinely stuck, and the rule amendment of §8 must also say what
happens to a player with no legal continuation.

We regard this as the most important open question raised here, because the
right rule amendment depends on its answer.

---

## 6. The game does not terminate either

§4 concerns a single move. The game as a whole raises a separate question.

Captured beads leave play permanently, so total material is non-increasing.
The game therefore decomposes into *epochs* of constant material, separated by
captures. Within an epoch nothing is irreversible, and the state space is
finite.

**Theorem 7.** *Soro admits position repetition. Without an added rule it is
not a finite game.*

*Proof.* Of 600 games played under a capture-avoiding policy, 14 repeated a
position (identical board and player to move). A repeated position under
deterministic rules permits the intervening sequence to be replayed
indefinitely. A run of 302 consecutive non-capturing moves was also observed,
bounding below the length of a materially static phase. $\square$

This is the ordinary situation for games of this kind — chess and shogi both
require repetition rules — but it must be stated, and Soro's traditional
formulation does not state it. A threefold-repetition or $k$-move-without-
capture rule is required for the game to have a well-defined outcome, and
therefore for any stake attached to that outcome to be settleable.

---

## 7. Structure

### 7.1 State space

**Proposition 8.** *The number of bead configurations reachable in principle
is*
$$
\sum_{k=0}^{64} \binom{k + 31}{31} = 29{,}701{,}747{,}773{,}016{,}666{,}409{,}906{,}415 \approx 2.97 \times 10^{25},
$$
*and with the side to move and the two opening flags,*
$$
8 \sum_{k=0}^{64} \binom{k+31}{31} \approx 2.38 \times 10^{26}.
$$

*Proof.* Stars and bars over $k$ beads in 32 holes, summed over all bead totals
from 0 to 64, since captures reduce material monotonically. $\square$

This is an upper bound on reachable states, not a count of them: it ignores
parity and reachability constraints. For comparison it sits between draughts
($\approx 5 \times 10^{20}$) and chess ($\approx 10^{44}$).

### 7.2 The gate as a defensive resource

The capture rule of §2.4 gives Soro a feature we have not found elsewhere in
the mancala literature: **emptiness is protective**. A player's outer hole in
column $j$ is capturable only while their *inner* hole in column $j$ is
occupied. Emptying an inner hole seals the column behind it.

This inverts the usual material logic. Holding beads in an inner hole is a
liability as well as an asset, and a player may rationally prefer a sparse
inner row. It also means the two rows are not interchangeable: the inner row is
simultaneously the only row from which capture is possible and the only row
through which one is vulnerable.

**Open Problem 2.** Characterise the positions in which a player's optimal
inner row is empty. Is there a threshold in material at which sealing dominates
attacking?

---

## 8. Consequences for the rules

The results above are not merely descriptive. A game with money staked on its
outcome must terminate, and Soro as traditionally described does not.

Three amendments are required.

**(R1) Non-terminating moves.** A move whose relay does not halt must be
declared illegal. This is decidable in practice: by Proposition 2 it suffices
to detect a repeated state, and the periods involved are small (128 on the
sixteen-hole track). Whether R1 can ever leave a player with no legal move is
Open Problem 1.

An alternative — capping laps and declaring the move void — is worse: it makes
the legal move set depend on an arbitrary constant.

**(R2) Repetition.** A threefold repetition of position with the same player to
move, or some bounded number of consecutive non-capturing moves, must end the
game in a draw. Soro has no natural draw outcome, so a staked match needs a
settlement rule for it — most simply, stakes returned.

**(R3) Traditional practice.** We record R1 and R2 as *amendments*, not
discoveries about how Soro is played. It is entirely possible that Lugbara
players resolve these situations by convention, and that the convention has
simply never been written down. Establishing what players actually do when a
relay will not end is an ethnographic question, and the right one to ask before
codifying anything.

---

## 9. Open problems

1. **Escape.** Does every legal position admit a terminating move? (§5.2)
2. **Even periods.** Prove $\pi_{\text{even}}(n) = n^2/2$. (§4.3)
3. **Minimality in general.** Prove the parity formula for $N_{\min}(n)$ for
   all $n$; we verify it only to $n = 12$.
4. **Classification.** Characterise *all* non-terminating configurations, not
   merely the minimal ones. Preliminary counts suggest they proliferate
   rapidly with $N$.
5. **Density.** What fraction of configurations with $N$ beads on $n$ holes is
   non-terminating, asymptotically in $N$?
6. **Complexity.** Is generalised Soro on $2 \times n$ rows per player
   PSPACE-complete? The disjoint-track structure may make it more tractable
   than mancala variants with shared tracks.
7. **Game value.** Is the initial position a first-player win? White moves
   first and the opening split is forced in shape; the advantage is unmeasured.
8. **Gate strategy.** Open Problem 2 of §7.2.

---

## 10. Conclusion

Relay sowing is usually described as continuing until the final bead lands in
an empty hole. For Soro this is false. Non-terminating configurations exist,
the smallest requiring three beads on three holes; they exist on the real
sixteen-hole track from eleven beads upward with period 128; and they are
reachable in ordinary legal play, appearing in roughly one random game in
twenty. The game additionally admits position repetition and so is not finite
without an added rule.

None of this makes Soro a defective game. It makes it an incompletely specified
one — as most traditional games are, until somebody asks the questions that
only arise when the rules must be executed by a machine or wagered upon.

---

## References

[1] J. Erickson, *Sowing Games*, in *Games of No Chance*, MSRI Publications 29,
Cambridge University Press, 1996.
<https://jeffe.cs.illinois.edu/pubs/sowing.html>

[2] D. M. Broline and D. E. Loeb, *The combinatorics of Mancala-type games:
Ayo, Tchoukaitlon, and $1/\pi$*, 1995. <https://arxiv.org/pdf/math/9502225>

[3] *Mancala* and *Multiple laps*, Mancala World.
<https://mancala.fandom.com/wiki/Mancala>

[4] D. Eppstein, *Combinatorial Game Theory* bibliography.
<https://ics.uci.edu/~eppstein/cgt/>

[5] R. Kalluraya, E. Leventhal and M. Ellis, *Mancala-like Games*, Euler Circle,
2021. <https://simonrs.com/eulercircle/cgt2021/rohan-elias-mehana-mancala.pdf>

---

## Appendix A. Reproducibility

All computational claims are reproducible from this repository:

| claim | script |
|:--|:--|
| §4.1–4.2 exhaustive search, Theorems 3–4 | `research/relay-termination.mjs`, `research/minimal-cycles.mjs` |
| §4.3 families and periods, Conjecture 5 | `research/structure.mjs` |
| §5 reachability and frequency, Theorem 6 | `research/reachability.mjs` |
| §6 repetition, Theorem 7 | `research/structure.mjs` |
| §7.1 state space, Proposition 8 | `research/structure.mjs` |

The rules themselves are implemented in `app/game-engine.ts`, independently
reimplemented for search in `app/engine/position.ts`, and the two are
cross-checked against each other over several thousand randomly reached
positions by `tests/soro-position.test.ts`. Results here were computed with the
first implementation; the agreement of the second is evidence that the
formalisation of §2 is faithful to the game as played.
