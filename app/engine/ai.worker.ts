/// <reference lib="webworker" />

/**
 * The search runs here so a three-second Master think never blocks the board.
 * Requests carry an id; the client ignores results whose id it has abandoned,
 * which is how a restarted or resigned match cancels a search in flight.
 */

import { chooseMove, levelById } from "./search.ts";
import type { Side } from "./position.ts";

export type WorkerRequest = {
  id: number;
  cells: number[];
  side: Side;
  flags: number;
  levelId: number;
  seed: number;
};

export type WorkerResponse =
  | {
      id: number;
      ok: true;
      move: number | null;
      score: number;
      depth: number;
      nodes: number;
      elapsedMs: number;
    }
  | { id: number; ok: false; message: string };

function makeRandom(seed: number) {
  let state = seed >>> 0 || 1;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

self.addEventListener("message", (event: MessageEvent<WorkerRequest>) => {
  const request = event.data;
  try {
    const outcome = chooseMove(
      Uint8Array.from(request.cells),
      request.side,
      request.flags,
      levelById(request.levelId),
      makeRandom(request.seed)
    );
    const response: WorkerResponse = outcome
      ? {
          id: request.id,
          ok: true,
          move: outcome.move,
          score: outcome.score,
          depth: outcome.depth,
          nodes: outcome.nodes,
          elapsedMs: outcome.elapsedMs,
        }
      : {
          id: request.id,
          ok: true,
          move: null,
          score: 0,
          depth: 0,
          nodes: 0,
          elapsedMs: 0,
        };
    (self as unknown as Worker).postMessage(response);
  } catch (error) {
    (self as unknown as Worker).postMessage({
      id: request.id,
      ok: false,
      message: error instanceof Error ? error.message : "Search failed.",
    } satisfies WorkerResponse);
  }
});
