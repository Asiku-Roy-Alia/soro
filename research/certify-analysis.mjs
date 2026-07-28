/**
 * Reproducible certificates for the mathematical claims in the revised paper.
 *
 * This script deliberately uses exact state repetition, not a lap cap, to
 * decide whether an ordinary relay halts.  Run with:
 *
 *   node research/certify-analysis.mjs
 *
 * The output is a single JSON document.  Rotational symmetry lets the
 * minimality search fix the lifted pit at index 0 without losing cases.
 */
import {
  createBoard,
  legalStarts,
  pitKey,
  planMove,
  totalForPlayer,
} from "../app/game-engine.ts";
import { SIDE_OF, TRACKS, boardToCells, cellOf } from "../app/engine/position.ts";

function relayStateKey(cells, pit) {
  return `${cells.join(",")}|${pit}`;
}

function analyseRelay(source, start) {
  const cells = source.slice();
  const n = cells.length;
  const seen = new Map();
  let pit = start;
  let laps = 0;
  let drops = 0;

  for (;;) {
    const key = relayStateKey(cells, pit);
    const firstVisit = seen.get(key);
    if (firstVisit !== undefined) {
      return {
        halted: false,
        preperiod: firstVisit.lap,
        period: laps - firstVisit.lap,
        lapsUntilDetection: laps,
        dropsUntilDetection: drops,
      };
    }
    seen.set(key, { lap: laps });

    let hand = cells[pit];
    if (hand === 0) {
      return { halted: true, laps, drops, degenerate: true };
    }
    cells[pit] = 0;
    while (hand > 0) {
      pit = (pit + 1) % n;
      cells[pit] += 1;
      hand -= 1;
      drops += 1;
    }
    laps += 1;
    if (cells[pit] === 1) return { halted: true, laps, drops };
  }
}

function normalizedCycleSignature(source, start) {
  const cells = source.slice();
  const n = cells.length;
  const seen = new Map();
  const normalizedStates = [];
  let pit = start;

  for (let lap = 0; ; lap += 1) {
    const key = relayStateKey(cells, pit);
    const firstVisit = seen.get(key);
    if (firstVisit !== undefined) {
      const cycleStates = normalizedStates.slice(firstVisit);
      cycleStates.sort();
      return cycleStates[0];
    }
    seen.set(key, lap);
    normalizedStates.push(
      Array.from({ length: n }, (_, index) => cells[(pit + index) % n]).join(",")
    );

    let hand = cells[pit];
    cells[pit] = 0;
    while (hand > 0) {
      pit = (pit + 1) % n;
      cells[pit] += 1;
      hand -= 1;
    }
    if (cells[pit] === 1) return null;
  }
}

function* compositionsWithPositiveFirst(parts, total) {
  const values = new Array(parts).fill(0);
  function* visit(index, remaining) {
    if (index === parts - 1) {
      values[index] = remaining;
      yield values;
      return;
    }
    const minimum = index === 0 ? 1 : 0;
    for (let value = minimum; value <= remaining; value += 1) {
      values[index] = value;
      yield* visit(index + 1, remaining - value);
    }
  }
  yield* visit(0, total);
}

function oddFamily(n) {
  const track = [];
  for (let index = 0; index < (n - 1) / 2; index += 1) track.push(0, 1);
  track.push(2);
  return { track, start: n - 1 };
}

function evenFamily(n) {
  const track = [];
  for (let index = 0; index < n / 2 - 1; index += 1) track.push(0, 1);
  track.push(3, 1);
  return { track, start: n - 2 };
}

function familyFor(n) {
  return n % 2 === 1 ? oddFamily(n) : evenFamily(n);
}

function predictedMinimum(n) {
  return n % 2 === 1 ? (n + 3) / 2 : n / 2 + 3;
}

function predictedPeriod(n) {
  return n % 2 === 1 ? n : (n * n) / 2;
}

