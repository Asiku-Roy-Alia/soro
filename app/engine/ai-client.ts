/**
 * Main-thread handle on the search worker.
 *
 * If a Worker cannot be constructed because of an old browser, a strict CSP,
 * or a bundler that did not emit the chunk, the search is loaded on demand and run
 * inline instead. The opponent still plays; it just blocks while it thinks.
 */

import type { Side } from "./position.ts";
import type { WorkerRequest, WorkerResponse } from "./ai.worker.ts";

export type Thought = {
  move: number | null;
  score: number;
  depth: number;
  nodes: number;
  elapsedMs: number;
};

type Pending = {
  resolve: (value: Thought | null) => void;
  reject: (reason: Error) => void;
};

export class AiClient {
  private worker: Worker | null = null;
  private workerBroken = false;
  private pending = new Map<number, Pending>();
  private nextId = 1;
  /** Requests the caller has walked away from; their results are dropped. */
  private abandoned = new Set<number>();

  private ensureWorker(): Worker | null {
    if (this.workerBroken) return null;
    if (this.worker) return this.worker;
    try {
      const worker = new Worker(new URL("./ai.worker.ts", import.meta.url), {
        type: "module",
      });
      worker.addEventListener("message", (event: MessageEvent<WorkerResponse>) => {
        const response = event.data;
        const pending = this.pending.get(response.id);
        this.pending.delete(response.id);
        if (!pending) return;
        if (this.abandoned.has(response.id)) {
          this.abandoned.delete(response.id);
          pending.resolve(null);
          return;
        }
        if (response.ok) {
          pending.resolve({
            move: response.move,
            score: response.score,
            depth: response.depth,
            nodes: response.nodes,
            elapsedMs: response.elapsedMs,
          });
        } else {
          pending.reject(new Error(response.message));
        }
      });
      worker.addEventListener("error", () => {
        // Fall back to inline search for the rest of the session.
        this.workerBroken = true;
        this.worker = null;
        for (const [, pending] of this.pending) pending.resolve(null);
        this.pending.clear();
      });
      this.worker = worker;
      return worker;
    } catch {
      this.workerBroken = true;
      return null;
    }
  }

  async think(
    cells: Uint8Array,
    side: Side,
    flags: number,
    levelId: number,
    seed: number
  ): Promise<Thought | null> {
    const id = this.nextId;
    this.nextId += 1;

    const worker = this.ensureWorker();
    if (!worker) return this.thinkInline(cells, side, flags, levelId, seed);

    const request: WorkerRequest = {
      id,
      cells: Array.from(cells),
      side,
      flags,
      levelId,
      seed,
    };

    return new Promise<Thought | null>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      worker.postMessage(request);
    });
  }

  private async thinkInline(
    cells: Uint8Array,
    side: Side,
    flags: number,
    levelId: number,
    seed: number
  ): Promise<Thought | null> {
    const { chooseMove, levelById } = await import("./search.ts");
    let state = seed >>> 0 || 1;
    const random = () => {
      state = (state * 1664525 + 1013904223) >>> 0;
      return state / 0x100000000;
    };
    // Yield first so the "thinking" state paints before the thread locks up.
    await new Promise((done) => setTimeout(done, 0));
    const outcome = chooseMove(cells, side, flags, levelById(levelId), random);
    return outcome
      ? {
          move: outcome.move,
          score: outcome.score,
          depth: outcome.depth,
          nodes: outcome.nodes,
          elapsedMs: outcome.elapsedMs,
        }
      : null;
  }

  /** Stop caring about every search in flight. */
  abandonAll() {
    for (const id of this.pending.keys()) this.abandoned.add(id);
  }

  dispose() {
    this.abandonAll();
    this.worker?.terminate();
    this.worker = null;
    this.pending.clear();
  }
}