function certifyMinimalMass(maxTrackLength = 16) {
  const rows = [];
  for (let n = 1; n <= maxTrackLength; n += 1) {
    const candidateMass = predictedMinimum(n);
    let configurationsCheckedBelow = 0;
    let relaysCheckedBelow = 0;
    let maximumTerminatingLapsBelow = 0;
    let maximumTerminatingDropsBelow = 0;

    for (let mass = 1; mass < candidateMass; mass += 1) {
      for (const composition of compositionsWithPositiveFirst(n, mass)) {
        configurationsCheckedBelow += 1;
        relaysCheckedBelow += 1;
        const result = analyseRelay(composition, 0);
        if (!result.halted) {
          throw new Error(
            `Unexpected counterexample below the claimed minimum: n=${n}, ` +
              `N=${mass}, c=[${composition.join(",")}], start=0`
          );
        }
        maximumTerminatingLapsBelow = Math.max(
          maximumTerminatingLapsBelow,
          result.laps
        );
        maximumTerminatingDropsBelow = Math.max(
          maximumTerminatingDropsBelow,
          result.drops
        );
      }
    }

    const witness = familyFor(n);
    const witnessResult = analyseRelay(witness.track, witness.start);
    if (witnessResult.halted || witnessResult.period !== predictedPeriod(n)) {
      throw new Error(`Family witness failed for n=${n}`);
    }

    let configurationsCheckedAtMinimum = 0;
    let perpetualNormalizedStatesAtMinimum = 0;
    let maximumTerminatingLapsAtMinimum = 0;
    const periodHistogram = new Map();
    const cycleSignatures = new Set();
    for (const composition of compositionsWithPositiveFirst(n, candidateMass)) {
      configurationsCheckedAtMinimum += 1;
      const result = analyseRelay(composition, 0);
      if (result.halted) {
        maximumTerminatingLapsAtMinimum = Math.max(
          maximumTerminatingLapsAtMinimum,
          result.laps
        );
        continue;
      }
      perpetualNormalizedStatesAtMinimum += 1;
      periodHistogram.set(
        result.period,
        (periodHistogram.get(result.period) ?? 0) + 1
      );
      cycleSignatures.add(normalizedCycleSignature(composition, 0));
    }

    rows.push({
      n,
      minimumMass: candidateMass,
      configurationsCheckedBelow,
      relaysCheckedBelow,
      maximumTerminatingLapsBelow,
      maximumTerminatingDropsBelow,
      configurationsCheckedAtMinimum,
      perpetualNormalizedStatesAtMinimum,
      rotationCongruenceClassesAtMinimum: cycleSignatures.size,
      periodHistogramAtMinimum: Object.fromEntries(
        [...periodHistogram.entries()].sort((left, right) => left[0] - right[0])
      ),
      maximumTerminatingLapsAtMinimum,
      witness: witness.track,
      witnessStart: witness.start,
      witnessPeriod: witnessResult.period,
      witnessPreperiod: witnessResult.preperiod,
    });
  }
  return rows;
}

function verifyFamilies(maxTrackLength = 128) {
  const checks = [];
  for (let n = 1; n <= maxTrackLength; n += 1) {
    const family = familyFor(n);
    const result = analyseRelay(family.track, family.start);
    const expected = predictedPeriod(n);
    if (result.halted || result.preperiod !== 0 || result.period !== expected) {
      throw new Error(`Family verification failed for n=${n}`);
    }
    checks.push({
      n,
      parity: n % 2 === 1 ? "odd" : "even",
      mass: family.track.reduce((sum, value) => sum + value, 0),
      period: result.period,
    });
  }
  return checks;
}

function trackFor(board, player) {
  const cells = boardToCells(board);
  return TRACKS[SIDE_OF[player]].map((cell) => cells[cell]);
}

function trackIndexFor(player, pit) {
  return TRACKS[SIDE_OF[player]].indexOf(cellOf(pit.row, pit.column));
}

function cloneBoard(board) {
  return {
    A: [...board.A],
    B: [...board.B],
    C: [...board.C],
    D: [...board.D],
  };
}

function seededRandom(seed) {
  let state = seed >>> 0;
  return () =>
    (state = (state * 1664525 + 1013904223) >>> 0) / 0x100000000;
}

function wilsonInterval(successes, trials, z = 1.959963984540054) {
  const p = successes / trials;
  const denominator = 1 + (z * z) / trials;
  const centre = (p + (z * z) / (2 * trials)) / denominator;
  const radius =
    (z / denominator) *
    Math.sqrt((p * (1 - p)) / trials + (z * z) / (4 * trials * trials));
  return [centre - radius, centre + radius];
}

function certifyReachability(games = 2000, plyLimit = 200) {
  let gamesWithPerpetualOption = 0;
  let positionsVisited = 0;
  let ordinaryMovesTested = 0;
  let perpetualMoves = 0;
  let positionsWithoutHaltingMove = 0;
  let earliest = null;

  for (let game = 0; game < games; game += 1) {
    const seed = 1000 + game * 7919;
    const random = seededRandom(seed);
    let board = createBoard();
    let player = "white";
    const firstTurns = { black: true, white: true };
    const prefixMoves = [];
    let hitInThisGame = false;

    for (let ply = 0; ply < plyLimit; ply += 1) {
      const legal = legalStarts(board, player, firstTurns[player]);
      if (legal.length === 0) break;
      positionsVisited += 1;

      let selectable = legal;
      if (!firstTurns[player]) {
        const track = trackFor(board, player);
        const halting = [];
        const perpetual = [];

        for (const pit of legal) {
          ordinaryMovesTested += 1;
          const start = trackIndexFor(player, pit);
          const result = analyseRelay(track, start);
          (result.halted ? halting : perpetual).push({ pit, start, result });
        }

        if (perpetual.length > 0) {
          perpetualMoves += perpetual.length;
          if (!hitInThisGame) {
            hitInThisGame = true;
            gamesWithPerpetualOption += 1;
          }

          const candidate = {
            game,
            seed,
            ply,
            player,
            prefixMoves: [...prefixMoves],
            board: cloneBoard(board),
            firstTurns: { ...firstTurns },
            legalMoves: legal.map(pitKey),
            perpetualMoves: perpetual.map(({ pit, start, result }) => ({
              pit: pitKey(pit),
              trackIndex: start,
              period: result.period,
              preperiod: result.preperiod,
            })),
            moverTrack: track,
            moverMaterial: track.reduce((sum, value) => sum + value, 0),
          };
          if (earliest === null || ply < earliest.ply) earliest = candidate;
        }

        if (halting.length === 0) {
          positionsWithoutHaltingMove += 1;
          break;
        }
        selectable = halting.map(({ pit }) => pit);
      }

      const choice = selectable[Math.floor(random() * selectable.length)];
      const result = planMove(board, player, choice, firstTurns[player]);
      prefixMoves.push(pitKey(choice));
      board = result.board;
      firstTurns[player] = false;
      player = player === "white" ? "black" : "white";
      if (totalForPlayer(board, player) === 0) break;
    }
  }

  if (earliest === null) throw new Error("No reachable perpetual move found");
  verifyReachabilityCertificate(earliest);
  const interval = wilsonInterval(gamesWithPerpetualOption, games);
  return {
    policy:
      "At each visited post-opening position, test every legal move; choose " +
      "uniformly among the halting legal moves so that exploration can continue.",
    games,
    plyLimit,
    positionsVisited,
    ordinaryMovesTested,
    perpetualMoves,
    gamesWithPerpetualOption,
    trajectoryHitRate: gamesWithPerpetualOption / games,
    trajectoryHitRateWilson95: interval,
    positionsWithoutHaltingMove,
    earliestCertificate: earliest,
  };
}

function verifyReachabilityCertificate(certificate) {
  let board = createBoard();
  let player = "white";
  const firstTurns = { black: true, white: true };
  for (const move of certificate.prefixMoves) {
    const pit = legalStarts(board, player, firstTurns[player]).find(
      (candidate) => pitKey(candidate) === move
    );
    if (pit === undefined) throw new Error(`Illegal reachability prefix move ${move}`);
    board = planMove(board, player, pit, firstTurns[player]).board;
    firstTurns[player] = false;
    player = player === "white" ? "black" : "white";
  }
  if (
    gameStateKey(board, player, firstTurns, { black: 0, white: 0 }, false) !==
    gameStateKey(
      certificate.board,
      certificate.player,
      certificate.firstTurns,
      { black: 0, white: 0 },
      false
    )
  ) {
    throw new Error("Reachability certificate does not replay to its board");
  }
  const track = trackFor(board, player);
  for (const perpetual of certificate.perpetualMoves) {
    const result = analyseRelay(track, perpetual.trackIndex);
    if (result.halted || result.period !== perpetual.period) {
      throw new Error("Reachability certificate's perpetual move failed");
    }
  }
  certificate.verifiedByReplay = true;
}

function gameStateKey(
  board,
  player,
  firstTurns,
  capturedBy = { black: 0, white: 0 },
  includeBaskets = true
) {
  return [
    board.A.join(","),
    board.B.join(","),
    board.C.join(","),
    board.D.join(","),
    player,
    firstTurns.black ? 1 : 0,
    firstTurns.white ? 1 : 0,
    ...(includeBaskets ? [capturedBy.black, capturedBy.white] : []),
  ].join("|");
}

function certifyGameRepetition(games = 600, plyLimit = 400) {
  let gamesWithRepetition = 0;
  let longestNoCaptureRun = 0;
  let certificate = null;

  for (let game = 0; game < games; game += 1) {
    const seed = 50000 + game * 7919;
    const random = seededRandom(seed);
    let board = createBoard();
    let player = "white";
    const firstTurns = { black: true, white: true };
    const capturedBy = { black: 0, white: 0 };
    const seen = new Map();
    const moves = [];
    let sinceCapture = 0;

    for (let ply = 0; ply < plyLimit; ply += 1) {
      const key = gameStateKey(board, player, firstTurns, capturedBy);
      const previous = seen.get(key);
      if (previous !== undefined) {
        gamesWithRepetition += 1;
        if (certificate === null) {
          certificate = {
            game,
            seed,
            firstOccurrencePly: previous.ply,
            repeatedAtPly: ply,
            periodInMoves: ply - previous.ply,
            prefixMoves: moves.slice(0, previous.ply),
            cycleMoves: moves.slice(previous.ply),
            repeatedBoard: cloneBoard(board),
            player,
            firstTurns: { ...firstTurns },
            capturedBy: { ...capturedBy },
          };
        }
        break;
      }
      seen.set(key, { ply });

      const legal = legalStarts(board, player, firstTurns[player]);
      if (legal.length === 0) break;
      const candidates = legal
        .map((pit) => {
          try {
            return {
              pit,
              plan: planMove(board, player, pit, firstTurns[player]),
            };
          } catch {
            return null;
          }
        })
        .filter(Boolean);
      if (candidates.length === 0) break;

      const quiet = candidates.filter(({ plan }) => plan.captured === 0);
      const pool = quiet.length > 0 ? quiet : candidates;
      const choice = pool[Math.floor(random() * pool.length)];
      moves.push(pitKey(choice.pit));
      board = choice.plan.board;
      capturedBy[player] += choice.plan.captured;
      sinceCapture = choice.plan.captured === 0 ? sinceCapture + 1 : 0;
      longestNoCaptureRun = Math.max(longestNoCaptureRun, sinceCapture);
      firstTurns[player] = false;
      player = player === "white" ? "black" : "white";
      if (totalForPlayer(board, player) === 0) break;
    }
  }

  if (certificate === null) throw new Error("No repeated game state found");
  verifyRepetitionCertificate(certificate);
  certificate.shortestQuietCycleFromRepeatedState = findShortestQuietCycle(
    certificate.repeatedBoard,
    certificate.player,
    certificate.firstTurns
  );
  return {
    policy:
      "Choose uniformly among non-capturing moves when possible; otherwise " +
      "choose uniformly among all halting legal moves.",
    games,
    plyLimit,
    gamesWithRepetition,
    longestNoCaptureRun,
    certificate,
  };
}

function findShortestQuietCycle(sourceBoard, sourcePlayer, sourceFirstTurns) {
  const startKey = gameStateKey(
    sourceBoard,
    sourcePlayer,
    sourceFirstTurns,
    { black: 0, white: 0 },
    false
  );
  const queue = [
    {
      board: cloneBoard(sourceBoard),
      player: sourcePlayer,
      firstTurns: { ...sourceFirstTurns },
      path: [],
    },
  ];
  const seen = new Set([startKey]);

  for (let head = 0; head < queue.length; head += 1) {
    const state = queue[head];
    const legal = legalStarts(
      state.board,
      state.player,
      state.firstTurns[state.player]
    );
    for (const pit of legal) {
      let plan;
      try {
        plan = planMove(
          state.board,
          state.player,
          pit,
          state.firstTurns[state.player]
        );
      } catch {
        continue;
      }
      if (plan.captured !== 0) continue;

      const nextPlayer = state.player === "white" ? "black" : "white";
      const nextFirstTurns = {
        ...state.firstTurns,
        [state.player]: false,
      };
      const path = [...state.path, pitKey(pit)];
      const key = gameStateKey(
        plan.board,
        nextPlayer,
        nextFirstTurns,
        { black: 0, white: 0 },
        false
      );
      if (key === startKey) {
        return {
          periodInMoves: path.length,
          moves: path,
          statesVisitedByBreadthFirstSearch: seen.size,
          verifiedNoCapture: true,
        };
      }
      if (!seen.has(key)) {
        seen.add(key);
        queue.push({
          board: plan.board,
          player: nextPlayer,
          firstTurns: nextFirstTurns,
          path,
        });
      }
    }
  }
  throw new Error("No quiet cycle found from the repeated state");
}

function verifyRepetitionCertificate(certificate) {
  let board = createBoard();
  let player = "white";
  const firstTurns = { black: true, white: true };
  const capturedBy = { black: 0, white: 0 };

  const play = (move) => {
    const pit = legalStarts(board, player, firstTurns[player]).find(
      (candidate) => pitKey(candidate) === move
    );
    if (pit === undefined) throw new Error(`Illegal repetition certificate move ${move}`);
    const plan = planMove(board, player, pit, firstTurns[player]);
    board = plan.board;
    capturedBy[player] += plan.captured;
    firstTurns[player] = false;
    player = player === "white" ? "black" : "white";
  };

  for (const move of certificate.prefixMoves) play(move);
  const before = gameStateKey(board, player, firstTurns, capturedBy);
  for (const move of certificate.cycleMoves) play(move);
  const after = gameStateKey(board, player, firstTurns, capturedBy);
  if (before !== after) throw new Error("Repetition cycle does not close");
  if (
    before !==
    gameStateKey(
      certificate.repeatedBoard,
      certificate.player,
      certificate.firstTurns,
      certificate.capturedBy
    )
  ) {
    throw new Error("Repetition certificate metadata does not match replay");
  }
  certificate.verifiedByReplay = true;
}

function binomial(n, k) {
  let result = 1n;
  const kk = Math.min(k, n - k);
  for (let index = 1n; index <= BigInt(kk); index += 1n) {
    result =
      (result * (BigInt(n) - BigInt(kk) + index)) / index;
  }
  return result;
}

function stateSpaceBounds() {
  const boardOnly = binomial(96, 32);
  const boardAndTwoCaptureBaskets = binomial(97, 33);
  return {
    boardConfigurationsWithAtMost64Beads: boardOnly.toString(),
    boardSideAndOpeningFlags: (8n * boardOnly).toString(),
    accountingConfigurationsWith64BeadsAcross32PitsAnd2Baskets:
      boardAndTwoCaptureBaskets.toString(),
    accountingSideAndOpeningFlags:
      (8n * boardAndTwoCaptureBaskets).toString(),
    continuingRelayStateBoundAtN16N32:
      (16n * binomial(45, 15)).toString(),
  };
}

const certificate = {
  schema: "soro-mathematical-certificates/v1",
  generatedBy: "research/certify-analysis.mjs",
  relayConvention:
    "Lift the current pit, sow one bead into each successive pit including " +
    "the lifted pit if the hand makes a full circuit, and continue exactly " +
    "when the landing pit contains at least two beads after the final drop.",
  minimalMassThrough16: certifyMinimalMass(16),
  familyChecksThrough128: verifyFamilies(128),
  legalReachability: certifyReachability(),
  gameRepetition: certifyGameRepetition(),
  stateSpaces: stateSpaceBounds(),
};

console.log(JSON.stringify(certificate, null, 2));
